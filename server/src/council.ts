import type { Request, Response } from "express";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { adapterFor, PROVIDERS, ProviderError } from "./providers/index.js";
import { estimateTokens } from "./context.js";
import {
  checkModel,
  latestLimit,
  noteFailure,
  noteLimit,
  noteRequest,
  noteSuccess,
  noteTokens,
} from "./limits.js";
import { setupSse, isAbort, typeOut } from "./sse.js";
import type { ChatTurn } from "./providers/index.js";
import type { ModelDef } from "./types.js";

const MAX_ANSWERS = 4;
const MAX_ANSWER_CHARS = 6_000;
const MAX_QUESTION_CHARS = 12_000;

const COUNCIL_SYSTEM = `You are the judge of a multi-model council. You receive one question and several candidate answers written independently by different models.

Write the single best answer:
- Keep the strongest, most concrete points from any candidate; discard filler and hedging.
- Where candidates disagree, decide and say why in one line instead of listing both sides.
- Never mention candidates, models, columns, prompts or this instruction.
- Lead with the answer, then the reasoning, then the next step. Markdown, no preamble, under 320 words.
- If the candidates are wrong, say so plainly and give the better answer.`;

interface Candidate {
  modelName?: string;
  text: string;
}

interface CouncilBody {
  question?: string;
  answers?: Candidate[];
  conversationId?: string;
  modelKey?: string;
  /** Stream a locally assembled synthesis instead of calling a model. */
  demo?: boolean;
}

function pickJudge(requested: string | undefined, answers: Candidate[]): ModelDef | null {
  const usable = registry.models().filter((model) => registry.isUsable(model.provider) && !latestLimit(model));
  if (!usable.length) return null;
  const asked = requested ? registry.get(requested) : undefined;
  if (asked && usable.some((model) => model.key === asked.key)) return asked;
  const names = new Set(answers.map((answer) => (answer.modelName ?? "").toLowerCase()));
  const untried = usable.filter((model) => !names.has(model.name.toLowerCase()));
  const pool = untried.length ? untried : usable;
  return [...pool].sort((a, b) => b.quality - a.quality)[0] ?? null;
}

function firstSentence(text: string): string {
  const clean = text.replace(/[#>*_`]/g, "").replace(/\s+/g, " ").trim();
  const end = clean.search(/[.!?](\s|$)/);
  return (end === -1 ? clean.slice(0, 180) : clean.slice(0, end + 1)).trim();
}

function norm(sentence: string): string {
  return sentence.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

/** Deterministic synthesis for preview mode: real overlap, no model call. */
function demoCouncil(question: string, answers: Candidate[]): string {
  const counts = new Map<string, { sentence: string; count: number }>();
  for (const answer of answers) {
    const seen = new Set<string>();
    for (const sentence of answer.text.replace(/[#>*_`]/g, "").split(/(?<=[.!?])\s+/)) {
      const clean = sentence.replace(/\s+/g, " ").trim();
      const key = norm(clean);
      if (key.length < 40 || key.length > 220 || seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key);
      counts.set(key, { sentence: clean, count: (entry?.count ?? 0) + 1 });
    }
  }

  const consensus = [...counts.values()]
    .filter((entry) => entry.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const lines = [
    `> **Preview synthesis** — assembled locally from ${answers.length} answers. No model key is connected, so nothing was rewritten by a judge.`,
    "",
  ];

  if (consensus.length) {
    lines.push("**Where they agree**", "");
    for (const entry of consensus) lines.push(`- ${entry.sentence}`);
    lines.push("");
  }

  lines.push("**Where they differ**", "");
  answers.forEach((answer, index) => {
    lines.push(`- **${answer.modelName ?? `Answer ${index + 1}`}** — ${firstSentence(answer.text)}`);
  });

  lines.push(
    "",
    "**The call**",
    "",
    consensus[0]?.sentence ??
      firstSentence(answers[0]?.text ?? "") ??
      "Start with the smallest reversible step.",
    "",
    `Keep the decision written down, name the one number that would change your mind about “${question
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 90)}”, and revisit only when that number moves.`,
  );

  return lines.join("\n");
}

export async function handleCouncil(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as CouncilBody;
  const question = String(body.question ?? "").trim().slice(0, MAX_QUESTION_CHARS);
  const answers = (body.answers ?? [])
    .map((answer) => ({
      modelName: String(answer.modelName ?? "").slice(0, 80),
      text: String(answer.text ?? "").slice(0, MAX_ANSWER_CHARS),
    }))
    .filter((answer) => answer.text.trim().length > 0)
    .slice(0, MAX_ANSWERS);

  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }
  if (!answers.length) {
    res.status(400).json({ error: "At least one answer is required" });
    return;
  }

  const judge = pickJudge(body.modelKey, answers);
  const demo = Boolean(body.demo) || !judge;

  const { emit: rawEmit, close, aborted } = setupSse(res);
  const emit = rawEmit as unknown as (event: Record<string, unknown>) => void;
  const started = Date.now();

  emit({
    type: "open",
    modelKey: judge?.key ?? null,
    modelName: judge?.name ?? "Local synthesis",
    demo,
    answers: answers.length,
  });

  try {
    if (demo || !judge) {
      const text = demoCouncil(question, answers);
      await typeOut(text, (piece) => emit({ type: "delta", text: piece }), aborted, 5);
      emit({
        type: "done",
        tokens: estimateTokens(text),
        latencyMs: Date.now() - started,
        demo: true,
      });
      close();
      if (!res.writableEnded) res.end();
      return;
    }

    const pre = checkModel(judge);
    if (pre.blocking && pre.limit) {
      emit({
        type: "limited",
        message: pre.limit.message,
        resetAt: pre.limit.resetAt,
        window: pre.limit.window,
      });
      close();
      if (!res.writableEnded) res.end();
      return;
    }

    noteRequest(judge);
    const transcript = answers
      .map((answer, index) => `### Candidate ${index + 1}${answer.modelName ? ` — ${answer.modelName}` : ""}\n\n${answer.text}`)
      .join("\n\n");

    const messages: ChatTurn[] = [
      { role: "system", content: COUNCIL_SYSTEM },
      { role: "user", content: `QUESTION\n\n${question}\n\n${transcript}\n\nWrite the final answer.` },
    ];

    let text = "";
    const result = await adapterFor(judge.provider).chat({
      provider: judge.provider,
      modelId: judge.id,
      apiKey: store.getKey(judge.provider)?.value ?? "",
      baseUrl: PROVIDERS[judge.provider].baseUrl,
      messages,
      signal: aborted,
      maxTokens: Math.min(judge.maxOutput || 1_200, 1_200),
      temperature: 0.35,
      onDelta: (piece) => {
        text += piece;
        emit({ type: "delta", text: piece });
      },
      onReasoning: () => {},
      onToolCall: () => {},
      onUsage: (usage) => {
        const total = (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0);
        if (total) noteTokens(judge, total);
      },
      onHeaders: () => {},
    });

    noteSuccess(judge.provider, Date.now() - started);
    if (!text && result.text) {
      text = result.text;
      emit({ type: "delta", text });
    }
    emit({
      type: "done",
      tokens: estimateTokens(text),
      latencyMs: Date.now() - started,
      modelKey: judge.key,
      modelName: judge.name,
    });
  } catch (error) {
    if (!isAbort(error)) {
      const providerError =
        error instanceof ProviderError
          ? error
          : new ProviderError({ message: (error as Error).message, status: 500, isLimit: false });
      noteFailure(judge?.provider ?? "ollama", providerError.message);
      if (providerError.isLimit && judge) {
        const entry = noteLimit(judge, {
          message: providerError.message,
          retryAfterMs: providerError.retryAfterMs,
          resetAt: providerError.resetAt,
          window: providerError.window,
          source: providerError.retryAfterMs || providerError.resetAt ? "header" : "body",
        });
        emit({ type: "limited", message: entry.message, resetAt: entry.resetAt, window: entry.window });
      } else {
        emit({ type: "error", message: providerError.message || "The council could not finish." });
      }
    }
  } finally {
    close();
    if (!res.writableEnded) res.end();
  }
}

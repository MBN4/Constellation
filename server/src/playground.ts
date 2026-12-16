import type { Request, Response } from "express";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { adapterFor, PROVIDERS, ProviderError } from "./providers/index.js";
import { buildTurns, estimateTokens } from "./context.js";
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
import type { Conversation, ModelDef } from "./types.js";

const MAX_COLUMNS = 4;
const MAX_PROMPT = 24_000;

const PLAYGROUND_SYSTEM = `You are answering inside a side-by-side playground. Another model is answering the same prompt in a parallel column.
- Answer the prompt directly and stay under 220 words.
- Lead with your recommendation or verdict, then the reasoning.
- Do not mention columns, comparisons, or the other model.
- No preamble, no restating the question.`;

interface ColumnBody {
  conversationId?: string;
  prompt?: string;
  modelKeys?: string[];
}

function columnPayload(model: ModelDef) {
  return {
    key: model.key,
    name: model.name,
    provider: model.provider,
    providerName: PROVIDERS[model.provider].name,
    family: model.family,
    free: model.free,
    contextWindow: model.contextWindow,
    quality: model.quality,
    speed: model.speed,
  };
}

function defaultColumns(): ModelDef[] {
  const usable = registry.models().filter((m) => m.free && registry.isUsable(m.provider) && !latestLimit(m));
  const pool = usable.length ? usable : registry.models().filter((m) => m.free && !latestLimit(m));
  const picked: ModelDef[] = [];
  const seenProviders = new Set<string>();
  const seenFamilies = new Set<string>();
  for (const model of pool.sort((a, b) => b.quality - a.quality)) {
    if (picked.length >= 3) break;
    if (seenFamilies.has(model.family)) continue;
    picked.push(model);
    seenProviders.add(model.provider);
    seenFamilies.add(model.family);
  }
  for (const model of pool.sort((a, b) => b.quality - a.quality)) {
    if (picked.length >= 3) break;
    if (picked.some((p) => p.key === model.key)) continue;
    if (seenProviders.has(model.provider)) continue;
    picked.push(model);
    seenProviders.add(model.provider);
  }
  return picked.slice(0, 3);
}

function alternativeFor(excludeKey: string, columns: ModelDef[]) {
  const usable = registry.models().filter(
    (m) => m.key !== excludeKey && registry.isUsable(m.provider) && !latestLimit(m),
  );
  const chosen =
    usable.find((m) => columns.some((c) => c.key === m.key)) ??
    usable.filter((m) => m.free).sort((a, b) => b.quality - a.quality)[0] ??
    usable.sort((a, b) => b.quality - a.quality)[0];
  return chosen
    ? {
        key: chosen.key,
        name: chosen.name,
        provider: chosen.provider,
        providerName: PROVIDERS[chosen.provider].name,
      }
    : null;
}

function emptyConversation(model: ModelDef): Conversation {
  const now = Date.now();
  return {
    id: "playground",
    title: "Playground",
    createdAt: now,
    updatedAt: now,
    messages: [],
    modelKey: model.key,
    autoRoute: false,
  };
}

/**
 * Preview answers — deliberately different in shape so a user can feel what
 * a side-by-side comparison is for, even before any key is connected.
 */
function demoAnswer(model: ModelDef, prompt: string, column: number): string {
  const ask = prompt.replace(/\s+/g, " ").trim().slice(0, 140);
  const header = `> **Preview column** · ${model.name} has no key yet. This is scripted sample text.\n\n`;
  const bodies = [
    `**My call:** take the smaller, reversible option first.\n\nOn “${ask}” the deciding factor is not capability — it's the cost of being wrong. A narrow first step keeps the blast radius small and gives you real evidence in a day instead of a week.\n\n- **Do now:** pick the option you can undo.\n- **Measure:** one number that would change your mind.\n- **Revisit:** only if that number moves.\n\nEverything else is taste until you have that measurement.`,
    `**Framing.** There are three plausible paths, and they differ mostly in how much structure you accept up front.\n\n1. **Thin slice** — ship the smallest end-to-end version, learn from contact with reality.\n2. **Platform bet** — build the abstraction first, accept slower feedback.\n3. **Hybrid** — thin slice now, with the seams placed where the platform would go.\n\nFor “${ask}”, the hybrid usually wins: you keep optionality without paying for it yet.`,
    `**Tradeoffs at a glance**\n\n| | Move fast | Build carefully |\n|---|---|---|\n| Time to signal | hours | days |\n| Rework risk | high | low |\n| Team cost | low | medium |\n| Best when | unclear requirements | stable, high-stakes |\n\nGiven “${ask}”, I'd optimise for *signal speed* and treat the first version as a probe, not a commitment.`,
    `**Next 30 minutes**\n\n- Write the one-sentence version of what “done” means.\n- List the two assumptions that would sink this if wrong.\n- Test the cheaper assumption first — a conversation counts as a test.\n- Timebox it, then decide in writing.\n\nThe trap on “${ask}” is polishing the plan instead of touching the risk. Do the uncomfortable step first.`,
  ];
  return header + bodies[column % bodies.length];
}

async function runColumn(opts: {
  model: ModelDef;
  column: number;
  convo: Conversation;
  prompt: string;
  columns: ModelDef[];
  emit: (event: Record<string, unknown>) => void;
  signal: AbortSignal;
}): Promise<void> {
  const { model, column, convo, prompt, columns, emit, signal } = opts;
  const started = Date.now();

  if (!registry.isUsable(model.provider)) {
    const text = demoAnswer(model, prompt, column);
    await typeOut(text, (piece) => emit({ type: "delta", column, text: piece }), signal, 7);
    emit({
      type: "column-done",
      column,
      latencyMs: Date.now() - started,
      tokens: estimateTokens(text),
      demo: true,
    });
    return;
  }

  const pre = checkModel(model);
  if (pre.blocking && pre.limit) {
    emit({
      type: "column-limited",
      column,
      resetAt: pre.limit.resetAt,
      window: pre.limit.window,
      message: pre.limit.message,
      alternative: alternativeFor(model.key, columns),
    });
    return;
  }

  noteRequest(model);
  const built = buildTurns(convo, model, { appendUser: prompt, systemExtra: PLAYGROUND_SYSTEM });
  let text = "";

  try {
    const result = await adapterFor(model.provider).chat({
      provider: model.provider,
      modelId: model.id,
      apiKey: store.getKey(model.provider)?.value ?? "",
      baseUrl: PROVIDERS[model.provider].baseUrl,
      messages: built.turns,
      signal,
      maxTokens: Math.min(model.maxOutput || 2_048, 1_600),
      temperature: 0.65,
      onDelta: (piece) => {
        text += piece;
        emit({ type: "delta", column, text: piece });
      },
      onReasoning: () => {},
      onToolCall: () => {},
      onUsage: (usage) => {
        const total = (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0);
        if (total) noteTokens(model, total);
      },
      onHeaders: () => {},
    });

    noteSuccess(model.provider, Date.now() - started);
    if (!text && result.text) text = result.text;
    emit({
      type: "column-done",
      column,
      latencyMs: Date.now() - started,
      tokens: estimateTokens(text),
      chars: text.length,
    });
  } catch (error) {
    if (isAbort(error)) {
      emit({ type: "column-done", column, interrupted: true, latencyMs: Date.now() - started, tokens: estimateTokens(text) });
      return;
    }
    const providerError =
      error instanceof ProviderError
        ? error
        : new ProviderError({ message: (error as Error).message, status: 500, isLimit: false });
    noteFailure(model.provider, providerError.message);

    if (providerError.isLimit) {
      const entry = noteLimit(model, {
        message: providerError.message,
        retryAfterMs: providerError.retryAfterMs,
        resetAt: providerError.resetAt,
        window: providerError.window,
        source: providerError.retryAfterMs || providerError.resetAt ? "header" : "body",
      });
      emit({
        type: "column-limited",
        column,
        resetAt: entry.resetAt,
        window: entry.window,
        message: entry.message,
        partial: text,
        alternative: alternativeFor(model.key, columns),
      });
      return;
    }

    emit({ type: "column-error", column, message: providerError.message, partial: text });
  }
}

export async function handlePlayground(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as ColumnBody;
  const prompt = String(body.prompt ?? "").trim().slice(0, MAX_PROMPT);
  if (!prompt) {
    res.status(400).json({ error: "prompt is required" });
    return;
  }

  const convo = body.conversationId ? store.getConversation(body.conversationId) : undefined;
  const requested = (body.modelKeys ?? [])
    .map((key) => registry.get(key))
    .filter((model): model is ModelDef => Boolean(model))
    .slice(0, MAX_COLUMNS);
  const columns = requested.length ? requested : defaultColumns();

  if (!columns.length) {
    res.status(503).json({ error: "No models available" });
    return;
  }

  const { emit, close, aborted } = setupSse(res);
  emit({
    type: "open",
    prompt,
    columns: columns.map(columnPayload),
    context: {
      conversationId: convo?.id ?? null,
      messages: convo?.messages.length ?? 0,
      tokens: convo ? convo.messages.reduce((sum, m) => sum + estimateTokens(m.content), 0) : 0,
    },
  });

  try {
    await Promise.all(
      columns.map((model, column) =>
        runColumn({
          model,
          column,
          convo: convo ?? emptyConversation(model),
          prompt,
          columns,
          emit: emit as (event: Record<string, unknown>) => void,
          signal: aborted,
        }),
      ),
    );
    emit({ type: "end" });
  } catch (error) {
    if (!isAbort(error)) {
      console.error("[playground]", error);
      emit({ type: "error", message: (error as Error).message || "Playground failed" });
    }
  } finally {
    close();
    if (!res.writableEnded) res.end();
  }
}

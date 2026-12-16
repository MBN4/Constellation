import type { ChatTurn } from "./providers/index.js";
import type { ChatMessage, Conversation, ModelDef } from "./types.js";
import { registry } from "./registry.js";
import { store } from "./store.js";

export const SYSTEM_PROMPT = `You are an assistant inside Constellation — a workspace that routes one continuous conversation across many different models.

Rules of the room:
- You share the full transcript with every other model in this thread. Never claim to be the only assistant, and never reset the conversation.
- If a "Continuity brief" appears, treat it as authoritative memory of earlier turns.
- When another model handed you the thread, pick up exactly where it stopped instead of restarting.
- Be direct, concrete, and technically accurate. Use Markdown when it helps.
- Never invent tool output, file contents, or citations.`;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // ~4 chars/token for prose, denser for code and CJK. This is deliberately
  // slightly pessimistic so we fail over before a provider rejects the request.
  return Math.ceil(text.length / 3.6);
}

export function estimateMessage(message: ChatMessage): number {
  let tokens = estimateTokens(message.content) + 6;
  if (message.attachments?.length) tokens += message.attachments.length * 850;
  return tokens;
}

export function estimateMessages(messages: ChatMessage[]): number {
  return messages.reduce((sum, message) => sum + estimateMessage(message), 0);
}

export function contextUsage(convo: Conversation, model: ModelDef) {
  const messages = convo.messages;
  const start = convo.compactedUpTo ?? 0;
  const recent = messages.slice(start);
  const pinnedEarlier = messages.slice(0, start).filter((m) => m.pinned && m.role !== "system");
  const briefTokens = convo.brief ? estimateTokens(convo.brief) + 20 : 0;
  const tokens = briefTokens + estimateMessages(recent) + estimateMessages(pinnedEarlier);
  const limit = model.contextWindow;
  return {
    tokens,
    limit,
    pct: Math.min(1, tokens / Math.max(1, limit)),
    messages: recent.length,
    compacted: Boolean(convo.brief),
    headroom: Math.max(0, limit - tokens),
  };
}

export function shouldCompact(convo: Conversation, model: ModelDef): boolean {
  const usage = contextUsage(convo, model);
  return convo.messages.length >= 6 && usage.pct >= store.settings.compactAt;
}

function withImages(message: ChatMessage, model: ModelDef): ChatTurn {
  const supportsImages = model.input.includes("image");
  const images = supportsImages ? (message.attachments ?? []).map((a) => a.url) : undefined;
  return { role: message.role, content: message.content, images };
}

/**
 * Build the provider-agnostic transcript for a model. When the conversation is
 * larger than the target context we trim oldest turns and say so explicitly,
 * so the model knows its memory is partial rather than silently hallucinating.
 */
export function buildTurns(
  convo: Conversation,
  model: ModelDef,
  opts: { systemExtra?: string; appendUser?: string } = {},
): { turns: ChatTurn[]; trimmed: number; tokens: number } {
  const system = [
    SYSTEM_PROMPT,
    `Active model: ${model.name} (${model.provider}). Context window: ${model.contextWindow.toLocaleString()} tokens.`,
    opts.systemExtra ?? "",
    convo.brief ? `Continuity brief (memory of earlier turns):\n${convo.brief}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const start = convo.compactedUpTo ?? 0;
  const pinnedEarlier = convo.messages
    .slice(0, start)
    .filter((m) => m.pinned && m.role !== "system");
  const history = [
    ...pinnedEarlier,
    ...convo.messages.slice(start).filter((m) => m.role !== "system"),
  ];
  const budget = Math.max(2_000, Math.floor(model.contextWindow * 0.9) - estimateTokens(system));
  const turns: ChatTurn[] = [{ role: "system", content: system }];

  let used = 0;
  const selected: ChatMessage[] = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const message = history[i];
    const cost = estimateMessage(message);
    if (used + cost > budget && selected.length > 0) break;
    selected.unshift(message);
    used += cost;
  }
  const dropped = history.length - selected.length;
  if (dropped > 0) {
    turns.push({
      role: "system",
      content: `Note: ${dropped} earlier message(s) were omitted to fit this model's context window. Ask if you need a detail you don't have.`,
    });
  }
  for (const message of selected) {
    if (message.role === "assistant" && !message.content && !message.toolName) continue;
    turns.push(withImages(message, model));
  }
  if (opts.appendUser) turns.push({ role: "user", content: opts.appendUser });
  return { turns, trimmed: dropped, tokens: estimateTokens(system) + used };
}

function locallySummarize(messages: ChatMessage[], previous?: string): string {
  const lines: string[] = [];
  if (previous) lines.push(previous);
  for (const message of messages) {
    const text = message.content.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (message.role === "user") lines.push(`- User asked: ${text.slice(0, 320)}`);
    else if (message.role === "assistant") lines.push(`- Assistant covered: ${text.slice(0, 320)}`);
  }
  return lines.join("\n").slice(0, 6_000);
}

export async function compactConversation(
  convo: Conversation,
  model: ModelDef,
  signal: AbortSignal,
): Promise<{ ok: boolean; brief: string; compactedUpTo: number; note?: string }> {
  const messages = convo.messages;
  if (messages.length < 4) {
    return { ok: false, brief: convo.brief ?? "", compactedUpTo: convo.compactedUpTo ?? 0, note: "Thread is too short to compact." };
  }

  // Leave the most recent turns verbatim; summarize everything before them.
  const keepRecent = Math.min(6, Math.max(2, Math.floor(messages.length / 3)));
  const cutoff = messages.length - keepRecent;
  const older = messages.slice(0, cutoff);
  const transcript = older
    .map((m) => `${m.role.toUpperCase()}: ${m.content}${m.attachments?.length ? ` [${m.attachments.length} image(s)]` : ""}`)
    .join("\n\n")
    .slice(0, 90_000);

  const candidates = registry
    .models()
    .filter(
      (m) =>
        m.free &&
        store.getKey(m.provider) &&
        m.key !== model.key &&
        m.contextWindow >= 32_000 &&
        m.quality >= 55,
    )
    .sort((a, b) => b.speed + b.quality - (a.speed + a.quality));

  if (candidates.length) {
    const summarizer = candidates[0];
    const prompt = `You compress conversation history into a continuity brief so a different AI model can seamlessly continue.

Write a dense, factual brief (max 500 words) with these sections:
- Goal: what the user is ultimately trying to accomplish
- Facts & constraints: names, numbers, paths, APIs, decisions, preferences
- Work so far: what was built/answered, with key code or outputs that matter
- Open threads: what is unfinished, plus the last concrete question/instruction

Do not add commentary, praise, or new ideas. Preserve exact identifiers. Write in third person.

${convo.brief ? `Existing brief to merge:\n${convo.brief}\n\n` : ""}Transcript:
${transcript}`;

    const { adapterFor, PROVIDERS } = await import("./providers/index.js");
    const key = store.getKey(summarizer.provider);
    if (key) {
      try {
        let text = "";
        const result = await adapterFor(summarizer.provider).chat({
          provider: summarizer.provider,
          modelId: summarizer.id,
          apiKey: key.value,
          baseUrl: PROVIDERS[summarizer.provider].baseUrl,
          messages: [
            { role: "system", content: "You are a precise context compiler. Output only the brief." },
            { role: "user", content: prompt },
          ],
          signal,
          maxTokens: 1_400,
          temperature: 0.2,
          onDelta: (piece) => {
            text += piece;
          },
          onReasoning: () => {},
          onToolCall: () => {},
          onUsage: () => {},
          onHeaders: () => {},
        });
        const brief = (result.text || text).trim();
        if (brief.length > 60) {
          return { ok: true, brief, compactedUpTo: cutoff };
        }
      } catch {
        /* fall through to local summary */
      }
    }
  }

  return {
    ok: true,
    brief: locallySummarize(older, convo.brief),
    compactedUpTo: cutoff,
    note: "Compacted locally (no model available for a richer summary).",
  };
}

export function autoTitle(text: string): string {
  const cleaned = text.replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return "Untitled thread";
  const cut = cleaned.slice(0, 64);
  const trimmed = cut.length === 64 ? `${cut.slice(0, cut.lastIndexOf(" ") || 60)}…` : cut;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

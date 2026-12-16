import type { Request, Response } from "express";
import crypto from "node:crypto";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { adapterFor, PROVIDERS, ProviderError } from "./providers/index.js";
import type { ChatTurn, ToolCall } from "./providers/index.js";
import {
  autoTitle,
  buildTurns,
  compactConversation,
  contextUsage,
  estimateMessage,
  shouldCompact,
} from "./context.js";
import {
  checkModel,
  latestLimit,
  noteFailure,
  noteLimit,
  noteRequest,
  noteSuccess,
  noteTokens,
} from "./limits.js";
import { recommend, type Recommendation } from "./router.js";
import { toolSpecs, runTool } from "./tools.js";
import { TOOLS } from "./tools.js";
import { setupSse, isAbort, type Emit } from "./sse.js";
import type { ChatMessage, ChatRequestBody, Conversation, ModelDef, StreamEvent } from "./types.js";

const MAX_TOOL_ROUNDS = 3;
const MAX_FAILOVERS = 3;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

function recPayload(rec: Recommendation) {
  return {
    key: rec.model.key,
    name: rec.model.name,
    provider: rec.model.provider,
    providerName: PROVIDERS[rec.model.provider].name,
    family: rec.model.family,
    quality: rec.model.quality,
    speed: rec.model.speed,
    contextWindow: rec.model.contextWindow,
    free: rec.model.free,
    reasons: rec.reasons,
    score: rec.score,
    availableAt: rec.availableAt,
  };
}

function limitPayload(model: ModelDef, entry: ReturnType<typeof noteLimit>, recs: Recommendation[]) {
  return {
    type: "limit" as const,
    key: entry.key,
    modelKey: model.key,
    modelName: model.name,
    provider: model.provider,
    providerName: PROVIDERS[model.provider].name,
    window: entry.window,
    resetAt: entry.resetAt,
    resetInMs: Math.max(0, entry.resetAt - Date.now()),
    message: entry.message,
    soft: Boolean(entry.soft),
    accountWide: Boolean(entry.accountWide),
    reason: entry.reason,
    recommendations: recs.slice(0, 4).map(recPayload),
  };
}

function usableModels(): ModelDef[] {
  return registry.models().filter((m) => registry.isUsable(m.provider));
}

function bestUsable(exclude?: string): ModelDef | null {
  const list = usableModels().filter((m) => m.key !== exclude);
  const free = list.filter((m) => m.free && !latestLimit(m));
  const pool = free.length ? free : list.filter((m) => !latestLimit(m));
  return pool.sort((a, b) => b.quality - a.quality)[0] ?? null;
}

function safeRecommendations(convo: Conversation, current: ModelDef, needed: number): Recommendation[] {
  const free = recommend(convo, { current, neededTokens: needed, mustFit: true, limit: 4 });
  if (free.length) return free;
  return recommend(convo, {
    current,
    neededTokens: needed,
    mustFit: true,
    allowPaid: true,
    limit: 4,
  });
}

function contextOverflow(error: ProviderError): boolean {
  return (
    [400, 413, 422].includes(error.status) &&
    /context|token|too (long|large)|maximum.*length|exceed/i.test(error.message)
  );
}

function cleanAttachments(input: ChatRequestBody["attachments"]): ChatMessage["attachments"] {
  if (!input?.length) return undefined;
  return input
    .filter((a) => a?.type === "image" && typeof a.url === "string" && /^data:image\//.test(a.url))
    .slice(0, 3)
    .filter((a) => a.url.length <= MAX_ATTACHMENT_BYTES)
    .map((a) => ({ type: "image" as const, url: a.url, name: a.name?.slice(0, 80) }));
}

export async function handleChat(req: Request, res: Response): Promise<void> {
  const body = req.body as ChatRequestBody;
  if (!body || typeof body.content !== "string") {
    res.status(400).json({ error: "content is required" });
    return;
  }
  const content = body.content.slice(0, 60_000);
  const attachments = cleanAttachments(body.attachments);

  let convo = body.conversationId ? store.getConversation(body.conversationId) : undefined;
  if (!convo) {
    const fallback = registry.pickDefault();
    if (!fallback) {
      res.status(503).json({ error: "No models available" });
      return;
    }
    convo = store.createConversation(fallback.key);
  }

  const { emit, close, aborted } = setupSse(res);
  let closed = false;
  const finish = (event?: StreamEvent) => {
    if (event) emit(event);
    if (!closed) {
      closed = true;
      close();
      res.end();
    }
  };

  try {
    // ── 1. Fold the new turn into the thread ──────────────────────────────
    if (!body.continue && !body.regenerate) {
      convo.messages.push({
        id: crypto.randomUUID(),
        role: "user",
        content,
        attachments,
        createdAt: Date.now(),
      });
      if (!convo.title || convo.title === "Untitled thread") {
        convo.title = autoTitle(content || "Image question");
      }
    } else if (body.regenerate) {
      while (convo.messages.at(-1)?.role === "assistant") convo.messages.pop();
    }

    let continuation = "";
    if (body.continue) {
      const last = convo.messages.at(-1);
      if (last?.role === "assistant") {
        continuation = last.content;
        last.interrupted = false;
        delete last.error;
      } else {
        body.continue = false;
      }
    }

    store.updateConversation(convo.id, { messages: convo.messages });

    // ── 2. Which model should answer? ─────────────────────────────────────
    const requested = registry.get(body.modelKey ?? convo.modelKey) ?? registry.get(convo.modelKey);
    let model = requested ?? registry.pickDefault();
    if (!model) {
      emit({ type: "error", message: "No models are configured. Add a provider key in Settings." });
      finish();
      return;
    }

    const demoMode = usableModels().length === 0;
    emit({
      type: "meta",
      conversationId: convo.id,
      modelKey: model.key,
      modelName: model.name,
      provider: model.provider,
      providerName: PROVIDERS[model.provider].name,
      free: model.free,
      demo: demoMode,
      title: convo.title,
    });

    if (demoMode) {
      await streamDemo({ model, convo, emit, signal: aborted, continuation });
      store.updateConversation(convo.id, { messages: convo.messages, modelKey: model.key });
      finish({ type: "done", conversation: convo, demo: true });
      return;
    }

    // Model picked manually may not have a key (e.g. a paid label) — reroute.
    if (!registry.isUsable(model.provider)) {
      const replacement = bestUsable(model.key);
      if (!replacement) {
        emit({
          type: "notice",
          level: "warn",
          title: "No provider keys yet",
          detail: "Add an OpenRouter, Gemini, Groq, SambaNova or NVIDIA key in Settings to start chatting.",
        });
        finish({ type: "error", message: "No usable providers" });
        return;
      }
      emit({
        type: "handoff",
        from: { key: model.key, name: model.name, provider: model.provider },
        to: { key: replacement.key, name: replacement.name, provider: replacement.provider },
        reason: `No key configured for ${PROVIDERS[model.provider].name}`,
      });
      model = replacement;
    }

    // ── 3. Compaction / context ───────────────────────────────────────────
    if (body.compact || shouldCompact(convo, model)) {
      emit({ type: "notice", level: "info", title: "Compacting context", detail: "Summarising earlier turns so every model keeps the thread's memory." });
      const result = await compactConversation(convo, model, aborted);
      if (result.ok) {
        convo.brief = result.brief;
        convo.compactedUpTo = result.compactedUpTo;
        store.updateConversation(convo.id, { brief: convo.brief, compactedUpTo: convo.compactedUpTo });
        emit({
          type: "notice",
          level: "success",
          title: "Context compacted",
          detail: `${result.compactedUpTo} earlier messages folded into a continuity brief${result.note ? ` · ${result.note}` : ""}.`,
        });
      }
    }

    let needed = contextUsage(convo, model).tokens + 1_600;

    // ── 4. Respect known limits before we even call out ───────────────────
    const precheck = checkModel(model);
    if (precheck.blocking && precheck.limit) {
      const recs = safeRecommendations(convo, model, needed);
      emit(limitPayload(model, precheck.limit, recs));
      if (convo.autoRoute && recs.length) {
        const next = recs[0].model;
        emit({
          type: "handoff",
          from: { key: model.key, name: model.name, provider: model.provider },
          to: { key: next.key, name: next.name, provider: next.provider },
          reason: `${model.name} is cooling down`,
          resetAt: precheck.limit.resetAt,
        });
        model = next;
      } else {
        finish({
          type: "error",
          message: `${model.name} is rate-limited until ${new Date(precheck.limit.resetAt).toLocaleTimeString()}.`,
          retryAt: precheck.limit.resetAt,
        });
        return;
      }
    } else if (precheck.limit) {
      emit(limitPayload(model, precheck.limit, safeRecommendations(convo, model, needed)));
    }

    // ── 5. Context window fit ─────────────────────────────────────────────
    if (needed > model.contextWindow * 0.96) {
      const recs = recommend(convo, {
        current: model,
        neededTokens: needed,
        mustFit: true,
        allowPaid: true,
        limit: 4,
      });
      emit({
        type: "notice",
        level: "warn",
        title: "Thread exceeds this model's context",
        detail: `${model.name} can hold ${model.contextWindow.toLocaleString()} tokens; this thread needs ~${needed.toLocaleString()}.`,
      });
      if (convo.autoRoute && recs.length) {
        emit({
          type: "handoff",
          from: { key: model.key, name: model.name, provider: model.provider },
          to: { key: recs[0].model.key, name: recs[0].model.name, provider: recs[0].model.provider },
          reason: "Larger context window",
        });
        model = recs[0].model;
        needed = contextUsage(convo, model).tokens + 1_600;
      } else if (!convo.brief) {
        const result = await compactConversation(convo, model, aborted);
        if (result.ok) {
          convo.brief = result.brief;
          convo.compactedUpTo = result.compactedUpTo;
          store.updateConversation(convo.id, { brief: convo.brief, compactedUpTo: convo.compactedUpTo });
          needed = contextUsage(convo, model).tokens + 1_600;
        }
      }
    }

    // ── 6. Assistant placeholder ──────────────────────────────────────────
    let assistant: ChatMessage;
    if (body.continue) {
      assistant = convo.messages.at(-1)!;
      assistant.modelKey = model.key;
      assistant.interrupted = false;
      assistant.usedTools = assistant.usedTools ?? [];
    } else {
      assistant = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "",
        createdAt: Date.now(),
        modelKey: model.key,
        startedBy: model.key,
        usedTools: [],
      };
      convo.messages.push(assistant);
    }
    convo.modelKey = model.key;
    store.updateConversation(convo.id, { messages: convo.messages, modelKey: model.key });

    emit({
      type: "meta",
      conversationId: convo.id,
      messageId: assistant.id,
      modelKey: model.key,
      modelName: model.name,
      provider: model.provider,
      providerName: PROVIDERS[model.provider].name,
      free: model.free,
      title: convo.title,
    });

    const toolsAllowed = store.settings.toolsEnabled && TOOLS.length > 0;
    const startingModel = model;
    let attempts = 0;
    let lastLimit: ReturnType<typeof noteLimit> | null = null;
    let lastRecs: Recommendation[] = [];
    let sawPartial = false;

    // ── 7. Attempt loop with failover ─────────────────────────────────────
    while (attempts < MAX_FAILOVERS) {
      attempts += 1;
      const attemptModel = model;
      const built = buildTurns(convo, attemptModel, {
        systemExtra: continuation && assistant.content
          ? "The previous model was interrupted mid-answer. Continue from its last sentence without repeating text."
          : "",
        appendUser: continuation && assistant.content
          ? "Continue the answer from exactly where it stopped. Do not repeat previous text."
          : undefined,
      });
      if (built.trimmed > 0) {
        emit({
          type: "notice",
          level: "info",
          title: "Trimmed older turns",
          detail: `${built.trimmed} message(s) omitted to fit ${attemptModel.name}'s context window. Compact the thread to keep a durable summary.`,
        });
      }
      let turns: ChatTurn[] = built.turns;

      const pre = checkModel(attemptModel);
      if (pre.blocking && pre.limit) {
        lastLimit = pre.limit;
        const recs = safeRecommendations(convo, attemptModel, needed);
        lastRecs = recs;
        emit(limitPayload(attemptModel, pre.limit, recs));
        const next = convo.autoRoute ? recs[0]?.model : undefined;
        if (!next) break;
        emit({
          type: "handoff",
          from: { key: attemptModel.key, name: attemptModel.name, provider: attemptModel.provider },
          to: { key: next.key, name: next.name, provider: next.provider },
          reason: "Quota reached",
        });
        model = next;
        convo.modelKey = next.key;
        assistant.modelKey = next.key;
        continue;
      }

      noteRequest(attemptModel);
      const maxTokens = Math.min(attemptModel.maxOutput || 4_096, attemptModel.free ? 8_192 : 16_000);
      let roundText = "";

      try {
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
          if (round > 0 && assistant.content && !assistant.content.endsWith("\n")) {
            assistant.content += "\n\n";
            emit({ type: "delta", text: "\n\n" });
          }
          roundText = "";
          let result: Awaited<ReturnType<ReturnType<typeof adapterFor>["chat"]>>;
          const adapter = adapterFor(attemptModel.provider);
          const key = store.getKey(attemptModel.provider);
          result = await adapter.chat({
            provider: attemptModel.provider,
            modelId: attemptModel.id,
            apiKey: key?.value ?? "",
            baseUrl: PROVIDERS[attemptModel.provider].baseUrl,
            messages: turns,
            signal: aborted,
            maxTokens,
            tools: toolsAllowed && attemptModel.tools ? toolSpecs() : undefined,
            onDelta: (piece) => {
              sawPartial = true;
              assistant.content += piece;
              roundText += piece;
              emit({ type: "delta", text: piece });
            },
            onReasoning: (piece) => {
              if (!store.settings.showReasoning) return;
              assistant.reasoning = (assistant.reasoning ?? "") + piece;
              emit({ type: "reasoning", text: piece });
            },
            onToolCall: () => {},
            onUsage: (usage) => {
              const total = (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0);
              if (total) noteTokens(attemptModel, total);
            },
            onHeaders: () => {},
          });

          if (result.toolCalls.length && toolsAllowed && attemptModel.tools && round < MAX_TOOL_ROUNDS) {
            turns = [
              ...turns,
              {
                role: "assistant",
                content: result.text,
                toolCalls: result.toolCalls,
              },
            ];
            for (const call of result.toolCalls as ToolCall[]) {
              assistant.usedTools = [...(assistant.usedTools ?? []), call.name];
              emit({ type: "tool", status: "running", name: call.name, args: call.arguments, callId: call.id });
              const output = await runTool(call.name, call.arguments, aborted);
              emit({
                type: "tool",
                status: "done",
                name: call.name,
                callId: call.id,
                result: output.slice(0, 1_200),
              });
              turns.push({ role: "tool", content: output, toolCallId: call.id, name: call.name });
            }
            store.updateConversation(convo.id, { messages: convo.messages });
            continue;
          }
          break;
        }

        noteSuccess(attemptModel.provider);
        const usage = contextUsage(convo, attemptModel);
        store.updateConversation(convo.id, { messages: convo.messages });
        emit({
          type: "usage",
          context: usage,
          promptTokens: built.tokens,
        });
        emit({
          type: "done",
          conversation: convo,
          messageId: assistant.id,
          modelKey: attemptModel.key,
          handoffs: attemptModel.key !== startingModel.key,
          context: usage,
        });
        finish();
        return;
      } catch (error) {
        if (isAbort(error)) {
          assistant.interrupted = true;
          store.updateConversation(convo.id, { messages: convo.messages });
          finish();
          return;
        }

        const providerError =
          error instanceof ProviderError
            ? error
            : new ProviderError({ message: (error as Error).message, status: 500, isLimit: false });
        noteFailure(attemptModel.provider, providerError.message);

        const overflow = contextOverflow(providerError);
        if (providerError.isLimit || overflow) {
          const entry = noteLimit(attemptModel, {
            message: providerError.message,
            retryAfterMs: providerError.retryAfterMs,
            resetAt: providerError.resetAt,
            window: providerError.window,
            reason: overflow ? "context" : undefined,
            source: providerError.retryAfterMs || providerError.resetAt ? "header" : "body",
          });
          lastLimit = entry;
          const recs = safeRecommendations(convo, attemptModel, needed);
          lastRecs = recs;
          emit(limitPayload(attemptModel, entry, recs));

          emit({
            type: "notice",
            level: "warn",
            title: overflow ? "Context overflow" : "Provider limit hit",
            detail: providerError.message,
          });

          if (assistant.content.trim()) {
            // Salvage what we have: stop cleanly and let the user continue elsewhere.
            assistant.interrupted = true;
            store.updateConversation(convo.id, { messages: convo.messages });
            emit({
              type: "done",
              conversation: convo,
              messageId: assistant.id,
              interrupted: true,
              retryAt: entry.resetAt,
              context: contextUsage(convo, attemptModel),
            });
            finish();
            return;
          }

          const next = convo.autoRoute && attempts < MAX_FAILOVERS ? recs[0]?.model : undefined;
          if (!next) break;
          emit({
            type: "handoff",
            from: { key: attemptModel.key, name: attemptModel.name, provider: attemptModel.provider },
            to: { key: next.key, name: next.name, provider: next.provider },
            reason: overflow ? "Bigger context window" : "Rate limit — instant failover",
          });
          model = next;
          convo.modelKey = next.key;
          assistant.modelKey = next.key;
          continue;
        }

        // Non-limit error: one silent retry on a different provider if we have nothing yet.
        if (!assistant.content.trim() && convo.autoRoute && attempts < 2) {
          const next = bestUsable(attemptModel.key);
          if (next && next.provider !== attemptModel.provider) {
            emit({
              type: "handoff",
              from: { key: attemptModel.key, name: attemptModel.name, provider: attemptModel.provider },
              to: { key: next.key, name: next.name, provider: next.provider },
              reason: `Provider error: ${providerError.message.slice(0, 120)}`,
            });
            model = next;
            convo.modelKey = next.key;
            assistant.modelKey = next.key;
            continue;
          }
        }

        assistant.error = providerError.message;
        assistant.interrupted = true;
        store.updateConversation(convo.id, { messages: convo.messages });
        emit({ type: "error", message: providerError.message });
        finish({
          type: "done",
          conversation: convo,
          messageId: assistant.id,
          error: providerError.message,
          context: contextUsage(convo, attemptModel),
        });
        return;
      }
    }

    // Every attempt was limited.
    assistant.interrupted = true;
    store.updateConversation(convo.id, { messages: convo.messages });
    emit({
      type: "error",
      message:
        lastLimit
          ? `All available models are cooling down. ${lastLimit.model} resets at ${new Date(lastLimit.resetAt).toLocaleTimeString()}.`
          : "Every available model failed. Check your keys in Settings.",
      retryAt: lastLimit?.resetAt,
      recommendations: lastRecs.map(recPayload),
    });
    finish({
      type: "done",
      conversation: convo,
      interrupted: true,
      context: contextUsage(convo, model),
    });
  } catch (error) {
    if (!isAbort(error)) {
      console.error("[chat]", error);
      emit({ type: "error", message: (error as Error).message || "Unexpected server error" });
    }
    finish();
  }
}

/** No keys yet? Still show the product working, and say exactly how to light it up. */
async function streamDemo(opts: {
  model: ModelDef;
  convo: Conversation;
  emit: Emit;
  signal: AbortSignal;
  continuation: string;
}): Promise<void> {
  const { emit, convo, signal } = opts;
  const models = registry.models();
  const free = models.filter((m) => m.free);
  const providers = [...new Set(free.map((m) => PROVIDERS[m.provider].name))];
  const text = `### Welcome to Constellation 🌌

This is the **live UI in preview mode** — no provider keys are connected yet, so nothing is leaving your machine.

You're looking at a catalogue of **${models.length} models** across **${new Set(models.map((m) => m.provider)).size} providers**, including ${providers.slice(0, 6).join(", ")} and ${Math.max(0, providers.length - 6)} more.

**Why this exists**
- Every free model in one thread — switch mid-conversation and the next model inherits the *entire* transcript.
- When a model hits its free limit, Constellation shows the exact reset countdown and recommends the strongest alternative that still has quota.
- Your keys are encrypted at rest (AES-256-GCM) and never leave this machine.

**Light it up in 30 seconds**
1. Open **Settings → Providers** (bottom-left).
2. Paste an [OpenRouter](https://openrouter.ai/keys) key — one key unlocks free models from Meta, NVIDIA, Google, Z.ai, Liquid and more.
3. Optional: add **Google AI Studio**, **Groq**, **Cerebras**, **SambaNova** or **NVIDIA NIM** keys for extra free quotas, or point Constellation at a local **Ollama**.
4. Send a message. If a model is busy, routing happens automatically.

> Tip: press **⌘K** / **Ctrl+K** to jump between models and threads.

Ask me anything once a key is connected — I'll route it to the best free model available right now.`;

  const assistant: ChatMessage = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: "",
    createdAt: Date.now(),
    modelKey: "preview",
    startedBy: "preview",
  };
  convo.messages.push(assistant);

  if (opts.continuation) {
    assistant.content = opts.continuation;
  }

  // Stream word by word so the interface feels alive even offline.
  const words = text.split(/(\s+)/);
  for (const word of words) {
    if (signal.aborted) break;
    assistant.content += word;
    emit({ type: "delta", text: word });
    await new Promise((resolve) => setTimeout(resolve, word.trim() ? 12 : 4));
  }
  emit({ type: "usage", context: contextUsage(convo, opts.model) });
}

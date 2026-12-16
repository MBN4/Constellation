import {
  type Adapter,
  type ChatRequest,
  type ChatResult,
  type ChatTurn,
  type DiscoveredModel,
  type ToolCall,
  ProviderError,
  errorMessageFromBody,
  extractLimitIntel,
  windowFor,
} from "./base.js";
import type { Modality } from "../types.js";

/** Small incremental SSE reader that survives arbitrary chunk boundaries. */
export class SseReader {
  private buffer = "";
  private decoder = new TextDecoder();
  private done = false;

  constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  async *[Symbol.asyncIterator](): AsyncGenerator<string> {
    while (!this.done) {
      const { value, done } = await this.reader.read();
      if (done) {
        this.done = true;
        break;
      }
      this.buffer += this.decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, idx).replace(/\r$/, "");
        this.buffer = this.buffer.slice(idx + 1);
        if (line.startsWith("data:")) {
          const payload = line.slice(5).trim();
          if (payload) yield payload;
        }
      }
    }
    const tail = this.buffer.trim();
    if (tail.startsWith("data:")) {
      const payload = tail.slice(5).trim();
      if (payload) yield payload;
    }
  }
}

function toOpenAiContent(turn: ChatTurn): unknown {
  if (!turn.images?.length) return turn.content;
  return [
    { type: "text", text: turn.content || "Describe this image." },
    ...turn.images.map((url) => ({ type: "image_url", image_url: { url } })),
  ];
}

function buildMessages(messages: ChatTurn[]): unknown[] {
  return messages.map((turn) => {
    if (turn.role === "tool") {
      return { role: "tool", tool_call_id: turn.toolCallId, content: turn.content };
    }
    if (turn.role === "assistant" && turn.toolCalls?.length) {
      return {
        role: "assistant",
        content: turn.content || null,
        tool_calls: turn.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.arguments },
        })),
      };
    }
    return { role: turn.role, content: toOpenAiContent(turn) };
  });
}

const USAGE_STREAM_PROVIDERS = new Set(["openrouter", "openai", "groq", "cerebras", "xai"]);

export const openAiCompatible: Adapter = {
  kind: "openai",
  async chat(req: ChatRequest): Promise<ChatResult> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    if (req.apiKey) headers.Authorization = `Bearer ${req.apiKey}`;
    if (req.provider === "openrouter") {
      headers["HTTP-Referer"] = "http://localhost:8787";
      headers["X-Title"] = "Constellation";
    }

    const body: Record<string, unknown> = {
      model: req.modelId,
      messages: buildMessages(req.messages),
      stream: true,
    };
    // OpenAI's reasoning models only accept the default temperature.
    if (req.provider !== "openai") body.temperature = req.temperature ?? 0.7;
    const maxTokens = Math.max(64, Math.min(req.maxTokens, 32_000));
    if (req.provider === "openai") body.max_completion_tokens = maxTokens;
    else body.max_tokens = maxTokens;
    if (USAGE_STREAM_PROVIDERS.has(req.provider)) {
      body.stream_options = { include_usage: true };
    }
    if (req.tools?.length) {
      body.tools = req.tools.map((tool) => ({
        type: "function",
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
      body.tool_choice = "auto";
    }

    let res: Response;
    try {
      res = await fetch(`${req.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
      throw new ProviderError({
        message: `Could not reach the provider: ${(error as Error).message}`,
        status: 502,
        isLimit: false,
      });
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const intel = extractLimitIntel(res.headers, text);
      const message = errorMessageFromBody(text) || `HTTP ${res.status}`;
      const quotaSignal = /rate.?limit|too many|quota|credit|billing|exceed/i.test(`${message} ${text}`);
      throw new ProviderError({
        message,
        status: res.status,
        body: text.slice(0, 4000),
        retryAfterMs: intel.retryAfterMs,
        resetAt: intel.resetAt,
        window: intel.window ?? (intel.retryAfterMs ? windowFor(intel.retryAfterMs) : undefined),
        isLimit: res.status === 429 || res.status === 402 || (res.status === 403 && quotaSignal),
      });
    }

    req.onHeaders(res.headers);
    if (!res.body) throw new ProviderError({ message: "Empty response stream", status: 502, isLimit: false });

    let text = "";
    let reasoning = "";
    let usage: { promptTokens?: number; completionTokens?: number } = {};
    let finishReason: string | undefined;
    const calls = new Map<number, ToolCall>();
    const reader = res.body.getReader();

    for await (const payload of new SseReader(reader)) {
      if (payload === "[DONE]") break;
      let json: Record<string, any>;
      try {
        json = JSON.parse(payload);
      } catch {
        continue;
      }
      if (json.error) {
        const message = json.error.message ?? "Provider error mid-stream";
        const intel = extractLimitIntel(new Headers(), JSON.stringify(json));
        const isLimit = /rate.?limit|too many|quota|credit|billing|exceed/i.test(message) || Boolean(intel.retryAfterMs);
        throw new ProviderError({
          message,
          status: isLimit ? 429 : 500,
          isLimit,
          retryAfterMs: intel.retryAfterMs,
          resetAt: intel.resetAt,
          window: intel.window,
        });
      }
      const choice = json.choices?.[0];
      if (choice?.delta) {
        const delta = choice.delta;
        const piece = typeof delta.content === "string" ? delta.content : "";
        if (piece) {
          text += piece;
          req.onDelta(piece);
        }
        const think = delta.reasoning_content ?? delta.reasoning;
        if (typeof think === "string" && think) {
          reasoning += think;
          req.onReasoning(think);
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const part of delta.tool_calls) {
            const index = typeof part.index === "number" ? part.index : 0;
            const existing = calls.get(index) ?? { id: "", name: "", arguments: "" };
            if (part.id) existing.id = part.id;
            if (part.function?.name) existing.name += part.function.name;
            if (part.function?.arguments) existing.arguments += part.function.arguments;
            calls.set(index, existing);
          }
        }
      }
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      if (json.usage) {
        usage = {
          promptTokens: json.usage.prompt_tokens ?? usage.promptTokens,
          completionTokens: json.usage.completion_tokens ?? usage.completionTokens,
        };
      }
    }

    const toolCalls = [...calls.values()]
      .filter((call) => call.name)
      .map((call, i) => ({ ...call, id: call.id || `call_${Date.now()}_${i}` }));
    for (const call of toolCalls) req.onToolCall(call);
    if (usage.promptTokens || usage.completionTokens) req.onUsage(usage);

    return { text, reasoning, usage, toolCalls, finishReason };
  },

  async listModels(apiKey: string, baseUrl: string): Promise<DiscoveredModel[]> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const isGitHub = baseUrl.includes("models.github.ai");
    const url = isGitHub
      ? "https://models.github.ai/catalog/models"
      : `${baseUrl.replace(/\/$/, "")}/models`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new ProviderError({
        message: `Model list failed: ${errorMessageFromBody(body) || res.status}`,
        status: res.status,
        isLimit: false,
      });
    }
    const json = (await res.json()) as { data?: any[] } | any[];
    const rows = Array.isArray(json) ? json : (json.data ?? []);
    return rows.map((model) => {
      if (isGitHub) {
        const modalities = (model.supported_input_modalities ?? ["text"]) as Modality[];
        return {
          id: model.id,
          name: model.name ?? model.id,
          contextWindow: model.limits?.max_input_tokens ?? model.context_length ?? 131_072,
          maxOutput: model.limits?.max_output_tokens ?? 16_384,
          input: modalities,
          tools: Boolean(model.capabilities?.function_calling ?? true),
          reasoning: Boolean(model.capabilities?.reasoning),
          free: true,
          freeNote: "Free tier · GitHub Models",
          createdAt: model.created_at ? Date.parse(model.created_at) : undefined,
        } satisfies DiscoveredModel;
      }
      const input = (model.architecture?.input_modalities ?? ["text"]) as Modality[];
      const supported: string[] = model.supported_parameters ?? [];
      return {
        id: model.id,
        name: model.name ?? model.id,
        // 0 means "unknown": the registry can then fall back to curated metadata.
        contextWindow: model.context_length ?? model.context_window ?? model.max_context_length ?? 0,
        maxOutput: model.top_provider?.max_completion_tokens ?? model.max_output_tokens ?? undefined,
        input,
        tools: supported.includes("tools") || Boolean(model.capabilities?.function_calling),
        reasoning: supported.includes("reasoning") || Boolean(model.reasoning),
        free: Number(model.pricing?.prompt ?? 1) === 0 && Number(model.pricing?.completion ?? 1) === 0,
        createdAt: model.created ? model.created * 1000 : undefined,
      } satisfies DiscoveredModel;
    });
  },
};

import {
  type Adapter,
  type ChatRequest,
  type ChatResult,
  type ChatTurn,
  type DiscoveredModel,
  type ToolCall,
  type Usage,
  ProviderError,
  errorMessageFromBody,
  extractLimitIntel,
  windowFor,
} from "./base.js";
import { SseReader } from "./openai.js";

const ANTHROPIC_VERSION = "2023-06-01";

function toBlocks(turn: ChatTurn): unknown {
  const blocks: Array<Record<string, unknown>> = [];
  if (turn.content) blocks.push({ type: "text", text: turn.content });
  for (const image of turn.images ?? []) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(image);
    if (match) {
      blocks.push({
        type: "image",
        source: { type: "base64", media_type: match[1], data: match[2] },
      });
    }
  }
  return blocks;
}

function buildMessages(messages: ChatTurn[]): {
  system?: string;
  messages: Array<Record<string, unknown>>;
} {
  let system: string | undefined;
  const out: Array<Record<string, unknown>> = [];
  for (const turn of messages) {
    if (turn.role === "system") {
      system = system ? `${system}\n\n${turn.content}` : turn.content;
      continue;
    }
    if (turn.role === "tool") {
      out.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: turn.toolCallId,
            content: turn.content,
          },
        ],
      });
      continue;
    }
    if (turn.role === "assistant" && turn.toolCalls?.length) {
      const blocks = toBlocks(turn) as Array<Record<string, unknown>>;
      for (const call of turn.toolCalls) {
        let input: unknown = {};
        try {
          input = JSON.parse(call.arguments || "{}");
        } catch {
          input = {};
        }
        blocks.push({ type: "tool_use", id: call.id, name: call.name, input });
      }
      out.push({ role: "assistant", content: blocks });
      continue;
    }
    out.push({ role: turn.role, content: toBlocks(turn) });
  }
  return { system, messages: out };
}

const CLAUDE_CONTEXT: Array<[RegExp, number]> = [
  [/claude-(opus|sonnet)-4\.[5-9]|claude-4\.[5-9]/i, 1_000_000],
  [/claude/i, 200_000],
];

export const anthropicNative: Adapter = {
  kind: "anthropic",
  async chat(req: ChatRequest): Promise<ChatResult> {
    const { system, messages } = buildMessages(req.messages);
    const body: Record<string, unknown> = {
      model: req.modelId,
      messages,
      max_tokens: Math.max(256, Math.min(req.maxTokens, 32_000)),
      temperature: req.temperature ?? 0.7,
      stream: true,
    };
    if (system) body.system = system;
    if (req.tools?.length) {
      body.tools = req.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.parameters,
      }));
    }

    let res: Response;
    try {
      res = await fetch(`${req.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          "x-api-key": req.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
      throw new ProviderError({
        message: `Could not reach Anthropic: ${(error as Error).message}`,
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
    let usage: Usage = {};
    let finishReason: string | undefined;
    const toolCalls: ToolCall[] = [];
    let currentTool: { id: string; name: string; json: string } | null = null;
    const reader = res.body.getReader();

    for await (const payload of new SseReader(reader)) {
      let json: Record<string, any>;
      try {
        json = JSON.parse(payload);
      } catch {
        continue;
      }
      switch (json.type) {
        case "message_start": {
          usage.promptTokens = json.message?.usage?.input_tokens;
          break;
        }
        case "content_block_start": {
          const block = json.content_block;
          if (block?.type === "tool_use") {
            currentTool = { id: block.id, name: block.name, json: "" };
          }
          break;
        }
        case "content_block_delta": {
          const delta = json.delta;
          if (delta?.type === "text_delta" && delta.text) {
            text += delta.text;
            req.onDelta(delta.text);
          } else if (delta?.type === "thinking_delta" && delta.thinking) {
            reasoning += delta.thinking;
            req.onReasoning(delta.thinking);
          } else if (delta?.type === "input_json_delta" && currentTool) {
            currentTool.json += delta.partial_json ?? "";
          }
          break;
        }
        case "content_block_stop": {
          if (currentTool) {
            const call = {
              id: currentTool.id,
              name: currentTool.name,
              arguments: currentTool.json || "{}",
            };
            toolCalls.push(call);
            req.onToolCall(call);
            currentTool = null;
          }
          break;
        }
        case "message_delta": {
          usage.completionTokens = json.usage?.output_tokens ?? usage.completionTokens;
          finishReason = json.delta?.stop_reason ?? finishReason;
          break;
        }
        case "error": {
          const message = json.error?.message ?? "Anthropic error mid-stream";
          const isLimit = /rate.?limit|too many|quota|credit|billing|overloaded/i.test(message);
          throw new ProviderError({
            message,
            status: isLimit ? 429 : 500,
            isLimit,
          });
        }
      }
    }

    if (usage.promptTokens || usage.completionTokens) req.onUsage(usage);
    return { text, reasoning, usage, toolCalls, finishReason };
  },

  async listModels(apiKey: string, baseUrl: string): Promise<DiscoveredModel[]> {
    const res = await fetch(`${baseUrl}/models?limit=100`, {
      headers: {
        Accept: "application/json",
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new ProviderError({
        message: `Model list failed: ${errorMessageFromBody(body) || res.status}`,
        status: res.status,
        isLimit: false,
      });
    }
    const json = (await res.json()) as { data?: any[] };
    return (json.data ?? []).map((model) => {
      const context = CLAUDE_CONTEXT.find(([re]) => re.test(model.id))?.[1] ?? 200_000;
      return {
        id: model.id,
        name: model.display_name ?? model.id,
        contextWindow: context,
        maxOutput: Math.min(32_000, context / 4),
        input: ["text", "image"] as const as any,
        tools: true,
        reasoning: /opus|sonnet|thinking/i.test(model.id),
        free: false,
        freeNote: "Paid API",
        createdAt: model.created_at ? Date.parse(model.created_at) : undefined,
      } satisfies DiscoveredModel;
    });
  },
};

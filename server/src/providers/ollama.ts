import {
  type Adapter,
  type ChatRequest,
  type ChatResult,
  type ChatTurn,
  type DiscoveredModel,
  type ToolCall,
  ProviderError,
  errorMessageFromBody,
} from "./base.js";

function encodeImages(images?: string[]): string[] | undefined {
  if (!images?.length) return undefined;
  return images
    .map((url) => /^data:[^;]+;base64,(.+)$/.exec(url)?.[1])
    .filter((value): value is string => Boolean(value));
}

function toOllamaMessages(messages: ChatTurn[]): unknown[] {
  return messages.map((turn) => {
    if (turn.role === "tool") {
      return { role: "tool", content: turn.content, tool_name: turn.name };
    }
    return {
      role: turn.role,
      content: turn.content,
      images: encodeImages(turn.images),
      ...(turn.toolCalls?.length
        ? {
            tool_calls: turn.toolCalls.map((call) => {
              let args: unknown = {};
              try {
                args = JSON.parse(call.arguments || "{}");
              } catch {
                args = {};
              }
              return { function: { name: call.name, arguments: args } };
            }),
          }
        : {}),
    };
  });
}

export const ollama: Adapter = {
  kind: "ollama",
  async chat(req: ChatRequest): Promise<ChatResult> {
    const body: Record<string, unknown> = {
      model: req.modelId,
      messages: toOllamaMessages(req.messages),
      stream: true,
      options: {
        temperature: req.temperature ?? 0.7,
        num_predict: Math.max(256, Math.min(req.maxTokens, 16_000)),
        // Match the 32k window the registry advertises, so context accounting
        // and the model's actual allocation agree.
        num_ctx: 32_768,
      },
    };
    if (req.tools?.length) {
      body.tools = req.tools.map((tool) => ({
        type: "function",
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
    }

    let res: Response;
    try {
      res = await fetch(`${req.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
      throw new ProviderError({
        message: `Ollama is not reachable at ${req.baseUrl}. Is it running?`,
        status: 502,
        isLimit: false,
      });
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ProviderError({
        message: errorMessageFromBody(text) || `HTTP ${res.status}`,
        status: res.status,
        isLimit: false,
      });
    }

    req.onHeaders(res.headers);
    if (!res.body) throw new ProviderError({ message: "Empty response stream", status: 502, isLimit: false });

    let text = "";
    let reasoning = "";
    const toolCalls: ToolCall[] = [];
    let usage: { promptTokens?: number; completionTokens?: number } = {};
    const decoder = new TextDecoder();
    let buffer = "";
    const reader = res.body.getReader();

    const consume = (line: string): void => {
      if (!line.trim()) return;
      let json: Record<string, any>;
      try {
        json = JSON.parse(line);
      } catch {
        return;
      }
      if (json.error) throw new ProviderError({ message: json.error, status: 500, isLimit: false });
      const message = json.message;
      if (message?.content) {
        text += message.content;
        req.onDelta(message.content);
      }
      if (message?.thinking) {
        reasoning += message.thinking;
        req.onReasoning(message.thinking);
      }
      for (const call of message?.tool_calls ?? []) {
        const normalized: ToolCall = {
          id: `call_${Date.now()}_${toolCalls.length}`,
          name: call.function?.name ?? "tool",
          arguments: JSON.stringify(call.function?.arguments ?? {}),
        };
        toolCalls.push(normalized);
        req.onToolCall(normalized);
      }
      if (json.done) {
        usage = {
          promptTokens: json.prompt_eval_count,
          completionTokens: json.eval_count,
        };
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        consume(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
      }
    }
    consume(buffer);

    if (usage.promptTokens || usage.completionTokens) req.onUsage(usage);
    return { text, reasoning, usage, toolCalls };
  },

  async listModels(_apiKey: string, baseUrl: string): Promise<DiscoveredModel[]> {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (!res?.ok) return [];
    const json = (await res.json()) as { models?: Array<{ name: string; details?: Record<string, unknown> }> };
    return (json.models ?? []).map((model) => ({
      id: model.name,
      name: model.name,
      contextWindow: 32_768,
      maxOutput: 8192,
      input: ["text"] as any,
      tools: true,
      reasoning: /r1|think|reason/i.test(model.name),
      free: true,
      freeNote: "Local · no limits",
      quality: 62,
      speed: 70,
    }));
  },
};

import {
  type Adapter,
  type ChatRequest,
  type ChatResult,
  type ChatTurn,
  type DiscoveredModel,
  type Usage,
  ProviderError,
  errorMessageFromBody,
  extractLimitIntel,
  windowFor,
} from "./base.js";
import { SseReader } from "./openai.js";
import type { Modality } from "../types.js";

function dataUrlToInline(url: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(url);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function convertTurns(messages: ChatTurn[]): {
  system?: string;
  contents: Array<Record<string, unknown>>;
} {
  let system: string | undefined;
  const contents: Array<Record<string, unknown>> = [];

  for (const turn of messages) {
    if (turn.role === "system") {
      system = system ? `${system}\n\n${turn.content}` : turn.content;
      continue;
    }
    if (turn.role === "tool") {
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: turn.name ?? "tool",
              response: { result: turn.content },
            },
          },
        ],
      });
      continue;
    }
    const parts: Array<Record<string, unknown>> = [];
    if (turn.content) parts.push({ text: turn.content });
    for (const image of turn.images ?? []) {
      const inline = dataUrlToInline(image);
      if (inline) parts.push({ inlineData: inline });
    }
    for (const call of turn.toolCalls ?? []) {
      let args: unknown = {};
      try {
        args = JSON.parse(call.arguments || "{}");
      } catch {
        args = {};
      }
      parts.push({ functionCall: { name: call.name, args } });
    }
    if (!parts.length) continue;
    contents.push({ role: turn.role === "assistant" ? "model" : "user", parts });
  }
  return { system, contents };
}

export const geminiNative: Adapter = {
  kind: "gemini",
  async chat(req: ChatRequest): Promise<ChatResult> {
    const { system, contents } = convertTurns(req.messages);
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: req.temperature ?? 0.7,
        maxOutputTokens: Math.max(256, Math.min(req.maxTokens, 32_000)),
      },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (req.tools?.length) {
      body.tools = [
        {
          functionDeclarations: req.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          })),
        },
      ];
    }

    const url = `${req.baseUrl}/models/${encodeURIComponent(req.modelId)}:streamGenerateContent?alt=sse`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          "x-goog-api-key": req.apiKey,
        },
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
      throw new ProviderError({
        message: `Could not reach Gemini: ${(error as Error).message}`,
        status: 502,
        isLimit: false,
      });
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const intel = extractLimitIntel(res.headers, text);
      throw new ProviderError({
        message: errorMessageFromBody(text) || `HTTP ${res.status}`,
        status: res.status,
        body: text.slice(0, 4000),
        retryAfterMs: intel.retryAfterMs,
        resetAt: intel.resetAt,
        window: intel.window ?? (intel.retryAfterMs ? windowFor(intel.retryAfterMs) : undefined),
        isLimit: [429, 403, 400].includes(res.status) && /quota|limit|billing/i.test(text + String(res.status)),
      });
    }

    req.onHeaders(res.headers);
    if (!res.body) throw new ProviderError({ message: "Empty response stream", status: 502, isLimit: false });

    let text = "";
    let reasoning = "";
    let usage: Usage = {};
    let finishReason: string | undefined;
    const toolCalls: Array<{ id: string; name: string; arguments: string }> = [];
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
        const message = json.error.message ?? "Gemini error mid-stream";
        const intel = extractLimitIntel(new Headers(), JSON.stringify(json));
        const isLimit = /rate.?limit|too many|quota|credit|billing|exceed|exhaust/i.test(message) || Boolean(intel.retryAfterMs);
        throw new ProviderError({
          message,
          status: isLimit ? 429 : 500,
          isLimit,
          retryAfterMs: intel.retryAfterMs,
          resetAt: intel.resetAt,
          window: intel.window,
        });
      }
      const candidate = json.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        if (typeof part.text === "string" && part.text) {
          if (part.thought) {
            reasoning += part.text;
            req.onReasoning(part.text);
          } else {
            text += part.text;
            req.onDelta(part.text);
          }
        }
        if (part.functionCall) {
          const call = {
            id: `call_${Date.now()}_${toolCalls.length}`,
            name: part.functionCall.name,
            arguments: JSON.stringify(part.functionCall.args ?? {}),
          };
          toolCalls.push(call);
          req.onToolCall(call);
        }
      }
      if (candidate?.finishReason) finishReason = candidate.finishReason;
      if (json.usageMetadata) {
        usage = {
          promptTokens: json.usageMetadata.promptTokenCount,
          completionTokens: json.usageMetadata.candidatesTokenCount,
        };
      }
    }

    if (usage.promptTokens || usage.completionTokens) req.onUsage(usage);
    return { text, reasoning, usage, toolCalls, finishReason };
  },

  async listModels(apiKey: string, baseUrl: string): Promise<DiscoveredModel[]> {
    const res = await fetch(`${baseUrl}/models?pageSize=200`, {
      headers: { Accept: "application/json", "x-goog-api-key": apiKey },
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
    const json = (await res.json()) as { models?: any[] };
    const skip = /embedding|aqa|imagen|veo|image-generation|tts|live|learnlm/i;
    return (json.models ?? [])
      .filter(
        (model) =>
          (model.supportedGenerationMethods ?? []).includes("generateContent") &&
          !skip.test(model.name),
      )
      .map((model) => {
        const id = String(model.name).replace(/^models\//, "");
        const input: Modality[] = ["text"];
        if (/vision|gemini|gemma/i.test(id)) input.push("image");
        return {
          id,
          name: model.displayName ?? id,
          contextWindow: model.inputTokenLimit ?? 32_768,
          maxOutput: model.outputTokenLimit ?? undefined,
          input,
          tools: true,
          reasoning: /thinking|2\.5|3\./i.test(id),
          free: true,
          freeNote: "Free tier (rate limited)",
        } satisfies DiscoveredModel;
      });
  },
};

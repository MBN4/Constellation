import type { LimitWindow, Modality, ProviderDef, ProviderId, ProviderKind } from "../types.js";

export const PROVIDERS: Record<ProviderId, ProviderDef> = {
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    kind: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    keyEnv: "OPENROUTER_API_KEY",
    keysUrl: "https://openrouter.ai/keys",
    freeTier: true,
    blurb: "One key, a rotating catalogue of free models from every lab.",
    accent: "#a78bfa",
  },
  gemini: {
    id: "gemini",
    name: "Google AI Studio",
    kind: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyEnv: "GEMINI_API_KEY",
    keysUrl: "https://aistudio.google.com/apikey",
    freeTier: true,
    blurb: "Gemini & Gemma on a generous free tier.",
    accent: "#60a5fa",
  },
  groq: {
    id: "groq",
    name: "Groq",
    kind: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    keysUrl: "https://console.groq.com/keys",
    freeTier: true,
    blurb: "Open-weight models at absurd speed. Free tier.",
    accent: "#fb923c",
  },
  cerebras: {
    id: "cerebras",
    name: "Cerebras",
    kind: "openai",
    baseUrl: "https://api.cerebras.ai/v1",
    keyEnv: "CEREBRAS_API_KEY",
    keysUrl: "https://cloud.cerebras.ai/",
    freeTier: true,
    blurb: "Wafer-scale inference with a free developer tier.",
    accent: "#f472b6",
  },
  mistral: {
    id: "mistral",
    name: "Mistral",
    kind: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    keyEnv: "MISTRAL_API_KEY",
    keysUrl: "https://console.mistral.ai/api-keys",
    freeTier: true,
    blurb: "Free experiment tier for Mistral and Magistral.",
    accent: "#fbbf24",
  },
  github: {
    id: "github",
    name: "GitHub Models",
    kind: "openai",
    baseUrl: "https://models.github.ai/inference",
    keyEnv: "GITHUB_TOKEN",
    keysUrl: "https://github.com/settings/tokens",
    freeTier: true,
    blurb: "Free playground access to GPT, Llama, Phi and friends.",
    accent: "#94a3b8",
  },
  sambanova: {
    id: "sambanova",
    name: "SambaNova",
    kind: "openai",
    baseUrl: "https://api.sambanova.ai/v1",
    keyEnv: "SAMBANOVA_API_KEY",
    keysUrl: "https://cloud.sambanova.ai/apis",
    freeTier: true,
    blurb: "Free tier with GLM-5.3, MiniMax and Gemma on wafer-scale silicon.",
    accent: "#f97316",
  },
  nvidia: {
    id: "nvidia",
    name: "NVIDIA NIM",
    kind: "openai",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    keyEnv: "NVIDIA_API_KEY",
    keysUrl: "https://build.nvidia.com/",
    freeTier: true,
    blurb: "Free trial credits for DeepSeek, Kimi, Qwen, GLM and Nemotron.",
    accent: "#76b900",
  },
  ollama: {
    id: "ollama",
    name: "Ollama",
    kind: "ollama",
    baseUrl: process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    keyEnv: "OLLAMA_API_KEY",
    keysUrl: "https://ollama.com/download",
    freeTier: true,
    blurb: "Local models. No keys, no limits, no cloud.",
    accent: "#34d399",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    kind: "openai",
    baseUrl: "https://api.openai.com/v1",
    keyEnv: "OPENAI_API_KEY",
    keysUrl: "https://platform.openai.com/api-keys",
    freeTier: false,
    blurb: "Paid API only — no free tier.",
    accent: "#22d3ee",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    kind: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    keyEnv: "ANTHROPIC_API_KEY",
    keysUrl: "https://console.anthropic.com/settings/keys",
    freeTier: false,
    blurb: "Paid API only — Claude needs credits.",
    accent: "#fb7185",
  },
  xai: {
    id: "xai",
    name: "xAI",
    kind: "openai",
    baseUrl: "https://api.x.ai/v1",
    keyEnv: "XAI_API_KEY",
    keysUrl: "https://console.x.ai/",
    freeTier: false,
    blurb: "Grok via paid credits or promotional grants.",
    accent: "#e879f9",
  },
};

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface ChatTurn {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  images?: string[];
  toolCalls?: ToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface Usage {
  promptTokens?: number;
  completionTokens?: number;
}

export interface ChatRequest {
  provider: ProviderId;
  modelId: string;
  apiKey: string;
  baseUrl: string;
  messages: ChatTurn[];
  signal: AbortSignal;
  maxTokens: number;
  temperature?: number;
  tools?: ToolSpec[];
  modalities?: Modality[];
  onDelta(text: string): void;
  onReasoning(text: string): void;
  onToolCall(call: ToolCall): void;
  onUsage(usage: Usage): void;
  onHeaders(headers: Headers): void;
}

export interface ChatResult {
  text: string;
  reasoning: string;
  usage: Usage;
  toolCalls: ToolCall[];
  finishReason?: string;
}

export interface DiscoveredModel {
  id: string;
  name: string;
  contextWindow: number;
  maxOutput?: number;
  input?: Modality[];
  tools?: boolean;
  reasoning?: boolean;
  free: boolean;
  freeNote?: string;
  createdAt?: number;
  quality?: number;
}

export interface Adapter {
  kind: ProviderKind;
  chat(req: ChatRequest): Promise<ChatResult>;
  listModels(apiKey: string, baseUrl: string): Promise<DiscoveredModel[]>;
}

export class ProviderError extends Error {
  status: number;
  retryAfterMs?: number;
  resetAt?: number;
  window?: LimitWindow;
  code?: string;
  body?: string;
  isLimit: boolean;
  constructor(opts: {
    message: string;
    status?: number;
    retryAfterMs?: number;
    resetAt?: number;
    window?: LimitWindow;
    code?: string;
    body?: string;
    isLimit?: boolean;
  }) {
    super(opts.message);
    this.name = "ProviderError";
    this.status = opts.status ?? 500;
    this.retryAfterMs = opts.retryAfterMs;
    this.resetAt = opts.resetAt;
    this.window = opts.window;
    this.code = opts.code;
    this.body = opts.body;
    this.isLimit = opts.isLimit ?? [429, 402, 403].includes(this.status);
  }
}

export const DURATION_RE = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/;

/** Parse durations like `1s`, `6m0s`, `2h`, `150ms` into milliseconds. */
export function parseDuration(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed) * 1000; // bare seconds
  const parts = trimmed.match(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g);
  if (!parts) return undefined;
  let total = 0;
  for (const part of parts) {
    const match = DURATION_RE.exec(part);
    if (!match) continue;
    const n = Number(match[1]);
    const unit = match[2];
    total += n * (unit === "ms" ? 1 : unit === "s" ? 1000 : unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000);
  }
  return total || undefined;
}

export function windowFor(ms: number): LimitWindow {
  if (ms <= 90_000) return "minute";
  if (ms <= 90 * 60_000) return "hour";
  if (ms <= 2 * 86_400_000) return "day";
  return "unknown";
}

/** Pull retry/reset intel out of HTTP headers and an error body. */
export function extractLimitIntel(headers: Headers, body: string): {
  retryAfterMs?: number;
  resetAt?: number;
  window?: LimitWindow;
} {
  const retryAfter = headers.get("retry-after");
  let retryAfterMs: number | undefined;
  if (retryAfter) {
    const numeric = Number(retryAfter);
    if (Number.isFinite(numeric)) retryAfterMs = numeric * 1000;
    else {
      const date = Date.parse(retryAfter);
      if (Number.isFinite(date)) retryAfterMs = Math.max(0, date - Date.now());
    }
  }
  const resetHeader =
    headers.get("x-ratelimit-reset-requests") ||
    headers.get("x-ratelimit-reset-tokens") ||
    headers.get("anthropic-ratelimit-requests-reset") ||
    headers.get("x-ratelimit-reset");
  if (resetHeader) {
    const parsed = parseDuration(resetHeader);
    if (parsed) retryAfterMs = Math.max(retryAfterMs ?? 0, parsed);
    else {
      const date = Date.parse(resetHeader);
      if (Number.isFinite(date)) retryAfterMs = Math.max(retryAfterMs ?? 0, date - Date.now());
    }
  }

  let resetAt: number | undefined;
  if (body) {
    try {
      const json = JSON.parse(body) as Record<string, unknown>;
      const err = (json.error ?? {}) as Record<string, unknown>;
      const details = (err.details ?? err.metadata ?? []) as unknown;
      const walk = (node: unknown): void => {
        if (!node || typeof node !== "object") return;
        const rec = node as Record<string, unknown>;
        if (typeof rec.retryDelay === "string") {
          const ms = parseDuration(rec.retryDelay);
          if (ms) retryAfterMs = Math.max(retryAfterMs ?? 0, ms);
        }
        if (typeof rec.retry_after_seconds === "number") {
          retryAfterMs = Math.max(retryAfterMs ?? 0, rec.retry_after_seconds * 1000);
        }
        if (typeof rec.reset_at === "number") resetAt = rec.reset_at * (rec.reset_at < 1e12 ? 1000 : 1);
        if (typeof rec.resetAt === "number") resetAt = rec.resetAt;
        if (Array.isArray(node)) node.forEach(walk);
        else Object.values(rec).forEach(walk);
      };
      walk(details);
      if (!body.includes("retry")) {
        const retry = (err as Record<string, unknown>).metadata as Record<string, unknown> | undefined;
        if (retry && typeof retry.retry_after_seconds === "number") {
          retryAfterMs = Math.max(retryAfterMs ?? 0, retry.retry_after_seconds * 1000);
        }
      }
    } catch {
      /* not JSON */
    }
  }

  return {
    retryAfterMs,
    resetAt,
    window: retryAfterMs ? windowFor(retryAfterMs) : undefined,
  };
}

export function errorMessageFromBody(body: string): string {
  try {
    const json = JSON.parse(body) as Record<string, unknown>;
    const err = json.error as Record<string, unknown> | string | undefined;
    if (typeof err === "string") return err;
    if (err && typeof err.message === "string") return err.message;
    if (typeof json.message === "string") return json.message;
    if (typeof json.detail === "string") return json.detail;
  } catch {
    /* plain text */
  }
  const trimmed = body.trim();
  return trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed || "Provider returned an error";
}

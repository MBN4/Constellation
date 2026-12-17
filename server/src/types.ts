/** Shared domain types. Nothing here knows about React — the API is the boundary. */

export type ProviderId =
  | "openrouter"
  | "gemini"
  | "groq"
  | "cerebras"
  | "mistral"
  | "github"
  | "sambanova"
  | "nvidia"
  | "ollama"
  | "openai"
  | "anthropic"
  | "xai";

export type ProviderKind = "openai" | "gemini" | "anthropic" | "ollama";

export type Modality = "text" | "image" | "audio" | "file" | "video";

export type ModelFamily =
  | "gemini"
  | "gemma"
  | "gpt"
  | "claude"
  | "grok"
  | "qwen"
  | "deepseek"
  | "kimi"
  | "llama"
  | "glm"
  | "mistral"
  | "nemotron"
  | "hermes"
  | "other";

export interface ModelDef {
  /** Stable key: `${provider}:${modelId}`. */
  key: string;
  provider: ProviderId;
  /** The provider's own model id, e.g. `qwen/qwen3-235b-a22b:free`. */
  id: string;
  name: string;
  family: ModelFamily;
  contextWindow: number;
  maxOutput: number;
  input: Modality[];
  tools: boolean;
  reasoning: boolean;
  /** True when usable without paying per token. */
  free: boolean;
  /** e.g. "Free tier · 10 RPM", "Requires paid credits". */
  freeNote?: string;
  /** 0–100 editorial quality heuristic, blended with live popularity where known. */
  quality: number;
  /** 0–100, higher = faster typical first token. */
  speed: number;
  source: "curated" | "discovered";
  createdAt?: number;
}

export interface ProviderDef {
  id: ProviderId;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  keyEnv: string;
  keysUrl: string;
  /** Does this provider have a usable free tier at all? */
  freeTier: boolean;
  blurb: string;
  /** Brand accent for the UI. */
  accent: string;
}

export type Role = "system" | "user" | "assistant" | "tool";

export interface Attachment {
  type: "image";
  /** data URL */
  url: string;
  name?: string;
}

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  /** Which model produced an assistant message. */
  modelKey?: string;
  /** Model that started, if a handoff occurred. */
  startedBy?: string;
  interrupted?: boolean;
  toolName?: string;
  attachments?: Attachment[];
  reasoning?: string;
  error?: string;
  usedTools?: string[];
  /** Pinned turns survive compaction and are always sent to the model. */
  pinned?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  /** Model used for the next turn. */
  modelKey: string;
  /** When true, limits trigger automatic handoff to the best alternative. */
  autoRoute: boolean;
  /** Compacted summary of everything before `compactedUpTo`. */
  brief?: string;
  compactedUpTo?: number;
  pinned?: boolean;
  /** Branch lineage: the thread this one was forked from. */
  parentId?: string;
  forkPoint?: number;
  forkedAt?: number;
}

export type LimitWindow = "minute" | "hour" | "day" | "unknown";

export interface LimitEntry {
  key: string;
  provider: ProviderId;
  model: string;
  window: LimitWindow;
  resetAt: number;
  reason: "rate_limit" | "quota" | "context" | "provider_error";
  message: string;
  hits: number;
  updatedAt: number;
  source: "header" | "body" | "inferred" | "manual";
  /** Soft limits warn and recommend but do not block a send. */
  soft?: boolean;
  /** Applies to every model from this provider (e.g. OpenRouter's daily free quota). */
  accountWide?: boolean;
}

export interface UsageCounter {
  key: string;
  day: string; // UTC date key
  requestsToday: number;
  tokensToday: number;
  minuteWindow: number;
  requestsThisMinute: number;
  lastRequestAt: number;
}

export interface Budget {
  requestsPerMinute?: number;
  requestsPerDay?: number;
}

export interface PublicKeyState {
  provider: ProviderId;
  configured: boolean;
  source: "env" | "store" | "local" | null;
  hint?: string;
}

export interface AppSettings {
  defaultModelKey: string | null;
  autoRoute: boolean;
  sendOnEnter: boolean;
  reduceMotion: boolean;
  showReasoning: boolean;
  toolsEnabled: boolean;
  compactAt: number; // fraction of context window, 0.5–0.95
}

export interface LedgerEvent {
  id: string;
  at: number;
  type: "request" | "success" | "failure" | "limit" | "clear";
  provider: ProviderId;
  modelKey?: string;
  modelName?: string;
  latencyMs?: number;
  tokens?: number;
  message?: string;
}

export interface Ledger {
  limits: Record<string, LimitEntry>;
  usage: Record<string, UsageCounter>;
  /** providerId → epoch ms of last successful call */
  health: Record<string, { ok: boolean; at: number; latencyMs?: number; error?: string }>;
  /** Bounded ring of recent provider activity, oldest first. */
  events: LedgerEvent[];
}

export interface StreamEvent {
  type:
    | "meta"
    | "delta"
    | "reasoning"
    | "notice"
    | "limit"
    | "handoff"
    | "usage"
    | "done"
    | "error"
    | "tool"
    | "open"
    | "end"
    | "column"
    | "column-done"
    | "column-limited"
    | "column-error"
    | "step"
    | "tool-call"
    | "tool-result";
  [k: string]: unknown;
}

export interface ChatRequestBody {
  conversationId: string;
  content: string;
  attachments?: Attachment[];
  modelKey?: string;
  /** Regenerate the last assistant turn instead of appending a user message. */
  regenerate?: boolean;
  /** Continue a partial assistant message after a rate-limit interruption. */
  continue?: boolean;
  /** Force context compaction before answering. */
  compact?: boolean;
}

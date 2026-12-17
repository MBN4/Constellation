export type ProviderId =
  | "openrouter" | "gemini" | "groq" | "cerebras" | "mistral" | "github"
  | "sambanova" | "nvidia"
  | "ollama" | "openai" | "anthropic" | "xai";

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
  soft?: boolean;
  accountWide?: boolean;
}

export interface Budget {
  rpm?: number;
  rpd?: number;
  usedThisMinute?: number;
  usedToday?: number;
  tokensToday?: number;
  scope?: "account" | "model";
  softDaily?: boolean;
}

export interface ModelInfo {
  key: string;
  provider: ProviderId;
  id: string;
  name: string;
  family: string;
  contextWindow: number;
  maxOutput: number;
  input: string[];
  tools: boolean;
  reasoning: boolean;
  free: boolean;
  freeNote?: string;
  quality: number;
  speed: number;
  source: "curated" | "discovered";
  limit: LimitEntry | null;
  budget: Budget | null;
  status: "ready" | "limited" | "throttled" | "unconfigured";
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  kind: string;
  baseUrl: string;
  freeTier: boolean;
  blurb: string;
  accent: string;
  configured: boolean;
  usable: boolean;
  keySource: "env" | "store" | "local" | null;
  keyHint?: string;
  modelsCachedAt: number | null;
  health: { ok: boolean; at: number; latencyMs?: number; error?: string } | null;
  keysUrl: string;
}

export interface ChatMessage {
  id: string;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  createdAt: number;
  modelKey?: string;
  startedBy?: string;
  interrupted?: boolean;
  attachments?: { type: "image"; url: string; name?: string }[];
  reasoning?: string;
  error?: string;
  usedTools?: string[];
  /** Pinned turns survive compaction. */
  pinned?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  modelKey: string;
  autoRoute: boolean;
  brief?: string;
  compactedUpTo?: number;
  parentId?: string;
  forkPoint?: number;
  forkedAt?: number;
}

export interface TeamSnapshot {
  id: string;
  label: string;
  createdAt: number;
  files: number;
  bytes: number;
}

export interface TeamAuditEntry {
  id: string;
  at: number;
  agent?: string;
  role?: string;
  task?: string;
  summary?: string;
  error?: string;
  model?: string;
  allowWrites?: boolean;
  allowCommands?: boolean;
  demo?: boolean;
  steps?: Array<{ name?: string; ok?: boolean; output?: string; args?: string; text?: string; kind?: string }>;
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

export interface LedgerProvider {
  id: ProviderId;
  name: string;
  configured: boolean;
  usable: boolean;
  modelCount: number;
  freeModels: number;
  health: { ok: boolean; at: number; latencyMs?: number; error?: string } | null;
}

export interface LedgerResponse {
  now: number;
  providers: LedgerProvider[];
  totals: { requestsToday: number; tokensToday: number; activeScopes: number; events: number };
  events: LedgerEvent[];
  limits: LimitEntry[];
  usage: Array<{
    key: string;
    day: string;
    requestsToday: number;
    tokensToday: number;
    requestsThisMinute: number;
    lastRequestAt: number;
  }>;
}

export interface OllamaModel {
  name: string;
  size: number;
  family: string;
  parameters: string;
  quantization: string;
  contextLength: number | null;
  modifiedAt: string | null;
}

export interface OllamaPullEvent {
  type: "progress" | "done" | "error";
  status?: string;
  completed?: number;
  total?: number;
  digest?: string;
  message?: string;
}

export interface SearchHit {
  messageId: string;
  role: ChatMessage["role"];
  excerpt: string;
  at: number;
  modelKey?: string;
}

export interface SearchConversation {
  id: string;
  title: string;
  modelKey: string;
  updatedAt: number;
  titleMatch: boolean;
  hits: SearchHit[];
}

export interface SearchResponse {
  query: string;
  total: number;
  conversations: SearchConversation[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  modelKey: string;
  messageCount: number;
  preview: string;
  brief?: boolean;
  parentId?: string | null;
}

/** Client-only appearance choice. */
export type Theme = "dark" | "light" | "contrast";
export type TypeScale = "compact" | "regular" | "comfortable";

export interface Snippet {
  id: string;
  title: string;
  body: string;
  createdAt: number;
}

export interface LimitHistoryEntry {
  at: number;
  key: string;
  resetAt: number;
  window: string;
}

export interface Settings {
  defaultModelKey: string | null;
  autoRoute: boolean;
  sendOnEnter: boolean;
  reduceMotion: boolean;
  showReasoning: boolean;
  toolsEnabled: boolean;
  compactAt: number;
}

/** The workspaces. All of them read the same thread context where relevant. */
export type Surface = "chat" | "playground" | "builder" | "forge" | "team";

export interface PlaygroundModel {
  key: string;
  name: string;
  provider: ProviderId;
  providerName: string;
  family: string;
  free: boolean;
  contextWindow: number;
  quality: number;
  speed: number;
}

export interface PlaygroundAlternative {
  key: string;
  name: string;
  provider: ProviderId;
  providerName: string;
}

export type CouncilEvent =
  | {
      type: "open";
      modelKey: string | null;
      modelName: string;
      demo: boolean;
      answers: number;
    }
  | { type: "delta"; text: string }
  | {
      type: "done";
      tokens?: number;
      latencyMs?: number;
      demo?: boolean;
      modelKey?: string;
      modelName?: string;
    }
  | { type: "limited"; message: string; resetAt: number; window?: LimitWindow }
  | { type: "error"; message: string };

export type PlaygroundEvent =
  | {
      type: "open";
      prompt: string;
      columns: PlaygroundModel[];
      context: { conversationId: string | null; messages: number; tokens: number };
    }
  | { type: "delta"; column: number; text: string }
  | { type: "column-done"; column: number; latencyMs: number; tokens?: number; demo?: boolean; interrupted?: boolean }
  | {
      type: "column-limited";
      column: number;
      resetAt: number;
      window?: LimitWindow;
      message: string;
      partial?: string;
      alternative?: PlaygroundAlternative | null;
    }
  | { type: "column-error"; column: number; message: string; partial?: string }
  | { type: "end" }
  | { type: "error"; message: string };

export type BuildEvent =
  | { type: "meta"; modelKey: string; modelName: string; providerName: string; free: boolean }
  | { type: "delta"; text: string }
  | {
      type: "done";
      html: string;
      code?: string;
      modelName?: string;
      modelKey?: string;
      tokens?: number;
      latencyMs?: number;
      demo?: boolean;
      interrupted?: boolean;
      incomplete?: boolean;
    }
  | { type: "limit"; modelKey: string; modelName: string; resetAt: number; message: string }
  | { type: "error"; message: string };

/* ── Forge ─────────────────────────────────────────────────────────────── */

export interface ForgeAnalysis {
  kind: "url" | "description";
  url?: string;
  title: string;
  description: string;
  headings: string[];
  excerpt: string;
  palette: string[];
  signals: string[];
}

export interface ForgeVersion {
  id: string;
  reference: string;
  title: string;
  brief: string;
  html: string;
  code: string;
  modelName: string;
  createdAt: number;
  incomplete: boolean;
}

/* ── Team ──────────────────────────────────────────────────────────────── */

export type AgentRole = "researcher" | "builder" | "reviewer" | "ops" | "custom";

export interface TeamAgent {
  id: string;
  name: string;
  role: AgentRole;
  instructions: string;
  modelKey?: string | null;
  color: "cobalt" | "mint" | "amber" | "rose" | "sky";
}

export interface TeamStep {
  id: string;
  index: number;
  kind: "thought" | "tool";
  text?: string;
  name?: string;
  args?: string;
  output?: string;
  ok?: boolean;
}

export interface TeamRun {
  id: string;
  agentId: string;
  agentName: string;
  task: string;
  at: number;
  status: "running" | "done" | "error" | "stopped";
  steps: TeamStep[];
  summary?: string;
  error?: string;
  modelName?: string;
}

export type TeamEvent =
  | { type: "meta"; modelKey?: string; modelName: string; providerName?: string; free?: boolean; demo?: boolean }
  | { type: "step"; index: number; text: string }
  | { type: "tool-call"; id: string; name: string; arguments: string }
  | { type: "tool-result"; id: string; name: string; ok: boolean; output: string }
  | {
      type: "done";
      summary: string;
      steps: Array<Record<string, unknown>>;
      modelName?: string;
      tokens?: number;
      latencyMs?: number;
      demo?: boolean;
    }
  | { type: "limit"; modelKey: string; modelName: string; resetAt: number; message: string }
  | { type: "error"; message: string };

export interface ContextUsage {
  tokens: number;
  limit: number;
  pct: number;
  messages: number;
  compacted: boolean;
  headroom: number;
}

export interface Recommendation {
  model: ModelInfo;
  score: number;
  reasons: string[];
  available: boolean;
  availableAt?: number;
  contextFit: { needed: number; window: number; fits: boolean };
}

export interface LimitEvent {
  type: "limit";
  key: string;
  modelKey: string;
  modelName: string;
  provider: ProviderId;
  providerName: string;
  window: LimitWindow;
  resetAt: number;
  resetInMs: number;
  message: string;
  soft: boolean;
  accountWide: boolean;
  reason: string;
  recommendations: RecPayload[];
}

export interface RecPayload {
  key: string;
  name: string;
  provider: ProviderId;
  providerName: string;
  family: string;
  quality: number;
  speed: number;
  contextWindow: number;
  free: boolean;
  reasons: string[];
  score: number;
  availableAt?: number;
}

export interface HandoffEvent {
  type: "handoff";
  from: { key: string; name: string; provider: ProviderId };
  to: { key: string; name: string; provider: ProviderId };
  reason: string;
  resetAt?: number;
}

export interface ToolEvent {
  type: "tool";
  status: "running" | "done";
  name: string;
  callId: string;
  args?: string;
  result?: string;
}

export type ServerEvent =
  | { type: "meta"; conversationId: string; messageId?: string; modelKey: string; modelName: string; provider: ProviderId; providerName: string; free: boolean; demo?: boolean; title?: string }
  | { type: "delta"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "notice"; level: "info" | "warn" | "success"; title: string; detail?: string }
  | LimitEvent
  | HandoffEvent
  | ToolEvent
  | { type: "usage"; context: ContextUsage; promptTokens?: number }
  | { type: "done"; conversation?: Conversation; messageId?: string; modelKey?: string; interrupted?: boolean; retryAt?: number; demo?: boolean; error?: string; context?: ContextUsage }
  | { type: "error"; message: string; retryAt?: number; recommendations?: RecPayload[] };

export interface GithubCommit {
  hash: string;
  date: string;
  author: string;
  subject: string;
}

export interface GithubStatus {
  available: boolean;
  repo: boolean;
  branch: string | null;
  remote: string | null;
  dirty: Array<{ code: string; path: string }>;
  commits: GithubCommit[];
  workspace: string;
  initialized?: boolean;
  committed?: boolean;
  pushed?: boolean;
  hash?: string | null;
}

import type {
  Conversation,
  ConversationSummary,
  ContextUsage,
  LimitEntry,
  ModelInfo,
  ProviderInfo,
  Recommendation,
  ServerEvent,
  Settings,
  ForgeAnalysis,
  SearchResponse,
  OllamaModel,
  OllamaPullEvent,
  LedgerResponse,
  TeamSnapshot,
  TeamAuditEntry,
  GithubStatus,
} from "./types";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: string; code?: string };
      if (body.error) message = body.error;
      if (body.code) code = body.code;
    } catch {
      /* ignore */
    }
    throw new ApiError(message, res.status, code);
  }
  return (await res.json()) as T;
}

export interface SecurityStatus {
  enabled: boolean;
  unlocked: boolean;
  rateLimitPerMinute: number;
  sessionHours: number;
}

export interface Bootstrap {
  now: number;
  settings: Settings;
  providers: ProviderInfo[];
  models: ModelInfo[];
  limits: LimitEntry[];
  conversations: ConversationSummary[];
  usage: Array<{ key: string; tokensToday: number }>;
}

export const api = {
  securityStatus: () => request<SecurityStatus>("/security/status"),
  securitySetup: (passcode: string, current?: string) =>
    request<{ enabled: boolean; unlocked: boolean; rateLimitPerMinute: number }>("/security/setup", {
      method: "POST",
      body: JSON.stringify({ passcode, current }),
    }),
  securityUnlock: (passcode: string) =>
    request<{ unlocked: boolean; enabled: boolean }>("/security/unlock", {
      method: "POST",
      body: JSON.stringify({ passcode }),
    }),
  securityLock: () => request<{ locked: boolean }>("/security/lock", { method: "POST" }),
  securityDisable: (passcode?: string) =>
    request<{ enabled: boolean; unlocked: boolean }>("/security/disable", {
      method: "POST",
      body: JSON.stringify({ passcode }),
    }),
  securityConfig: (rateLimitPerMinute: number) =>
    request<{ enabled: boolean; rateLimitPerMinute: number }>("/security/config", {
      method: "PATCH",
      body: JSON.stringify({ rateLimitPerMinute }),
    }),
  bootstrap: () => request<Bootstrap>("/bootstrap"),
  models: () => request<{ models: ModelInfo[]; limits: LimitEntry[]; now: number }>("/models"),
  refreshModels: (provider?: string) =>
    request<{ ok?: boolean; count?: number; error?: string }>("/models/refresh", {
      method: "POST",
      body: JSON.stringify(provider ? { provider } : {}),
    }),
  limits: () => request<{ limits: LimitEntry[]; now: number }>("/limits"),
  clearLimit: (key: string) =>
    request<{ cleared: boolean }>(`/limits/${encodeURIComponent(key)}`, { method: "DELETE" }),
  ollamaModels: () =>
    request<{ baseUrl: string; reachable: boolean; models: OllamaModel[] }>("/ollama/models"),
  pullOllama: (
    name: string,
    handlers: { onEvent: (event: OllamaPullEvent) => void; onError?: (error: Error) => void },
  ) => streamSse<OllamaPullEvent>("/ollama/pull", { name }, handlers),
  deleteOllama: (name: string) =>
    request<{ deleted: boolean }>("/ollama/delete", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  conversation: (id: string) =>
    request<{
      conversation: Conversation;
      context: ContextUsage | null;
      limit: LimitEntry | null;
      recommendation: Recommendation[];
      now: number;
    }>(`/conversations/${id}`),
  conversations: () => request<{ conversations: ConversationSummary[] }>("/conversations"),
  health: () => request<{ ok: boolean; uptime: number; now: number }>("/health"),
  teamSnapshots: () => request<{ snapshots: TeamSnapshot[]; workspace: string }>("/team/snapshots"),
  createTeamSnapshot: (label: string) =>
    request<{ snapshot: TeamSnapshot }>("/team/snapshots", {
      method: "POST",
      body: JSON.stringify({ label }),
    }),
  restoreTeamSnapshot: (id: string) =>
    request<{ restored: boolean; written: number; removed: number; snapshot: TeamSnapshot }>(
      `/team/snapshots/${encodeURIComponent(id)}/restore`,
      { method: "POST" },
    ),
  deleteTeamSnapshot: (id: string) =>
    request<{ deleted: boolean }>(`/team/snapshots/${encodeURIComponent(id)}`, { method: "DELETE" }),
  teamAudit: (limit = 100) =>
    request<{ total: number; entries: TeamAuditEntry[] }>(`/team/audit?limit=${limit}`),
  githubStatus: () => request<GithubStatus>("/team/github"),
  githubInit: () => request<GithubStatus>("/team/github/init", { method: "POST" }),
  githubRemote: (url: string) =>
    request<GithubStatus>("/team/github/remote", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  githubBranch: (name: string) =>
    request<GithubStatus>("/team/github/branch", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  githubCommit: (message: string, push: boolean) =>
    request<GithubStatus>("/team/github/commit", {
      method: "POST",
      body: JSON.stringify({ message, push }),
    }),
  exportData: () =>
    request<{ format: string; exportedAt: number; settings: Record<string, unknown>; conversations: Conversation[] }>(
      "/data/export",
    ),
  importData: (payload: { conversations?: unknown[]; conversation?: unknown; markdown?: string }) =>
    request<{ imported: number; skipped: number; conversations: ConversationSummary[] }>("/data/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ledger: (limit = 80) => request<LedgerResponse>(`/ledger?limit=${limit}`),
  searchThreads: (query: string) =>
    request<SearchResponse>(`/search?q=${encodeURIComponent(query)}`),
  createConversation: (modelKey?: string) =>
    request<{ conversation: Conversation }>("/conversations", {
      method: "POST",
      body: JSON.stringify({ modelKey }),
    }),
  patchConversation: (id: string, patch: Partial<Pick<Conversation, "title" | "modelKey" | "autoRoute">>) =>
    request<{ conversation: Conversation }>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteConversation: (id: string) =>
    request<{ deleted: boolean }>(`/conversations/${id}`, { method: "DELETE" }),
  compact: (id: string) =>
    request<{ conversation: Conversation; context: ContextUsage; note?: string }>(
      `/conversations/${id}/compact`,
      { method: "POST" },
    ),
  clearBrief: (id: string) =>
    request<{ conversation: Conversation }>(`/conversations/${id}/clear-context`, { method: "POST" }),
  appendMessage: (
    id: string,
    message: { role: "user" | "assistant" | "system"; content: string; modelKey?: string },
  ) =>
    request<{ conversation: Conversation; context: ContextUsage | null }>(`/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify(message),
    }),
  mergeConversation: (id: string, otherId: string) =>
    request<{
      conversation: Conversation;
      sourceCounts: { current: number; other: number };
      kept: number;
    }>(`/conversations/${id}/merge`, {
      method: "POST",
      body: JSON.stringify({ otherId }),
    }),
  rewindConversation: (id: string, messageId: string) =>
    request<{ conversation: Conversation; context: ContextUsage | null; removed: number }>(
      `/conversations/${id}/rewind`,
      { method: "POST", body: JSON.stringify({ messageId }) },
    ),
  forkConversation: (id: string, messageId?: string) =>
    request<{ conversation: Conversation; forkPoint: number; parentId: string }>(
      `/conversations/${id}/fork`,
      { method: "POST", body: JSON.stringify({ messageId }) },
    ),
  pinMessage: (id: string, messageId: string, pinned: boolean) =>
    request<{ conversation: Conversation; context: ContextUsage | null }>(
      `/conversations/${id}/messages/${messageId}`,
      { method: "PATCH", body: JSON.stringify({ pinned }) },
    ),
  exportBuild: (name: string, html: string, brief?: string) =>
    request<{ dir: string; file: string }>("/builds/export", {
      method: "POST",
      body: JSON.stringify({ name, html, brief }),
    }),
  createShare: (conversationId: string, ttlMs: number | null) =>
    request<{ token: string; page: string; url: string; expiresAt: number | null }>("/share", {
      method: "POST",
      body: JSON.stringify({ conversationId, ttlMs }),
    }),
  revokeShare: (token: string) =>
    request<{ revoked: boolean }>(`/share/${encodeURIComponent(token)}`, { method: "DELETE" }),
  shareConversation: (id: string) =>
    request<{ token: string; url: string }>(`/conversations/${id}/share`, { method: "POST" }),
  forgeAnalyze: (reference: string) =>
    request<{ reference: ForgeAnalysis }>("/forge/analyze", {
      method: "POST",
      body: JSON.stringify({ reference }),
    }),
  teamWorkspace: () => request<{ root: string; files: string[] }>("/team/workspace"),
  recommend: (conversationId: string, modelKey?: string, allowPaid = false) =>
    request<{ recommendations: Recommendation[]; context: ContextUsage; now: number }>(
      `/recommend?conversationId=${encodeURIComponent(conversationId)}${modelKey ? `&modelKey=${encodeURIComponent(modelKey)}` : ""}${allowPaid ? "&allowPaid=1" : ""}`,
    ),
  settings: (patch: Partial<Settings>) =>
    request<{ settings: Settings }>("/settings", { method: "PATCH", body: JSON.stringify(patch) }),
  saveKey: (provider: string, key: string) =>
    request<{ key: { provider: string; configured: boolean; source: string | null }; provider: ProviderInfo }>(
      `/keys/${provider}`,
      { method: "PUT", body: JSON.stringify({ key }) },
    ),
  removeKey: (provider: string) =>
    request<{ key: { configured: boolean }; provider: ProviderInfo }>(`/keys/${provider}`, {
      method: "DELETE",
    }),
  testKey: (provider: string, key?: string) =>
    request<{ ok: boolean; latencyMs: number; modelCount?: number; sample?: string[]; error?: string }>(
      `/keys/${provider}/test`,
      { method: "POST", body: JSON.stringify({ key }) },
    ),
};

export interface StreamHandlers {
  onEvent: (event: ServerEvent) => void;
  onError?: (error: Error) => void;
  signal?: AbortSignal;
}

/** POST + SSE. EventSource can't send a body, so we parse the stream ourselves. */
export async function streamSse<T>(
  path: string,
  body: Record<string, unknown>,
  handlers: { onEvent: (event: T) => void; onError?: (error: Error) => void; signal?: AbortSignal },
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
      signal: handlers.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") return;
    handlers.onError?.(error as Error);
    return;
  }

  if (!res.ok || !res.body) {
    let message = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      /* ignore */
    }
    handlers.onError?.(new Error(message));
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) >= 0) {
        const chunk = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            handlers.onEvent(JSON.parse(payload) as T);
          } catch {
            /* skip malformed frame */
          }
        }
      }
    }
  } catch (error) {
    if ((error as Error).name !== "AbortError") handlers.onError?.(error as Error);
  }
}

/** Chat keeps its own wrapper so call sites stay typed against ServerEvent. */
export async function streamChat(body: Record<string, unknown>, handlers: StreamHandlers): Promise<void> {
  await streamSse<ServerEvent>("/chat", body, handlers);
}

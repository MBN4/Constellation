import { create } from "zustand";
import { api, ApiError, streamChat, streamSse } from "./api";
import type { PreviewTheme } from "./preview";
import type {
  BuildEvent,
  Conversation,
  ConversationSummary,
  ContextUsage,
  HandoffEvent,
  LimitEntry,
  LimitEvent,
  ModelInfo,
  PlaygroundAlternative,
  PlaygroundEvent,
  PlaygroundModel,
  ProviderInfo,
  Recommendation,
  ServerEvent,
  Settings,
  Snippet,
  Surface,
  Theme,
  TypeScale,
  ToolEvent,
  LimitHistoryEntry,
  ForgeAnalysis,
  ForgeVersion,
  TeamAgent,
  TeamEvent,
  TeamRun,
  TeamStep,
  CouncilEvent,
} from "./types";
import { formatCountdown, resetClock } from "./utils";
import { notifyCompletion } from "./pwa";

export type ToastTone = "info" | "success" | "warn" | "error" | "limit";

export interface QueuedPrompt {
  id: string;
  content: string;
  attachments?: { type: "image"; url: string; name?: string }[];
  createdAt: number;
}

export interface Toast {
  id: string;
  title: string;
  detail?: string;
  tone: ToastTone;
  action?: { label: string; run: () => void };
}

export type ColumnStatus = "idle" | "streaming" | "done" | "limited" | "error";

export interface PlaygroundColumnState {
  key: string;
  text: string;
  status: ColumnStatus;
  latencyMs?: number;
  tokens?: number;
  error?: string;
  resetAt?: number;
  alternative?: PlaygroundAlternative | null;
  demo?: boolean;
}

export interface CouncilState {
  running: boolean;
  text: string;
  modelKey: string | null;
  modelName: string | null;
  demo: boolean;
  error: string | null;
  limit: { message: string; resetAt: number } | null;
}

export function emptyCouncil(): CouncilState {
  return { running: false, text: "", modelKey: null, modelName: null, demo: false, error: null, limit: null };
}

export interface PlaygroundState {
  prompt: string;
  columns: string[];
  models: PlaygroundModel[];
  results: Record<string, PlaygroundColumnState>;
  running: boolean;
  context: { conversationId: string | null; messages: number; tokens: number } | null;
  /** Read another thread (e.g. a fork) instead of the active one. */
  conversationId: string | null;
  /** One judge answer synthesised from the columns. */
  synthesis: CouncilState;
}

export interface BuildVersion {
  id: string;
  brief: string;
  html: string;
  code: string;
  modelName: string;
  createdAt: number;
  incomplete?: boolean;
}

export interface BuilderState {
  brief: string;
  referenceImage: string | null;
  modelKey: string | null;
  running: boolean;
  html: string;
  code: string;
  modelName: string | null;
  error: string | null;
  limit: { resetAt: number; message: string; modelName: string } | null;
  versions: BuildVersion[];
  activeVersionId: string | null;
  incomplete: boolean;
}

export interface ForgeState {
  reference: string;
  extra: string;
  fidelity: "faithful" | "better";
  feedback: string;
  analysis: ForgeAnalysis | null;
  analyzing: boolean;
  running: boolean;
  html: string;
  code: string;
  modelName: string | null;
  error: string | null;
  limit: { resetAt: number; message: string; modelName: string } | null;
  incomplete: boolean;
  versions: ForgeVersion[];
  activeVersionId: string | null;
}

export interface TeamSchedule {
  id: string;
  agentId: string;
  task: string;
  everyMinutes: number;
  allowWrites: boolean;
  allowCommands: boolean;
  enabled: boolean;
  createdAt: number;
  nextRunAt: number;
  lastRunAt?: number;
  lastStatus?: "running" | "done" | "error" | "stopped";
}

export interface TeamState {
  agents: TeamAgent[];
  activeAgentId: string | null;
  task: string;
  allowWrites: boolean;
  allowCommands: boolean;
  runs: TeamRun[];
  activeRunId: string | null;
  running: boolean;
  workspace: { root: string; files: string[] } | null;
}

interface StreamingState {
  active: boolean;
  messageId: string | null;
  modelKey: string | null;
  modelName: string | null;
  providerName: string | null;
  startedAt: number | null;
  demo: boolean;
  handoff: HandoffEvent | null;
  tools: ToolEvent[];
}

interface AppStore {
  booted: boolean;
  fatal: string | null;
  settings: Settings;
  providers: ProviderInfo[];
  models: ModelInfo[];
  conversations: ConversationSummary[];
  conversation: Conversation | null;
  focusMessageId: string | null;
  paletteSeed: string;
  notifyOnDone: boolean;
  serverDown: boolean;
  locked: boolean;
  securityEnabled: boolean;
  rateLimitPerMinute: number;
  context: ContextUsage | null;
  recommendations: Recommendation[];
  limits: LimitEntry[];
  activeLimit: LimitEvent | null;
  streaming: StreamingState;
  queued: QueuedPrompt[];
  queuePaused: boolean;
  toasts: Toast[];
  modal: "settings" | "models" | "palette" | "context" | "limits" | "snippets" | "diff" | "branch" | "share" | null;
  theme: Theme;
  typeScale: TypeScale;
  canvasOpen: boolean;
  snippets: Snippet[];
  limitHistory: LimitHistoryEntry[];
  railOpen: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  lastSync: number;
  draft: string;
  surface: Surface;
  playground: PlaygroundState;
  builder: BuilderState;
  forge: ForgeState;
  team: TeamState;
  schedules: TeamSchedule[];

  bootstrap: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  refreshLimits: () => Promise<void>;
  refreshRecommendations: () => Promise<void>;
  loadConversation: (id: string) => Promise<void>;
  focusMessage: (id: string | null) => void;
  setPaletteSeed: (seed: string) => void;
  setNotifyOnDone: (value: boolean) => void;
  setServerDown: (value: boolean) => void;
  unlockApp: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  lockApp: () => Promise<void>;
  refreshSecurity: () => Promise<void>;
  newChat: () => void;
  deleteConversation: (id: string) => Promise<void>;
  renameConversation: (title: string) => Promise<void>;
  send: (content: string, opts?: {
    attachments?: { type: "image"; url: string; name?: string }[];
    modelKey?: string;
    regenerate?: boolean;
    continue?: boolean;
    compact?: boolean;
  }) => Promise<void>;
  stop: () => void;
  queuePrompt: (content: string, attachments?: QueuedPrompt["attachments"]) => void;
  removeQueued: (id: string) => void;
  clearQueue: () => void;
  runQueue: () => Promise<void>;
  editAndRerun: (messageId: string, content: string) => Promise<void>;
  selectModel: (key: string) => Promise<void>;
  setAutoRoute: (value: boolean) => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  compactThread: () => Promise<void>;
  clearBrief: () => Promise<void>;
  saveKey: (provider: string, key: string) => Promise<boolean>;
  removeKey: (provider: string) => Promise<void>;
  testKey: (provider: string, key?: string) => Promise<{ ok: boolean; latencyMs: number; error?: string; modelCount?: number }>;
  clearLimit: (key: string) => Promise<void>;
  dismissLimit: () => void;
  toast: (toast: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
  setModal: (modal: AppStore["modal"]) => void;
  toggleRail: () => void;
  toggleSidebar: () => void;
  setSidebarWidth: (width: number) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  resetSidebarWidth: () => void;
  persistSidebar: () => void;
  setDraft: (value: string) => void;
  setSurface: (surface: Surface) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setTypeScale: (scale: TypeScale) => void;
  previewTheme: PreviewTheme;
  setPreviewTheme: (theme: PreviewTheme) => void;
  setCanvasOpen: (open: boolean) => void;
  toggleCanvas: () => void;
  saveSnippet: (title: string, body: string) => void;
  deleteSnippet: (id: string) => void;
  insertSnippet: (id: string) => void;
  forkThread: (messageId?: string) => Promise<void>;
  mergeThreads: (otherId: string) => Promise<void>;
  togglePin: (messageId: string) => Promise<void>;
  setBuilderModel: (key: string) => void;
  restoreBuildVersion: (id: string) => void;
  saveBuildFolder: () => Promise<void>;
  shareThread: () => Promise<void>;
  initColumns: () => void;
  setPlaygroundPrompt: (value: string) => void;
  setPlaygroundThread: (id: string | null) => void;
  setPlaygroundColumn: (index: number, key: string) => void;
  runPlayground: (prompt?: string, only?: string[]) => Promise<void>;
  retryColumn: (key: string) => Promise<void>;
  stopPlayground: () => void;
  runCouncil: () => Promise<void>;
  stopCouncil: () => void;
  keepCouncil: () => Promise<void>;
  usePlaygroundAlternative: (key: string) => void;
  keepPlaygroundAnswer: (key: string) => Promise<void>;
  setBuildBrief: (value: string) => void;
  setBuildReferenceImage: (value: string | null) => void;
  sendToBuilder: (prompt: string) => void;
  runBuild: (brief?: string) => Promise<void>;
  stopBuild: () => void;
  saveBuildToThread: () => Promise<void>;
  loadBuildVersion: (id: string) => void;
  deleteBuildVersion: (id: string) => void;
  applyBuildEdit: (html: string, label?: string) => void;
  setForgeReference: (value: string) => void;
  setForgeExtra: (value: string) => void;
  setForgeFidelity: (value: "faithful" | "better") => void;
  setForgeFeedback: (value: string) => void;
  analyzeForge: () => Promise<void>;
  runForge: (demo?: boolean, opts?: { iterate?: boolean }) => Promise<void>;
  stopForge: () => void;
  loadForgeVersion: (id: string) => void;
  deleteForgeVersion: (id: string) => void;
  saveForgeFolder: () => Promise<void>;
  forgeToBuilder: () => void;
  addAgent: (agent?: Partial<TeamAgent>) => void;
  updateAgent: (id: string, patch: Partial<TeamAgent>) => void;
  removeAgent: (id: string) => void;
  setActiveAgent: (id: string) => void;
  setTeamTask: (value: string) => void;
  setTeamAllowWrites: (allow: boolean) => void;
  setTeamAllowCommands: (allow: boolean) => void;
  runTeam: (opts?: {
    task?: string;
    agentId?: string;
    allowWrites?: boolean;
    allowCommands?: boolean;
  }) => Promise<"done" | "error" | "stopped" | "skipped">;
  addSchedule: (input: {
    agentId: string;
    task: string;
    everyMinutes: number;
    allowWrites: boolean;
    allowCommands: boolean;
  }) => void;
  toggleSchedule: (id: string) => void;
  removeSchedule: (id: string) => void;
  tickSchedules: () => Promise<void>;
  stopTeam: () => void;
  loadWorkspace: () => Promise<void>;
  clearTeamRuns: () => void;
}

const defaultSettings: Settings = {
  defaultModelKey: null,
  autoRoute: true,
  sendOnEnter: true,
  reduceMotion: false,
  showReasoning: true,
  toolsEnabled: false,
  compactAt: 0.72,
};

const idleStreaming: StreamingState = {
  active: false,
  messageId: null,
  modelKey: null,
  modelName: null,
  providerName: null,
  startedAt: null,
  demo: false,
  handoff: null,
  tools: [],
};

let abortController: AbortController | null = null;
let forgeAbort: AbortController | null = null;
let teamAbort: AbortController | null = null;

const BUILDS_KEY = "constellation.builds.v1";
const SIDEBAR_KEY = "constellation.sidebar.v1";

export const SIDEBAR_MIN = 216;
export const SIDEBAR_MAX = 380;
export const SIDEBAR_DEFAULT = 272;
export const SIDEBAR_COLLAPSED = 68;

function loadSidebar(): { width: number; collapsed: boolean } {
  try {
    const raw = localStorage.getItem(SIDEBAR_KEY);
    const parsed = raw ? (JSON.parse(raw) as { width?: number; collapsed?: boolean }) : null;
    const width = Number(parsed?.width);
    return {
      width: Number.isFinite(width) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, width)) : SIDEBAR_DEFAULT,
      collapsed: Boolean(parsed?.collapsed),
    };
  } catch {
    return { width: SIDEBAR_DEFAULT, collapsed: false };
  }
}

const initialSidebar = loadSidebar();

const THEME_KEY = "constellation.theme.v1";
const SCALE_KEY = "constellation.scale.v1";
const PREVIEW_KEY = "constellation.preview-theme.v1";
const SNIPPETS_KEY = "constellation.snippets.v1";
const LIMIT_HISTORY_KEY = "constellation.limits.v1";
const PLAYGROUND_KEY = "constellation.playground.v1";
const NOTIFY_KEY = "constellation.notify.v1";
const BUILDER_KEY = "constellation.builder.v1";
const FORGE_KEY = "constellation.forge.v1";
const TEAM_KEY = "constellation.team.v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...fallback, ...(JSON.parse(raw) as T) }) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

function loadTheme(): Theme {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === "light" || raw === "contrast" ? raw : "dark";
  } catch {
    return "dark";
  }
}

function loadPreviewTheme(): PreviewTheme {
  try {
    const raw = localStorage.getItem(PREVIEW_KEY);
    return raw === "dark" || raw === "light" || raw === "auto" ? raw : "auto";
  } catch {
    return "auto";
  }
}

function loadScale(): TypeScale {
  try {
    const raw = localStorage.getItem(SCALE_KEY);
    return raw === "compact" || raw === "comfortable" ? raw : "regular";
  } catch {
    return "regular";
  }
}

const SEED_SNIPPETS: Snippet[] = [
  {
    id: "snippet-review",
    title: "Review this like a senior engineer",
    body: "Review the work above like a senior engineer. Name the riskiest assumption, the failure mode I'm not seeing, and the smallest change that would de-risk it. Be blunt.",
    createdAt: 0,
  },
  {
    id: "snippet-explain",
    title: "Explain to a new teammate",
    body: "Explain {{topic}} to a smart new teammate in plain language. Start with the mental model, then the mechanics, then one worked example.",
    createdAt: 0,
  },
  {
    id: "snippet-build",
    title: "Ship a usable first version",
    body: "Build a usable first version of {{app}}. Prioritise one interaction that has to feel great, skip settings, and keep it in a single HTML file.",
    createdAt: 0,
  },
];

const initialTheme = loadTheme();
const initialScale = loadScale();
const initialPreviewTheme = loadPreviewTheme();
const initialNotify = readJson<{ on?: boolean }>(NOTIFY_KEY, {}).on ?? false;
const initialSnippets = readJson<{ list?: Snippet[] }>(SNIPPETS_KEY, {}).list ?? SEED_SNIPPETS;
const initialLimitHistory = readJson<{ list?: LimitHistoryEntry[] }>(LIMIT_HISTORY_KEY, {}).list ?? [];
const initialPlayground = readJson<{
  columns?: string[];
  conversationId?: string | null;
  prompt?: string;
  results?: Record<string, PlaygroundColumnState>;
}>(PLAYGROUND_KEY, {});
const initialBuilder = readJson<{ modelKey?: string | null }>(BUILDER_KEY, {});

const SEED_AGENTS: TeamAgent[] = [
  {
    id: "agent-research",
    name: "Atlas",
    role: "researcher",
    instructions: "Inspect first. Report exact file paths and the smallest next step.",
    color: "cobalt",
  },
  {
    id: "agent-build",
    name: "Ember",
    role: "builder",
    instructions: "Write the smallest working change, then verify it actually runs.",
    color: "amber",
  },
  {
    id: "agent-review",
    name: "Sentry",
    role: "reviewer",
    instructions: "Look for what breaks in production, not what looks neat. Be blunt.",
    color: "sky",
  },
];

const initialForge = readJson<{
  reference?: string;
  extra?: string;
  fidelity?: "faithful" | "better";
  versions?: ForgeVersion[];
}>(FORGE_KEY, {});
const initialTeam = readJson<{ agents?: TeamAgent[]; runs?: TeamRun[] }>(TEAM_KEY, {});
const initialBuilds = loadBuilds();
const latestForge = (initialForge.versions ?? [])[0];
const latestBuild = initialBuilds[0];

function persistForge(state: {
  reference: string;
  extra: string;
  fidelity: "faithful" | "better";
  versions: ForgeVersion[];
}): void {
  writeJson(FORGE_KEY, {
    reference: state.reference,
    extra: state.extra,
    fidelity: state.fidelity,
    versions: state.versions.slice(0, 10),
  });
}

function persistTeam(agents: TeamAgent[], runs: TeamRun[]): void {
  writeJson(TEAM_KEY, { agents, runs: runs.slice(0, 20) });
}

const SCHEDULES_KEY = "constellation.schedules.v1";

function loadSchedules(): TeamSchedule[] {
  try {
    const raw = localStorage.getItem(SCHEDULES_KEY);
    const parsed = raw ? (JSON.parse(raw) as TeamSchedule[]) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string").slice(0, 30) : [];
  } catch {
    return [];
  }
}

function persistSchedules(schedules: TeamSchedule[]): void {
  writeJson(SCHEDULES_KEY, schedules.slice(0, 30));
}

function recordLimits(entries: LimitEntry[]): LimitHistoryEntry[] {
  const previous = readJson<{ list?: LimitHistoryEntry[] }>(LIMIT_HISTORY_KEY, {}).list ?? [];
  const seen = new Set(previous.map((item) => `${item.key}:${item.resetAt}`));
  const merged = [...previous];
  for (const entry of entries) {
    const fingerprint = `${entry.key}:${entry.resetAt}`;
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    merged.push({
      at: entry.updatedAt || Date.now(),
      key: entry.key,
      resetAt: entry.resetAt,
      window: entry.window,
    });
  }
  const trimmed = merged.slice(-240);
  writeJson(LIMIT_HISTORY_KEY, { list: trimmed });
  return trimmed;
}

function loadBuilds(): BuildVersion[] {
  try {
    const raw = localStorage.getItem(BUILDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as BuildVersion[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

/** Same heuristic the server uses: an HTML app with no visible markup renders blank. */
function buildLooksBlank(html: string): boolean {
  if (!html.trim()) return true;
  const body = html.split(/<body[^>]*>/i)[1] ?? html.replace(/<head[\s\S]*?<\/head>/i, "");
  return !/<(div|main|section|header|article|h1|h2|p|button|form|input|canvas|svg|ul|ol|table|img)\b/i.test(body);
}

function persistBuilds(versions: BuildVersion[]): void {
  try {
    localStorage.setItem(BUILDS_KEY, JSON.stringify(versions.slice(0, 12)));
  } catch {
    /* quota — builds stay in memory */
  }
}

export function pickPlaygroundColumns(models: ModelInfo[]): string[] {
  const pool = models
    .filter((m) => m.free && m.status !== "limited")
    .sort((a, b) => b.quality - a.quality);
  const picked: ModelInfo[] = [];
  const families = new Set<string>();
  const providers = new Set<string>();
  for (const model of pool) {
    if (picked.length >= 3) break;
    if (families.has(model.family)) continue;
    picked.push(model);
    families.add(model.family);
    providers.add(model.provider);
  }
  for (const model of pool) {
    if (picked.length >= 3) break;
    if (picked.some((p) => p.key === model.key) || providers.has(model.provider)) continue;
    picked.push(model);
    providers.add(model.provider);
  }
  for (const model of pool) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.key === model.key)) picked.push(model);
  }
  return picked.map((m) => m.key);
}

function toPlaygroundModel(model: ModelInfo): PlaygroundModel {
  return {
    key: model.key,
    name: model.name,
    provider: model.provider,
    providerName: model.provider,
    family: model.family,
    free: model.free,
    contextWindow: model.contextWindow,
    quality: model.quality,
    speed: model.speed,
  };
}

let playgroundAbort: AbortController | null = null;
let councilAbort: AbortController | null = null;
let buildAbort: AbortController | null = null;

export const useApp = create<AppStore>((set, get) => ({
  booted: false,
  fatal: null,
  settings: defaultSettings,
  providers: [],
  models: [],
  conversations: [],
  conversation: null,
  focusMessageId: null,
  paletteSeed: "",
  notifyOnDone: initialNotify,
  serverDown: false,
  locked: false,
  securityEnabled: false,
  rateLimitPerMinute: 600,
  context: null,
  recommendations: [],
  limits: [],
  activeLimit: null,
  streaming: idleStreaming,
  queued: [],
  queuePaused: false,
  toasts: [],
  modal: null,
  theme: initialTheme,
  typeScale: initialScale,
  previewTheme: initialPreviewTheme,
  canvasOpen: false,
  snippets: initialSnippets,
  limitHistory: initialLimitHistory,
  railOpen: true,
  sidebarOpen: false,
  sidebarWidth: initialSidebar.width,
  sidebarCollapsed: initialSidebar.collapsed,
  lastSync: 0,
  draft: "",
  surface: "chat",
  playground: {
    prompt: initialPlayground.prompt ?? "",
    columns: initialPlayground.columns ?? [],
    models: [],
    results: initialPlayground.results ?? {},
    running: false,
    context: null,
    conversationId: initialPlayground.conversationId ?? null,
    synthesis: emptyCouncil(),
  },
  builder: {
    brief: latestBuild?.brief ?? "",
    referenceImage: null,
    modelKey: initialBuilder.modelKey ?? null,
    running: false,
    html: "",
    code: "",
    modelName: null,
    error: null,
    limit: null,
    versions: initialBuilds,
    activeVersionId: null,
    incomplete: false,
  },
  forge: {
    reference: initialForge.reference ?? "",
    extra: initialForge.extra ?? "",
    fidelity: initialForge.fidelity ?? "better",
    feedback: "",
    analysis: null,
    analyzing: false,
    running: false,
    html: latestForge?.html ?? "",
    code: latestForge?.code ?? "",
    modelName: latestForge?.modelName ?? null,
    error: null,
    limit: null,
    incomplete: latestForge?.incomplete ?? false,
    versions: initialForge.versions ?? [],
    activeVersionId: latestForge?.id ?? null,
  },
  team: {
    agents: initialTeam.agents?.length ? initialTeam.agents : SEED_AGENTS,
    activeAgentId: (initialTeam.agents?.length ? initialTeam.agents : SEED_AGENTS)[0]?.id ?? null,
    task: "",
    allowWrites: false,
    allowCommands: false,
    runs: initialTeam.runs ?? [],
    activeRunId: null,
    running: false,
    workspace: null,
  },
  schedules: loadSchedules(),

  bootstrap: async () => {
    try {
      const data = await api.bootstrap();
      set({
        fatal: null,
        settings: data.settings,
        providers: data.providers,
        models: data.models,
        conversations: data.conversations,
        limits: data.limits,
        limitHistory: recordLimits(data.limits),
        lastSync: data.now,
      });
      const first = data.conversations[0];
      if (first) await get().loadConversation(first.id);
      get().initColumns();
      set({ booted: true, locked: false, fatal: null });
      void get().refreshSecurity();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && error.code === "LOCKED") {
        set({ booted: true, fatal: null, locked: true });
        return;
      }
      set({ booted: true, fatal: (error as Error).message });
    }
  },

  refreshMeta: async () => {
    try {
      const [models, conversations] = await Promise.all([api.models(), api.conversations()]);
      set({ models: models.models, limits: models.limits, conversations: conversations.conversations, lastSync: models.now });
      const convo = get().conversation;
      if (convo) await get().refreshRecommendations();
    } catch {
      /* transient */
    }
  },

  refreshLimits: async () => {
    try {
      const data = await api.limits();
      set({ limits: data.limits, limitHistory: recordLimits(data.limits), lastSync: data.now });
    } catch {
      /* transient */
    }
  },

  refreshRecommendations: async () => {
    const convo = get().conversation;
    if (!convo) {
      set({ recommendations: [] });
      return;
    }
    try {
      const data = await api.recommend(convo.id, convo.modelKey);
      set({ recommendations: data.recommendations, context: data.context });
    } catch {
      /* no conversation persisted yet */
    }
  },

  focusMessage: (id) => set({ focusMessageId: id }),

  setPaletteSeed: (seed) => set({ paletteSeed: seed }),

  setNotifyOnDone: (value) => {
    writeJson(NOTIFY_KEY, { on: value });
    set({ notifyOnDone: value });
  },

  setServerDown: (value) => set({ serverDown: value }),

  refreshSecurity: async () => {
    try {
      const status = await api.securityStatus();
      set({
        securityEnabled: status.enabled,
        rateLimitPerMinute: status.rateLimitPerMinute,
        locked: status.enabled && !status.unlocked,
      });
    } catch {
      /* ignore when server unavailable */
    }
  },

  unlockApp: async (passcode) => {
    try {
      await api.securityUnlock(passcode);
      set({ locked: false, booted: false });
      await get().bootstrap();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  },

  lockApp: async () => {
    try {
      await api.securityLock();
    } catch {
      /* locking locally still hides the UI */
    }
    get().stop();
    get().stopPlayground();
    get().stopBuild();
    set({ locked: true, securityEnabled: true, modal: null });
  },

  loadConversation: async (id) => {
    if (get().streaming.active) get().stop();
    try {
      const data = await api.conversation(id);
      set({
        conversation: data.conversation,
        context: data.context,
        recommendations: data.recommendation,
        activeLimit: null,
        sidebarOpen: false,
        surface: "chat",
        queued: [],
        queuePaused: false,
      });
      void get().refreshRecommendations();
    } catch (error) {
      get().toast({ title: "Could not open thread", detail: (error as Error).message, tone: "error" });
    }
  },

  newChat: () => {
    if (get().streaming.active) get().stop();
    set({
      conversation: null,
      context: null,
      recommendations: [],
      activeLimit: null,
      sidebarOpen: false,
      queued: [],
      queuePaused: false,
    });
  },

  deleteConversation: async (id) => {
    try {
      await api.deleteConversation(id);
      set((state) => ({ conversations: state.conversations.filter((c) => c.id !== id) }));
      if (get().conversation?.id === id) get().newChat();
      get().toast({ title: "Thread deleted", tone: "info" });
    } catch (error) {
      get().toast({ title: "Delete failed", detail: (error as Error).message, tone: "error" });
    }
  },

  renameConversation: async (title) => {
    const convo = get().conversation;
    if (!convo) return;
    set({ conversation: { ...convo, title } });
    try {
      await api.patchConversation(convo.id, { title });
      set((state) => ({
        conversations: state.conversations.map((c) => (c.id === convo.id ? { ...c, title } : c)),
      }));
    } catch {
      /* keep optimistic title */
    }
  },

  send: async (content, opts = {}) => {
    if (get().streaming.active) return;
    const settings = get().settings;
    let convo = get().conversation;

    // First message in a fresh thread: persist it before streaming.
    if (!convo) {
      try {
        const created = await api.createConversation(opts.modelKey ?? settings.defaultModelKey ?? undefined);
        convo = created.conversation;
        set({ conversation: convo });
      } catch (error) {
        get().toast({ title: "Could not start a thread", detail: (error as Error).message, tone: "error" });
        return;
      }
    }

    const now = Date.now();
    const mode = opts.regenerate ? "regen" : opts.continue ? "continue" : "new";
    const working: Conversation = { ...convo, messages: [...convo.messages] };

    if (mode === "new") {
      working.messages.push({
        id: `local-user-${now}`,
        role: "user",
        content,
        attachments: opts.attachments,
        createdAt: now,
      });
      if (working.title === "Untitled thread" && content) {
        working.title = content.slice(0, 58);
      }
    } else if (mode === "regen") {
      while (working.messages.at(-1)?.role === "assistant") working.messages.pop();
    }

    let streamId: string;
    if (mode === "continue") {
      const last = working.messages.at(-1);
      if (last?.role === "assistant") {
        last.interrupted = false;
        streamId = last.id;
      } else {
        const id = `local-assistant-${now}`;
        working.messages.push({
          id, role: "assistant", content: "", createdAt: now,
          modelKey: opts.modelKey ?? working.modelKey,
        });
        streamId = id;
      }
    } else {
      const id = `local-assistant-${now}`;
      working.messages.push({
        id,
        role: "assistant",
        content: "",
        createdAt: now,
        modelKey: opts.modelKey ?? working.modelKey,
        startedBy: opts.modelKey ?? working.modelKey,
      });
      streamId = id;
    }

    set({
      conversation: working,
      streaming: {
        ...idleStreaming,
        active: true,
        messageId: streamId,
        modelKey: opts.modelKey ?? working.modelKey,
        startedAt: now,
      },
      activeLimit: null,
    });

    abortController = new AbortController();
    let sawDone = false;

    const appendToMessage = (fn: (m: Conversation["messages"][number]) => Conversation["messages"][number]) => {
      const state = get();
      const current = state.conversation;
      const id = state.streaming.messageId;
      if (!current || !id) return;
      const messages = current.messages.map((m) => (m.id === id ? fn({ ...m }) : m));
      set({ conversation: { ...current, messages } });
    };

    const handle = (event: ServerEvent) => {
      switch (event.type) {
        case "meta": {
          const state = get();
          const current = state.conversation;
          if (!current) return;
          const oldId = state.streaming.messageId;
          const newId = event.messageId ?? oldId;
          const messages = newId && newId !== oldId
            ? current.messages.map((m) => (m.id === oldId ? { ...m, id: newId, modelKey: event.modelKey } : m))
            : current.messages;
          set({
            conversation: {
              ...current,
              messages,
              modelKey: event.modelKey,
              title: event.title ?? current.title,
            },
            streaming: {
              ...state.streaming,
              messageId: newId,
              modelKey: event.modelKey,
              modelName: event.modelName,
              providerName: event.providerName,
              demo: Boolean(event.demo),
            },
            context: state.context
              ? { ...state.context }
              : state.context,
          });
          break;
        }
        case "delta":
          appendToMessage((m) => ({ ...m, content: m.content + event.text }));
          break;
        case "reasoning":
          if (get().settings.showReasoning) {
            appendToMessage((m) => ({ ...m, reasoning: (m.reasoning ?? "") + event.text }));
          }
          break;
        case "tool": {
          const state = get();
          set({ streaming: { ...state.streaming, tools: [...state.streaming.tools, event] } });
          if (event.status === "running") {
            appendToMessage((m) => ({
              ...m,
              usedTools: [...new Set([...(m.usedTools ?? []), event.name])],
            }));
          }
          break;
        }
        case "handoff": {
          set((state) => ({
            streaming: { ...state.streaming, handoff: event },
            conversation: state.conversation
              ? { ...state.conversation, modelKey: event.to.key }
              : state.conversation,
          }));
          get().toast({
            title: `Handed off to ${event.to.name}`,
            detail: event.reason,
            tone: "info",
          });
          break;
        }
        case "limit": {
          set({
            activeLimit: event,
            limits: [
              ...get().limits.filter((l) => l.key !== event.key),
              {
                key: event.key,
                provider: event.provider,
                model: event.modelKey.split(":").slice(1).join(":"),
                window: event.window,
                resetAt: event.resetAt,
                reason: event.reason as LimitEntry["reason"],
                message: event.message,
                hits: 1,
                updatedAt: Date.now(),
                source: "body",
                soft: event.soft,
                accountWide: event.accountWide,
              },
            ],
          });
          const best = event.recommendations[0];
          get().toast({
            title: `${event.modelName} is cooling down`,
            detail: `${formatCountdown(event.resetAt - Date.now())} left (resets ${resetClock(event.resetAt)})${best ? ` · best alternative: ${best.name}` : ""}`,
            tone: "limit",
            action: best
              ? {
                  label: `Use ${best.name.split(" ").slice(0, 2).join(" ")}`,
                  run: () => void get().selectModel(best.key),
                }
              : undefined,
          });
          void get().refreshLimits();
          break;
        }
        case "notice":
          get().toast({ title: event.title, detail: event.detail, tone: event.level === "warn" ? "warn" : event.level === "success" ? "success" : "info" });
          break;
        case "usage":
          set({ context: event.context });
          break;
        case "done": {
          sawDone = true;
          const state = get();
          if (event.conversation) {
            set({
              conversation: event.conversation,
              context: event.context ?? state.context,
              streaming: idleStreaming,
              conversations: upsertSummary(state.conversations, event.conversation),
              activeLimit: event.interrupted ? state.activeLimit : null,
            });
          } else {
            set({ streaming: idleStreaming });
          }
          if (event.interrupted) {
            get().toast({
              title: "Answer paused",
              detail: "The model hit a limit mid-answer. Continue on the recommended model to keep the thread moving.",
              tone: "warn",
            });
          }
          {
            const convo = event.conversation ?? get().conversation;
            const answer = convo?.messages.filter((message) => message.role === "assistant").at(-1);
            if (get().notifyOnDone && convo && answer) notifyCompletion(convo.title, answer.content);
          }
          if (event.demo) {
            get().toast({
              title: "Preview mode",
              detail: "Add a provider key to start routing real prompts.",
              tone: "info",
            });
          }
          void get().refreshMeta();
          break;
        }
        case "error":
          get().toast({ title: "Generation failed", detail: event.message, tone: "error" });
          break;
      }
    };

    try {
      await streamChat(
        {
          conversationId: working.id,
          content,
          attachments: opts.attachments,
          modelKey: opts.modelKey ?? working.modelKey,
          regenerate: opts.regenerate ?? false,
          continue: opts.continue ?? false,
          compact: opts.compact ?? false,
        },
        {
          onEvent: handle,
          onError: (error) => get().toast({ title: "Connection problem", detail: error.message, tone: "error" }),
          signal: abortController.signal,
        },
      );
    } finally {
      if (!sawDone) {
        set({ streaming: idleStreaming });
        // Pull the server's copy so partial/interrupted content stays accurate.
        try {
          const data = await api.conversation(working.id);
          set({ conversation: data.conversation, context: data.context });
        } catch {
          /* leave optimistic thread */
        }
      }
      abortController = null;
      void get().refreshRecommendations();
      const next =
        !get().queuePaused && !get().streaming.active && !get().serverDown ? get().queued[0] : undefined;
      if (next) {
        set({ queued: get().queued.slice(1) });
        window.setTimeout(() => {
          if (get().streaming.active || get().queuePaused) {
            set({ queued: [next, ...get().queued] });
            return;
          }
          void get().send(next.content, { attachments: next.attachments });
        }, 40);
      }
    }
  },

  queuePrompt: (content, attachments) => {
    const text = content.trim();
    if (!text && !attachments?.length) return;
    if (!get().streaming.active) {
      void get().send(text, { attachments: attachments?.length ? attachments : undefined });
      return;
    }
    const item: QueuedPrompt = {
      id: crypto.randomUUID(),
      content: text,
      attachments: attachments?.length ? attachments : undefined,
      createdAt: Date.now(),
    };
    set({ queued: [...get().queued, item], queuePaused: false });
  },

  removeQueued: (id) => {
    const queued = get().queued.filter((item) => item.id !== id);
    set({ queued, queuePaused: queued.length ? get().queuePaused : false });
  },

  clearQueue: () => set({ queued: [], queuePaused: false }),

  runQueue: async () => {
    if (get().streaming.active) return;
    set({ queuePaused: false });
    const [next, ...rest] = get().queued;
    if (!next) return;
    set({ queued: rest });
    await get().send(next.content, { attachments: next.attachments });
  },

  editAndRerun: async (messageId, content) => {
    const convo = get().conversation;
    const text = content.trim();
    if (!convo || !text) return;
    if (get().streaming.active) {
      get().toast({ title: "Wait for the current reply", detail: "Stop the stream before editing an earlier turn.", tone: "warn" });
      return;
    }
    const attachments = convo.messages.find((message) => message.id === messageId)?.attachments;
    try {
      const data = await api.rewindConversation(convo.id, messageId);
      set({
        conversation: data.conversation,
        context: data.context,
        conversations: upsertSummary(get().conversations, data.conversation),
      });
    } catch (error) {
      get().toast({ title: "Could not rewind the thread", detail: (error as Error).message, tone: "error" });
      return;
    }
    await get().send(text, { attachments });
  },

  stop: () => {
    abortController?.abort();
    abortController = null;
    set({ streaming: idleStreaming, queuePaused: get().queued.length > 0 ? true : get().queuePaused });
    const convo = get().conversation;
    if (convo) {
      void api.conversation(convo.id).then((data) => set({ conversation: data.conversation, context: data.context })).catch(() => {});
    }
  },

  selectModel: async (key) => {
    const convo = get().conversation;
    const settings = get().settings;
    if (!convo) {
      set({ settings: { ...settings, defaultModelKey: key } });
      try {
        await api.settings({ defaultModelKey: key });
      } catch {
        /* ignore */
      }
      void get().refreshRecommendations();
      return;
    }
    set({ conversation: { ...convo, modelKey: key }, activeLimit: null });
    try {
      await api.patchConversation(convo.id, { modelKey: key });
      await get().refreshRecommendations();
    } catch (error) {
      get().toast({ title: "Could not switch model", detail: (error as Error).message, tone: "error" });
    }
    void settings;
  },

  setAutoRoute: async (value) => {
    const settings = get().settings;
    set({ settings: { ...settings, autoRoute: value } });
    const convo = get().conversation;
    if (convo) {
      set({ conversation: { ...convo, autoRoute: value } });
      void api.patchConversation(convo.id, { autoRoute: value }).catch(() => {});
    }
    try {
      await api.settings({ autoRoute: value });
    } catch {
      /* ignore */
    }
  },

  updateSettings: async (patch) => {
    const previous = get().settings;
    set({ settings: { ...previous, ...patch } });
    try {
      const data = await api.settings(patch);
      set({ settings: data.settings });
    } catch (error) {
      set({ settings: previous });
      get().toast({ title: "Could not save settings", detail: (error as Error).message, tone: "error" });
    }
  },

  compactThread: async () => {
    const convo = get().conversation;
    if (!convo) return;
    get().toast({ title: "Compacting context", detail: "Summarising earlier turns into a continuity brief…", tone: "info" });
    try {
      const data = await api.compact(convo.id);
      set({ conversation: data.conversation, context: data.context });
      get().toast({ title: "Context compacted", detail: data.note ?? "Every model can now continue with the full thread memory.", tone: "success" });
      void get().refreshRecommendations();
    } catch (error) {
      get().toast({ title: "Nothing to compact", detail: (error as Error).message, tone: "warn" });
    }
  },

  clearBrief: async () => {
    const convo = get().conversation;
    if (!convo) return;
    try {
      const data = await api.clearBrief(convo.id);
      set({ conversation: data.conversation });
      get().toast({ title: "Continuity brief cleared", tone: "info" });
    } catch (error) {
      get().toast({ title: "Could not clear brief", detail: (error as Error).message, tone: "error" });
    }
  },

  saveKey: async (provider, key) => {
    try {
      const data = await api.saveKey(provider, key);
      set((state) => ({
        providers: state.providers.map((p) => (p.id === provider ? { ...p, ...data.provider } : p)),
        settings: { ...state.settings },
      }));
      get().toast({ title: `${data.provider.name} connected`, detail: "Discovering models…", tone: "success" });
      const refresh = await api.refreshModels(provider);
      const models = await api.models();
      set({ models: models.models, limits: models.limits });
      get().toast({
        title: `${data.provider.name} ready`,
        detail: refresh.error ? `Using cached catalogue (${refresh.error})` : `${refresh.count ?? models.models.filter((m) => m.provider === provider).length} models available`,
        tone: "success",
      });
      void get().refreshRecommendations();
      return true;
    } catch (error) {
      get().toast({ title: "Key rejected", detail: (error as Error).message, tone: "error" });
      return false;
    }
  },

  removeKey: async (provider) => {
    try {
      const data = await api.removeKey(provider);
      set((state) => ({
        providers: state.providers.map((p) => (p.id === provider ? { ...p, ...data.provider } : p)),
        models: state.models.map((m) =>
          m.provider === provider ? { ...m, status: m.free ? "unconfigured" : m.status } : m,
        ),
      }));
      get().toast({ title: "Key removed", tone: "info" });
      void get().refreshMeta();
    } catch (error) {
      get().toast({ title: "Could not remove key", detail: (error as Error).message, tone: "error" });
    }
  },

  testKey: async (provider, key) => {
    try {
      const result = await api.testKey(provider, key);
      if (result.ok) {
        get().toast({
          title: "Connection healthy",
          detail: `${result.modelCount ?? 0} models · ${result.latencyMs}ms`,
          tone: "success",
        });
      } else {
        get().toast({ title: "Connection failed", detail: result.error, tone: "error" });
      }
      return result;
    } catch (error) {
      get().toast({ title: "Test failed", detail: (error as Error).message, tone: "error" });
      return { ok: false, latencyMs: 0, error: (error as Error).message };
    }
  },

  clearLimit: async (key) => {
    try {
      await api.clearLimit(key);
      set((state) => ({
        limits: state.limits.filter((l) => l.key !== key),
        activeLimit: state.activeLimit?.key === key ? null : state.activeLimit,
      }));
      get().toast({ title: "Cooldown cleared", detail: "The model is available again.", tone: "success" });
    } catch {
      get().toast({ title: "Could not clear cooldown", tone: "error" });
    }
  },

  dismissLimit: () => set({ activeLimit: null }),

  setSurface: (surface) => {
    set({ surface, sidebarOpen: false });
  },

  setTheme: (theme) => {
    set({ theme });
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage unavailable */
    }
  },

  toggleTheme: () => get().setTheme(get().theme === "dark" ? "light" : "dark"),

  setPreviewTheme: (theme) => {
    set({ previewTheme: theme });
    try {
      localStorage.setItem(PREVIEW_KEY, theme);
    } catch {
      /* storage unavailable */
    }
  },

  setTypeScale: (scale) => {
    set({ typeScale: scale });
    document.documentElement.dataset.scale = scale;
    try {
      localStorage.setItem(SCALE_KEY, scale);
    } catch {
      /* storage unavailable */
    }
  },

  setCanvasOpen: (open) => set({ canvasOpen: open }),

  toggleCanvas: () => set((state) => ({ canvasOpen: !state.canvasOpen })),

  saveSnippet: (title, body) => {
    const snippets = [
      { id: crypto.randomUUID(), title: title.trim() || "Untitled snippet", body: body.trim(), createdAt: Date.now() },
      ...get().snippets,
    ].slice(0, 60);
    set({ snippets });
    writeJson(SNIPPETS_KEY, { list: snippets });
    get().toast({ title: "Snippet saved", tone: "success" });
  },

  deleteSnippet: (id) => {
    const snippets = get().snippets.filter((snippet) => snippet.id !== id);
    set({ snippets });
    writeJson(SNIPPETS_KEY, { list: snippets });
  },

  insertSnippet: (id) => {
    const snippet = get().snippets.find((item) => item.id === id);
    if (!snippet) return;
    const surface = get().surface;
    if (surface === "playground") {
      set({ playground: { ...get().playground, prompt: snippet.body } });
    } else if (surface === "builder") {
      set({ builder: { ...get().builder, brief: snippet.body } });
    } else {
      set({ draft: snippet.body });
      setTimeout(() => document.getElementById("composer-input")?.focus(), 60);
    }
    set({ modal: null });
    get().toast({ title: "Snippet inserted", detail: "Replace the {{variables}} before sending.", tone: "info" });
  },

  setPlaygroundThread: (id) => {
    const playground = { ...get().playground, conversationId: id };
    set({ playground });
    writeJson(PLAYGROUND_KEY, { columns: playground.columns, conversationId: id });
  },

  forkThread: async (messageId) => {
    const convo = get().conversation;
    if (!convo) return;
    try {
      const data = await api.forkConversation(convo.id, messageId);
      await get().refreshMeta();
      await get().loadConversation(data.conversation.id);
      set({ surface: "chat" });
      get().toast({
        title: "Thread forked",
        detail: `Branch starts with ${data.forkPoint} message${data.forkPoint === 1 ? "" : "s"} — the parent is untouched.`,
        tone: "success",
      });
    } catch (error) {
      get().toast({ title: "Could not fork thread", detail: (error as Error).message, tone: "error" });
    }
  },

  mergeThreads: async (otherId) => {
    const convo = get().conversation;
    if (!convo) return;
    try {
      const data = await api.mergeConversation(convo.id, otherId);
      await get().refreshMeta();
      await get().loadConversation(data.conversation.id);
      set({ surface: "chat" });
      get().toast({
        title: "Threads merged",
        detail: `${data.kept} messages kept from ${data.sourceCounts.current + data.sourceCounts.other} — originals untouched.`,
        tone: "success",
      });
    } catch (error) {
      get().toast({ title: "Could not merge threads", detail: (error as Error).message, tone: "error" });
    }
  },

  togglePin: async (messageId) => {
    const convo = get().conversation;
    const message = convo?.messages.find((m) => m.id === messageId);
    if (!convo || !message) return;
    try {
      const data = await api.pinMessage(convo.id, messageId, !message.pinned);
      set({ conversation: data.conversation, context: data.context ?? get().context });
      get().toast({
        title: message.pinned ? "Unpinned" : "Pinned to context",
        detail: message.pinned ? undefined : "This turn will survive compaction and always reach the model.",
        tone: "info",
      });
    } catch (error) {
      get().toast({ title: "Could not update pin", detail: (error as Error).message, tone: "error" });
    }
  },

  setBuilderModel: (key) => {
    set({ builder: { ...get().builder, modelKey: key } });
    writeJson(BUILDER_KEY, { modelKey: key });
  },

  restoreBuildVersion: (id) => {
    const version = get().builder.versions.find((v) => v.id === id);
    if (!version) return;
    set({
      builder: {
        ...get().builder,
        html: version.html,
        code: version.code,
        brief: version.brief,
        modelName: version.modelName,
        activeVersionId: version.id,
        incomplete: Boolean(version.incomplete),
        error: null,
      },
      modal: null,
    });
    get().toast({ title: "Version restored", detail: "Preview and code now point at this build.", tone: "success" });
  },

  saveBuildFolder: async () => {
    const builder = get().builder;
    if (!builder.html) return;
    const name = builder.brief.split(/[.!?\n]/)[0].slice(0, 48) || "app";
    try {
      const data = await api.exportBuild(name, builder.html, builder.brief);
      get().toast({
        title: "Saved to disk",
        detail: `${data.dir}/index.html`,
        tone: "success",
      });
    } catch (error) {
      get().toast({ title: "Could not export", detail: (error as Error).message, tone: "error" });
    }
  },

  shareThread: async () => {
    const convo = get().conversation;
    if (!convo) {
      get().toast({ title: "No thread to share", tone: "warn" });
      return;
    }
    try {
      const data = await api.shareConversation(convo.id);
      try {
        await navigator.clipboard.writeText(data.url);
        get().toast({ title: "Share link copied", detail: data.url, tone: "success" });
      } catch {
        get().toast({ title: "Share link ready", detail: data.url, tone: "info" });
      }
    } catch (error) {
      get().toast({ title: "Could not create share link", detail: (error as Error).message, tone: "error" });
    }
  },

  initColumns: () => {
    const models = get().models;
    const valid = get().playground.columns.filter((key) => models.some((m) => m.key === key));
    const columns = valid.length >= 2 ? valid.slice(0, 4) : pickPlaygroundColumns(models);
    writeJson(PLAYGROUND_KEY, { columns, conversationId: get().playground.conversationId });
    set({
      playground: {
        ...get().playground,
        columns,
        models: columns
          .map((key) => models.find((m) => m.key === key))
          .filter((m): m is ModelInfo => Boolean(m))
          .map(toPlaygroundModel),
      },
    });
  },

  setPlaygroundPrompt: (value) => set({ playground: { ...get().playground, prompt: value } }),

  setPlaygroundColumn: (index, key) => {
    const state = get().playground;
    const models = get().models;
    const columns = [...state.columns];
    if (index < 0 || index >= columns.length) return;
    const replaced = columns[index];
    columns[index] = key;
    const results = { ...state.results };
    delete results[replaced];
    results[key] = { key, text: "", status: "idle" };
    set({
      playground: {
        ...state,
        columns,
        results,
        models: columns
          .map((k) => models.find((m) => m.key === k))
          .filter((m): m is ModelInfo => Boolean(m))
          .map(toPlaygroundModel),
      },
    });
  },

  runPlayground: async (promptArg, only) => {
    const state = get();
    if (state.playground.running) return;
    const prompt = (promptArg ?? state.playground.prompt).trim();
    if (!prompt) {
      get().toast({ title: "Add a prompt first", detail: "One prompt runs across every column.", tone: "warn" });
      return;
    }

    let convo = state.conversation;
    if (!convo) {
      try {
        const created = await api.createConversation(state.settings.defaultModelKey ?? undefined);
        convo = created.conversation;
        set({ conversation: convo });
      } catch (error) {
        get().toast({ title: "Could not start a thread", detail: (error as Error).message, tone: "error" });
        return;
      }
    }

    const columns = only?.length
      ? only
      : state.playground.columns.length
        ? state.playground.columns
        : pickPlaygroundColumns(state.models);
    if (!columns.length) {
      get().toast({ title: "No models available", tone: "error" });
      return;
    }
    const models = columns
      .map((key) => state.models.find((m) => m.key === key))
      .filter((m): m is ModelInfo => Boolean(m))
      .map(toPlaygroundModel);
    const results: Record<string, PlaygroundColumnState> = only ? { ...state.playground.results } : {};
    for (const key of columns) results[key] = { key, text: "", status: "idle" };

    set({
      playground: {
        ...state.playground,
        prompt,
        columns: only ? state.playground.columns : columns,
        models: only ? state.playground.models : models,
        results,
        running: true,
        synthesis: only ? state.playground.synthesis : emptyCouncil(),
        context: {
          conversationId: convo.id,
          messages: convo.messages.length,
          tokens: 0,
        },
      },
    });

    playgroundAbort = new AbortController();
    let failure: string | null = null;

    const patchColumn = (key: string, patch: Partial<PlaygroundColumnState>) => {
      const current = get().playground;
      const existing = current.results[key] ?? { key, text: "", status: "idle" as ColumnStatus };
      set({
        playground: {
          ...current,
          results: { ...current.results, [key]: { ...existing, ...patch } },
        },
      });
    };

    await streamSse<PlaygroundEvent>(
      "/playground",
      { conversationId: convo.id, prompt, modelKeys: columns },
      {
        signal: playgroundAbort.signal,
        onEvent: (event) => {
          if (event.type === "open") {
            set({
              playground: {
                ...get().playground,
                context: event.context,
                models: event.columns.length ? event.columns : get().playground.models,
              },
            });
            for (const key of columns) patchColumn(key, { status: "streaming" });
            return;
          }
          if (event.type === "end") return;
          if (event.type === "error") {
            failure = event.message;
            return;
          }
          const key = columns[event.column];
          if (!key) return;
          if (event.type === "delta") {
            const existing = get().playground.results[key];
            patchColumn(key, {
              text: (existing?.text ?? "") + event.text,
              status: "streaming",
            });
          } else if (event.type === "column-done") {
            patchColumn(key, {
              status: "done",
              latencyMs: event.latencyMs,
              tokens: event.tokens,
              demo: event.demo,
            });
          } else if (event.type === "column-limited") {
            patchColumn(key, {
              status: "limited",
              resetAt: event.resetAt,
              error: event.message,
              alternative: event.alternative ?? null,
              text: event.partial ?? get().playground.results[key]?.text ?? "",
            });
          } else if (event.type === "column-error") {
            patchColumn(key, {
              status: "error",
              error: event.message,
              text: event.partial ?? get().playground.results[key]?.text ?? "",
            });
          }
        },
        onError: (error) => {
          failure = error.message;
        },
      },
    );

    const current = get().playground;
    const patched: Record<string, PlaygroundColumnState> = {};
    for (const [key, result] of Object.entries(current.results)) {
      patched[key] = result.status === "streaming" || result.status === "idle" ? { ...result, status: "done" } : result;
    }
    set({ playground: { ...current, results: patched, running: false } });
    writeJson(PLAYGROUND_KEY, {
      prompt: current.prompt,
      columns: current.columns,
      conversationId: current.conversationId ?? convo.id,
      results: patched,
    });
    playgroundAbort = null;

    if (failure) {
      get().toast({ title: "Playground failed", detail: failure, tone: "error" });
    }
    void get().refreshLimits();
  },

  stopPlayground: () => {
    playgroundAbort?.abort();
    playgroundAbort = null;
    const state = get().playground;
    const results: Record<string, PlaygroundColumnState> = {};
    for (const [key, result] of Object.entries(state.results)) {
      results[key] = result.status === "streaming" ? { ...result, status: "done" } : result;
    }
    set({ playground: { ...state, results, running: false } });
  },

  retryColumn: async (key) => {
    if (!get().playground.results[key]) return;
    await get().runPlayground(get().playground.prompt, [key]);
  },

  runCouncil: async () => {
    const state = get().playground;
    if (state.synthesis.running) return;
    const answers = state.columns
      .map((key) => {
        const result = state.results[key];
        if (!result || result.status !== "done" || !result.text.trim()) return null;
        return {
          modelName: get().models.find((model) => model.key === key)?.name ?? key,
          text: result.text,
          demo: Boolean(result.demo),
        };
      })
      .filter((answer): answer is { modelName: string; text: string; demo: boolean } => Boolean(answer));

    if (!answers.length) {
      get().toast({ title: "Nothing to synthesise yet", detail: "Run the prompt so at least one column finishes.", tone: "info" });
      return;
    }

    councilAbort?.abort();
    councilAbort = new AbortController();
    const demo = answers.every((answer) => answer.demo);
    set({
      playground: {
        ...state,
        synthesis: { ...emptyCouncil(), running: true, demo },
      },
    });

    await streamSse<CouncilEvent>(
      "/council",
      {
        question: state.prompt || get().conversation?.messages.filter((m) => m.role === "user").at(-1)?.content,
        answers,
        conversationId: state.conversationId ?? get().conversation?.id,
        modelKey: get().conversation?.modelKey,
        demo,
      },
      {
        signal: councilAbort.signal,
        onEvent: (event) => {
          const current = get().playground;
          const synthesis = current.synthesis;
          if (event.type === "open") {
            set({
              playground: {
                ...current,
                synthesis: {
                  ...synthesis,
                  modelKey: event.modelKey ?? null,
                  modelName: event.modelName ?? null,
                  demo: Boolean(event.demo),
                },
              },
            });
          } else if (event.type === "delta") {
            set({
              playground: {
                ...current,
                synthesis: { ...synthesis, text: synthesis.text + (event.text ?? "") },
              },
            });
          } else if (event.type === "done") {
            set({
              playground: {
                ...current,
                synthesis: {
                  ...synthesis,
                  running: false,
                  modelKey: event.modelKey ?? synthesis.modelKey,
                  modelName: event.modelName ?? synthesis.modelName,
                },
              },
            });
          } else if (event.type === "limited") {
            set({
              playground: {
                ...current,
                synthesis: {
                  ...synthesis,
                  running: false,
                  limit: { message: event.message ?? "Free quota reached", resetAt: event.resetAt ?? Date.now() },
                },
              },
            });
          } else if (event.type === "error") {
            set({
              playground: {
                ...current,
                synthesis: { ...synthesis, running: false, error: event.message ?? "Synthesis failed" },
              },
            });
          }
        },
        onError: (error) => {
          const current = get().playground;
          set({
            playground: {
              ...current,
              synthesis: { ...current.synthesis, running: false, error: error.message },
            },
          });
        },
      },
    );

    councilAbort = null;
    if (get().playground.synthesis.running) {
      const current = get().playground;
      set({ playground: { ...current, synthesis: { ...current.synthesis, running: false } } });
    }
  },

  stopCouncil: () => {
    councilAbort?.abort();
    councilAbort = null;
    const current = get().playground;
    set({ playground: { ...current, synthesis: { ...current.synthesis, running: false } } });
  },

  keepCouncil: async () => {
    const convo = get().conversation;
    const synthesis = get().playground.synthesis;
    const prompt = get().playground.prompt;
    if (!convo || !synthesis.text.trim()) return;
    try {
      const last = convo.messages.at(-1);
      if (prompt && !(last?.role === "user" && last.content === prompt)) {
        await api.appendMessage(convo.id, { role: "user", content: prompt });
      }
      const data = await api.appendMessage(convo.id, {
        role: "assistant",
        content: synthesis.text,
        modelKey: synthesis.modelKey ?? undefined,
      });
      set({ conversation: data.conversation, context: data.context });
      get().toast({ title: "Council answer kept", detail: "The thread continues with the synthesis.", tone: "success" });
      void get().refreshMeta();
    } catch (error) {
      get().toast({ title: "Could not keep the synthesis", detail: (error as Error).message, tone: "error" });
    }
  },

  usePlaygroundAlternative: (key) => {
    const state = get().playground;
    const result = state.results[key];
    const alternative = result?.alternative;
    if (!alternative) return;
    const index = state.columns.indexOf(key);
    if (index < 0) return;
    get().setPlaygroundColumn(index, alternative.key);
    get().toast({
      title: `Column swapped to ${alternative.name}`,
      detail: "Run the prompt again to compare on a model with quota.",
      tone: "info",
    });
  },

  keepPlaygroundAnswer: async (key) => {
    const convo = get().conversation;
    const state = get().playground;
    const result = state.results[key];
    if (!convo || !result?.text.trim()) return;
    try {
      const last = convo.messages.at(-1);
      if (!(last?.role === "user" && last.content === state.prompt)) {
        await api.appendMessage(convo.id, { role: "user", content: state.prompt });
      }
      const data = await api.appendMessage(convo.id, {
        role: "assistant",
        content: result.text,
        modelKey: key,
      });
      set({ conversation: data.conversation, context: data.context });
      get().toast({ title: "Kept in thread", detail: "The full transcript continues in Chat.", tone: "success" });
      void get().refreshMeta();
    } catch (error) {
      get().toast({ title: "Could not keep answer", detail: (error as Error).message, tone: "error" });
    }
  },

  setBuildBrief: (value) => set({ builder: { ...get().builder, brief: value } }),
  setBuildReferenceImage: (value) => set({ builder: { ...get().builder, referenceImage: value } }),

  sendToBuilder: (prompt) => {
    const brief = prompt.trim().slice(0, 2_400);
    if (!brief) return;
    set({
      builder: { ...get().builder, brief },
      surface: "builder",
      sidebarOpen: false,
      canvasOpen: false,
    });
    setTimeout(() => document.getElementById("builder-brief")?.focus(), 120);
  },

  runBuild: async (briefArg) => {
    const state = get().builder;
    if (state.running) return;
    const brief = (briefArg ?? state.brief).trim();
    if (!brief) {
      get().toast({ title: "Describe the app first", detail: "One or two sentences is enough to start.", tone: "warn" });
      return;
    }
    const convo = get().conversation;
    set({
      builder: {
        ...state,
        brief,
        running: true,
        html: "",
        code: "",
        error: null,
        limit: null,
        incomplete: false,
      },
    });

    buildAbort = new AbortController();
    let code = "";
    let html = "";
    let modelName: string | null = state.modelName;
    let failure: string | null = null;

    await streamSse<BuildEvent>(
      "/build",
      {
        conversationId: convo?.id,
        brief,
        modelKey: get().settings.defaultModelKey ?? convo?.modelKey,
        attachments: get().builder.referenceImage
          ? [{ type: "image", name: "reference.png", url: get().builder.referenceImage }]
          : undefined,
      },
      {
        signal: buildAbort.signal,
        onEvent: (event) => {
          if (event.type === "meta") {
            modelName = event.modelName;
            set({ builder: { ...get().builder, modelName: event.modelName } });
          } else if (event.type === "delta") {
            code += event.text;
            set({ builder: { ...get().builder, code } });
          } else if (event.type === "done") {
            html = event.html;
            code = event.code ?? code;
            modelName = event.modelName ?? modelName;
            const version: BuildVersion = {
              id: crypto.randomUUID(),
              brief,
              html,
              code,
              modelName: modelName ?? "Builder",
              createdAt: Date.now(),
              incomplete: Boolean(event.incomplete),
            };
            const versions = [version, ...get().builder.versions].slice(0, 12);
            persistBuilds(versions);
            set({
              builder: {
                ...get().builder,
                running: false,
                html,
                code,
                modelName,
                activeVersionId: version.id,
                versions,
                error: null,
                limit: null,
                incomplete: Boolean(event.incomplete),
              },
            });
          } else if (event.type === "limit") {
            modelName = event.modelName;
            set({
              builder: {
                ...get().builder,
                running: false,
                modelName,
                limit: { resetAt: event.resetAt, message: event.message, modelName: event.modelName },
              },
            });
          } else if (event.type === "error") {
            failure = event.message;
            set({ builder: { ...get().builder, running: false, error: event.message } });
          }
        },
        onError: (error) => {
          failure = error.message;
        },
      },
    );

    buildAbort = null;
    set({ builder: { ...get().builder, running: false } });
    if (failure) get().toast({ title: "Build failed", detail: failure, tone: "error" });
    void get().refreshLimits();
  },

  stopBuild: () => {
    buildAbort?.abort();
    buildAbort = null;
    set({ builder: { ...get().builder, running: false } });
  },

  saveBuildToThread: async () => {
    const { html, code, brief, modelName } = get().builder;
    if (!html.trim()) return;
    let convo = get().conversation;
    try {
      if (!convo) {
        const created = await api.createConversation(get().settings.defaultModelKey ?? undefined);
        convo = created.conversation;
        set({ conversation: convo });
      }
      await api.appendMessage(convo.id, {
        role: "user",
        content: `Build this app:\n\n${brief}`,
      });
      const body = [
        `**Built with ${modelName ?? "Constellation"}** · ${code.split("\n").length} lines, one self-contained file.`,
        "",
        "```html",
        code.length > 14_000 ? `${code.slice(0, 14_000)}\n<!-- truncated — full build stays in App Builder -->` : code,
        "```",
      ].join("\n");
      const data = await api.appendMessage(convo.id, { role: "assistant", content: body });
      set({ conversation: data.conversation, context: data.context });
      get().toast({ title: "Build saved to thread", detail: "The next model inherits the code as context.", tone: "success" });
      void get().refreshMeta();
    } catch (error) {
      get().toast({ title: "Could not save build", detail: (error as Error).message, tone: "error" });
    }
  },

  loadBuildVersion: (id) => {
    const version = get().builder.versions.find((v) => v.id === id);
    if (!version) return;
    set({
      builder: {
        ...get().builder,
        brief: version.brief,
        html: version.html,
        code: version.code,
        modelName: version.modelName,
        activeVersionId: version.id,
        error: null,
        limit: null,
        incomplete: Boolean(version.incomplete) || !version.html.includes("</html>") || buildLooksBlank(version.html),
      },
    });
  },

  deleteBuildVersion: (id) => {
    const versions = get().builder.versions.filter((v) => v.id !== id);
    persistBuilds(versions);
    set({ builder: { ...get().builder, versions } });
  },

  applyBuildEdit: (html, label) => {
    const state = get().builder;
    const next = html.trim();
    if (!next) return;
    const previous = state.versions.find((v) => v.id === state.activeVersionId);
    const version: BuildVersion = {
      id: crypto.randomUUID(),
      brief: label ? `${state.brief} · ${label}` : state.brief,
      html: next,
      code: next,
      modelName: "Manual edit",
      createdAt: Date.now(),
      incomplete: !/<\/html>/i.test(next) || buildLooksBlank(next),
    };
    const versions = [version, ...state.versions].slice(0, 12);
    persistBuilds(versions);
    set({
      builder: {
        ...state,
        brief: previous?.brief ?? state.brief,
        html: next,
        code: next,
        modelName: version.modelName,
        activeVersionId: version.id,
        versions,
        error: null,
        limit: null,
        incomplete: Boolean(version.incomplete),
      },
    });
  },

  setForgeReference: (value) => {
    const forge = { ...get().forge, reference: value };
    set({ forge });
    persistForge(forge);
  },
  setForgeExtra: (value) => {
    const forge = { ...get().forge, extra: value };
    set({ forge });
    persistForge(forge);
  },
  setForgeFeedback: (value) => {
    set({ forge: { ...get().forge, feedback: value } });
  },

  setForgeFidelity: (value) => {
    const forge = { ...get().forge, fidelity: value };
    set({ forge });
    persistForge(forge);
  },

  analyzeForge: async () => {
    const reference = get().forge.reference.trim();
    if (!reference) {
      get().toast({ title: "Paste a link or describe the app", tone: "warn" });
      return;
    }
    set({ forge: { ...get().forge, analyzing: true } });
    try {
      const data = await api.forgeAnalyze(reference);
      set({ forge: { ...get().forge, analyzing: false, analysis: data.reference } });
      get().toast({
        title: data.reference.kind === "url" ? "Reference read" : "Reference noted",
        detail:
          data.reference.kind === "url"
            ? `${data.reference.title} · ${data.reference.signals.length} interface signals found`
            : "No public page to read, so Forge will work from your description.",
        tone: "success",
      });
    } catch (error) {
      set({ forge: { ...get().forge, analyzing: false } });
      get().toast({ title: "Could not read that reference", detail: (error as Error).message, tone: "error" });
    }
  },

  runForge: async (demo = false, opts = {}) => {
    const state = get().forge;
    if (state.running) return;
    const reference = state.reference.trim();
    if (!reference) {
      get().toast({ title: "Add a reference first", detail: "A product link or a short description both work.", tone: "warn" });
      return;
    }
    const feedback = opts.iterate ? state.feedback.trim() : "";
    if (opts.iterate && !feedback) {
      get().toast({ title: "Describe the change first", detail: "One line of feedback is enough.", tone: "warn" });
      return;
    }
    const baseHtml = opts.iterate ? state.html : "";
    const convo = get().conversation;
    set({
      forge: {
        ...state,
        running: true,
        html: "",
        code: "",
        error: null,
        limit: null,
        incomplete: false,
      },
    });

    forgeAbort = new AbortController();
    let code = "";
    let html = "";
    let modelName: string | null = state.modelName;
    let failure: string | null = null;

    await streamSse<BuildEvent>(
      "/forge",
      {
        reference,
        brief: state.extra,
        fidelity: state.fidelity,
        conversationId: convo?.id,
        modelKey: get().settings.defaultModelKey ?? convo?.modelKey,
        demo,
        feedback: feedback || undefined,
        currentHtml: baseHtml || undefined,
      },
      {
        signal: forgeAbort.signal,
        onEvent: (event) => {
          if (event.type === "meta") {
            modelName = event.modelName;
            set({ forge: { ...get().forge, modelName: event.modelName } });
          } else if (event.type === "delta") {
            code += event.text;
            set({ forge: { ...get().forge, code } });
          } else if (event.type === "done") {
            html = event.html;
            code = event.code ?? code;
            modelName = event.modelName ?? modelName;
            const title = get().forge.analysis?.title ?? reference.slice(0, 60);
            const version: ForgeVersion = {
              id: crypto.randomUUID(),
              reference,
              title,
              brief: feedback ? `Revise: ${feedback}` : state.extra,
              html,
              code,
              modelName: modelName ?? "Forge",
              createdAt: Date.now(),
              incomplete: Boolean(event.incomplete),
            };
            const versions = [version, ...get().forge.versions].slice(0, 10);
            persistForge({ reference, extra: state.extra, fidelity: state.fidelity, versions });
            set({
              forge: {
                ...get().forge,
                running: false,
                html,
                code,
                modelName,
                activeVersionId: version.id,
                versions,
                feedback: "",
                error: null,
                limit: null,
                incomplete: Boolean(event.incomplete),
              },
            });
          } else if (event.type === "limit") {
            modelName = event.modelName;
            set({
              forge: {
                ...get().forge,
                running: false,
                modelName,
                limit: { resetAt: event.resetAt, message: event.message, modelName: event.modelName },
              },
            });
          } else if (event.type === "error") {
            failure = event.message;
            set({ forge: { ...get().forge, running: false, error: event.message } });
          }
        },
        onError: (error) => {
          failure = error.message;
        },
      },
    );

    forgeAbort = null;
    set({ forge: { ...get().forge, running: false } });
    if (failure) get().toast({ title: "Forge failed", detail: failure, tone: "error" });
    void get().refreshLimits();
  },

  stopForge: () => {
    forgeAbort?.abort();
    forgeAbort = null;
    set({ forge: { ...get().forge, running: false } });
  },

  loadForgeVersion: (id) => {
    const version = get().forge.versions.find((v) => v.id === id);
    if (!version) return;
    set({
      forge: {
        ...get().forge,
        reference: version.reference,
        extra: version.brief,
        html: version.html,
        code: version.code,
        modelName: version.modelName,
        activeVersionId: version.id,
        feedback: "",
        incomplete: version.incomplete,
        error: null,
        limit: null,
      },
    });
  },

  deleteForgeVersion: (id) => {
    const versions = get().forge.versions.filter((v) => v.id !== id);
    const forge = get().forge;
    persistForge({ reference: forge.reference, extra: forge.extra, fidelity: forge.fidelity, versions });
    set({ forge: { ...forge, versions } });
  },

  saveForgeFolder: async () => {
    const forge = get().forge;
    if (!forge.html) return;
    const name = forge.analysis?.title ?? forge.reference ?? "forged-app";
    try {
      const data = await api.exportBuild(name, forge.html, forge.extra);
      get().toast({ title: "Forged app saved", detail: `${data.dir}/index.html`, tone: "success" });
    } catch (error) {
      get().toast({ title: "Could not export", detail: (error as Error).message, tone: "error" });
    }
  },

  forgeToBuilder: () => {
    const forge = get().forge;
    if (!forge.html.trim()) return;
    set({
      builder: {
        ...get().builder,
        brief: forge.extra || `App forged from ${forge.analysis?.title ?? forge.reference}`,
        html: forge.html,
        code: forge.code,
        modelName: forge.modelName,
        incomplete: forge.incomplete,
        error: null,
        limit: null,
      },
      surface: "builder",
    });
    get().toast({ title: "Moved to App Builder", detail: "Edit the brief and rebuild from here.", tone: "info" });
  },

  addAgent: (agent) => {
    const palette: TeamAgent["color"][] = ["cobalt", "mint", "amber", "rose", "sky"];
    const created: TeamAgent = {
      id: crypto.randomUUID(),
      name: agent?.name?.trim() || "New agent",
      role: agent?.role ?? "custom",
      instructions: agent?.instructions ?? "",
      modelKey: agent?.modelKey ?? null,
      color: agent?.color ?? palette[get().team.agents.length % palette.length],
    };
    const agents = [...get().team.agents, created];
    set({ team: { ...get().team, agents, activeAgentId: created.id } });
    persistTeam(agents, get().team.runs);
  },

  updateAgent: (id, patch) => {
    const agents = get().team.agents.map((agent) => (agent.id === id ? { ...agent, ...patch } : agent));
    set({ team: { ...get().team, agents } });
    persistTeam(agents, get().team.runs);
  },

  removeAgent: (id) => {
    const agents = get().team.agents.filter((agent) => agent.id !== id);
    const activeAgentId = get().team.activeAgentId === id ? agents[0]?.id ?? null : get().team.activeAgentId;
    set({ team: { ...get().team, agents, activeAgentId } });
    persistTeam(agents, get().team.runs);
  },

  setActiveAgent: (id) => set({ team: { ...get().team, activeAgentId: id } }),
  setTeamTask: (value) => set({ team: { ...get().team, task: value } }),
  setTeamAllowWrites: (allow) => set({ team: { ...get().team, allowWrites: allow } }),
  setTeamAllowCommands: (allow) => set({ team: { ...get().team, allowCommands: allow } }),

  runTeam: async (opts) => {
    const state = get().team;
    if (state.running) return "skipped";
    const task = (opts?.task ?? state.task).trim();
    if (!task) {
      get().toast({ title: "Describe the task first", detail: "One concrete outcome is enough.", tone: "warn" });
      return "skipped";
    }
    const agent =
      state.agents.find((item) => item.id === (opts?.agentId ?? state.activeAgentId)) ?? state.agents[0];
    if (!agent) {
      get().toast({ title: "Add an agent first", tone: "warn" });
      return "skipped";
    }
    const allowWrites = opts?.allowWrites ?? state.allowWrites;
    const allowCommands = opts?.allowCommands ?? state.allowCommands;

    const runId = crypto.randomUUID();
    const run: TeamRun = {
      id: runId,
      agentId: agent.id,
      agentName: agent.name,
      task,
      at: Date.now(),
      status: "running",
      steps: [],
    };
    const runs = [run, ...state.runs].slice(0, 20);
    set({ team: { ...state, runs, activeRunId: runId, running: true } });
    persistTeam(state.agents, runs);
    teamAbort = new AbortController();

    const patchRun = (patch: Partial<TeamRun>) => {
      const current = get().team;
      const nextRuns = current.runs.map((item) => (item.id === runId ? { ...item, ...patch } : item));
      set({ team: { ...current, runs: nextRuns } });
      return nextRuns;
    };

    const appendStep = (step: TeamStep) => {
      const current = get().team;
      const nextRuns = current.runs.map((item) =>
        item.id === runId ? { ...item, steps: [...item.steps, step] } : item,
      );
      set({ team: { ...current, runs: nextRuns } });
    };

    const patchStep = (id: string, patch: Partial<TeamStep>) => {
      const current = get().team;
      const nextRuns = current.runs.map((item) =>
        item.id === runId
          ? { ...item, steps: item.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)) }
          : item,
      );
      set({ team: { ...current, runs: nextRuns } });
    };

    let counter = 0;
    let failure: string | null = null;

    await streamSse<TeamEvent>(
      "/team/run",
      {
        agent: { name: agent.name, role: agent.role, instructions: agent.instructions },
        task,
        modelKey: agent.modelKey ?? get().settings.defaultModelKey ?? get().conversation?.modelKey,
        allowWrites,
        allowCommands,
      },
      {
        signal: teamAbort.signal,
        onEvent: (event) => {
          if (event.type === "meta") {
            patchRun({ modelName: event.modelName });
            return;
          }
          if (event.type === "step") {
            appendStep({
              id: `thought-${runId}-${counter++}`,
              index: event.index,
              kind: "thought",
              text: event.text,
            });
            return;
          }
          if (event.type === "tool-call") {
            appendStep({
              id: event.id,
              index: counter,
              kind: "tool",
              name: event.name,
              args: event.arguments,
              ok: undefined,
              output: "running…",
            });
            return;
          }
          if (event.type === "tool-result") {
            patchStep(event.id, { output: event.output, ok: event.ok });
            return;
          }
          if (event.type === "done") {
            patchRun({
              status: "done",
              summary: event.summary,
              modelName: event.modelName ?? get().team.runs.find((item) => item.id === runId)?.modelName,
            });
            return;
          }
          if (event.type === "limit" || event.type === "error") {
            failure = event.message;
            patchRun({ status: "error", error: event.message });
          }
        },
        onError: (error) => {
          failure = error.message;
          patchRun({ status: "error", error: error.message });
        },
      },
    );

    teamAbort = null;
    const current = get().team;
    const finalRuns = current.runs.map((item) =>
      item.id === runId && item.status === "running" ? { ...item, status: "done" as const } : item,
    );
    set({ team: { ...current, runs: finalRuns, running: false } });
    persistTeam(current.agents, finalRuns);
    if (failure) get().toast({ title: "Agent run ended", detail: failure, tone: "error" });
    void get().loadWorkspace();
    void get().refreshLimits();
    const finalStatus = finalRuns.find((item) => item.id === runId)?.status;
    return failure || finalStatus === "error" ? "error" : finalStatus === "stopped" ? "stopped" : "done";
  },

  addSchedule: (input) => {
    const task = input.task.trim();
    if (!task) {
      get().toast({ title: "Describe the scheduled task", tone: "warn" });
      return;
    }
    const everyMinutes = Math.max(1, Math.min(7 * 24 * 60, Math.round(input.everyMinutes)));
    const now = Date.now();
    const schedule: TeamSchedule = {
      id: crypto.randomUUID(),
      agentId: input.agentId,
      task,
      everyMinutes,
      allowWrites: input.allowWrites,
      allowCommands: input.allowCommands,
      enabled: true,
      createdAt: now,
      nextRunAt: now + everyMinutes * 60_000,
    };
    const schedules = [...get().schedules, schedule].slice(0, 30);
    set({ schedules });
    persistSchedules(schedules);
    get().toast({
      title: "Schedule added",
      detail: `Every ${everyMinutes < 60 ? `${everyMinutes}m` : `${everyMinutes / 60}h`} while Constellation is open.`,
      tone: "success",
    });
  },

  toggleSchedule: (id) => {
    const now = Date.now();
    const schedules = get().schedules.map((item) =>
      item.id === id
        ? {
            ...item,
            enabled: !item.enabled,
            nextRunAt: item.enabled ? item.nextRunAt : now + item.everyMinutes * 60_000,
          }
        : item,
    );
    set({ schedules });
    persistSchedules(schedules);
  },

  removeSchedule: (id) => {
    const schedules = get().schedules.filter((item) => item.id !== id);
    set({ schedules });
    persistSchedules(schedules);
  },

  tickSchedules: async () => {
    if (get().team.running) return;
    const now = Date.now();
    const due = get().schedules.find(
      (item) =>
        item.enabled &&
        item.nextRunAt <= now &&
        get().team.agents.some((agent) => agent.id === item.agentId),
    );
    if (!due) return;
    const started = get().schedules.map((item) =>
      item.id === due.id
        ? { ...item, lastRunAt: now, nextRunAt: now + item.everyMinutes * 60_000, lastStatus: "running" as const }
        : item,
    );
    set({ schedules: started });
    persistSchedules(started);
    const result = await get().runTeam({
      task: due.task,
      agentId: due.agentId,
      allowWrites: due.allowWrites,
      allowCommands: due.allowCommands,
    });
    const finished = get().schedules.map((item) =>
      item.id === due.id ? { ...item, lastStatus: result === "skipped" ? item.lastStatus : result } : item,
    );
    set({ schedules: finished });
    persistSchedules(finished);
    if (result === "done") {
      get().toast({ title: "Scheduled task finished", detail: due.task.slice(0, 80), tone: "success" });
    }
  },

  stopTeam: () => {
    teamAbort?.abort();
    teamAbort = null;
    const current = get().team;
    const runs = current.runs.map((item) =>
      item.id === current.activeRunId && item.status === "running"
        ? { ...item, status: "stopped" as const }
        : item,
    );
    set({ team: { ...current, runs, running: false } });
    persistTeam(current.agents, runs);
  },

  loadWorkspace: async () => {
    try {
      const data = await api.teamWorkspace();
      set({ team: { ...get().team, workspace: data } });
    } catch {
      /* workspace listing is best-effort */
    }
  },

  clearTeamRuns: () => {
    set({ team: { ...get().team, runs: [] } });
    persistTeam(get().team.agents, []);
  },

  toast: (toast) => {
    const id = crypto.randomUUID();
    set((state) => ({ toasts: [...state.toasts.slice(-3), { ...toast, id }] }));
    const ttl = toast.tone === "limit" ? 14_000 : toast.tone === "error" ? 8_000 : 5_500;
    setTimeout(() => get().dismissToast(id), ttl);
  },

  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  setModal: (modal) => set({ modal }),
  toggleRail: () => set((state) => ({ railOpen: !state.railOpen })),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  setSidebarWidth: (width) =>
    set({ sidebarWidth: Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width))) }),

  setSidebarCollapsed: (collapsed) => {
    set({ sidebarCollapsed: collapsed, sidebarOpen: false });
    try {
      localStorage.setItem(
        SIDEBAR_KEY,
        JSON.stringify({ width: get().sidebarWidth, collapsed }),
      );
    } catch {
      /* storage unavailable — keep in memory */
    }
  },

  toggleSidebarCollapsed: () => get().setSidebarCollapsed(!get().sidebarCollapsed),

  resetSidebarWidth: () => {
    set({ sidebarWidth: SIDEBAR_DEFAULT, sidebarCollapsed: false });
    try {
      localStorage.setItem(
        SIDEBAR_KEY,
        JSON.stringify({ width: SIDEBAR_DEFAULT, collapsed: false }),
      );
    } catch {
      /* ignore */
    }
  },

  persistSidebar: () => {
    try {
      localStorage.setItem(
        SIDEBAR_KEY,
        JSON.stringify({ width: get().sidebarWidth, collapsed: get().sidebarCollapsed }),
      );
    } catch {
      /* ignore */
    }
  },

  setDraft: (value) => set({ draft: value }),
}));

function upsertSummary(list: ConversationSummary[], convo: Conversation): ConversationSummary[] {
  const summary: ConversationSummary = {
    id: convo.id,
    title: convo.title,
    createdAt: convo.createdAt,
    updatedAt: convo.updatedAt,
    modelKey: convo.modelKey,
    messageCount: convo.messages.length,
    preview: convo.messages.find((m) => m.role === "user")?.content?.slice(0, 120) ?? "",
    brief: Boolean(convo.brief),
  };
  return [summary, ...list.filter((c) => c.id !== convo.id)];
}

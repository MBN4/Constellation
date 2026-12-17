import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./env.js";
import { open, seal } from "./crypto.js";
import type {
  AppSettings,
  Conversation,
  Ledger,
  ProviderId,
  PublicKeyState,
} from "./types.js";
import { PROVIDERS } from "./providers/index.js";

interface StateFile {
  version: number;
  conversations: Conversation[];
  settings: AppSettings;
  ledger: Ledger;
  /** providerId → sealed key */
  keys: Record<string, string>;
}

const DEFAULTS: StateFile = {
  version: 1,
  conversations: [],
  settings: {
    defaultModelKey: null,
    autoRoute: true,
    sendOnEnter: true,
    reduceMotion: false,
    showReasoning: true,
    toolsEnabled: false,
    compactAt: 0.72,
  },
  ledger: { limits: {}, usage: {}, health: {}, events: [] },
  keys: {},
};

class Store {
  private state: StateFile;
  private saveTimer: NodeJS.Timeout | null = null;
  private readonly file = path.join(config.dataDir, "state.json");

  constructor() {
    fs.mkdirSync(config.dataDir, { recursive: true });
    this.state = this.load();
  }

  private load(): StateFile {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as Partial<StateFile>;
      return {
        ...structuredClone(DEFAULTS),
        ...raw,
        settings: { ...DEFAULTS.settings, ...(raw.settings ?? {}) },
        ledger: {
          limits: raw.ledger?.limits ?? {},
          usage: raw.ledger?.usage ?? {},
          health: raw.ledger?.health ?? {},
          events: Array.isArray(raw.ledger?.events) ? raw.ledger.events : [],
        },
        keys: raw.keys ?? {},
        conversations: Array.isArray(raw.conversations) ? raw.conversations : [],
      };
    } catch {
      return structuredClone(DEFAULTS);
    }
  }

  private persist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 120);
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    fs.mkdirSync(config.dataDir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state));
    fs.renameSync(tmp, this.file);
  }

  get settings(): AppSettings {
    return this.state.settings;
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.state.settings = { ...this.state.settings, ...patch };
    this.persist();
    return this.state.settings;
  }

  get ledger(): Ledger {
    return this.state.ledger;
  }

  /** Ledger is mutated in place by the limit tracker; call this to persist. */
  touchLedger(): void {
    this.persist();
  }

  get conversations(): Conversation[] {
    return this.state.conversations;
  }

  listConversations(): Conversation[] {
    return [...this.state.conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getConversation(id: string): Conversation | undefined {
    return this.state.conversations.find((c) => c.id === id);
  }

  createConversation(modelKey: string): Conversation {
    const now = Date.now();
    const convo: Conversation = {
      id: crypto.randomUUID(),
      title: "Untitled thread",
      createdAt: now,
      updatedAt: now,
      messages: [],
      modelKey,
      autoRoute: this.settings.autoRoute,
    };
    this.state.conversations.unshift(convo);
    // Keep storage bounded for long-running installs.
    if (this.state.conversations.length > 300) {
      this.state.conversations = this.state.conversations.slice(0, 300);
    }
    this.persist();
    return convo;
  }

  addConversation(convo: Conversation): Conversation {
    this.state.conversations.unshift(convo);
    if (this.state.conversations.length > 300) {
      this.state.conversations = this.state.conversations.slice(0, 300);
    }
    this.persist();
    return convo;
  }

  updateConversation(id: string, patch: Partial<Conversation>): Conversation | undefined {
    const convo = this.getConversation(id);
    if (!convo) return undefined;
    Object.assign(convo, patch, { updatedAt: Date.now() });
    this.persist();
    return convo;
  }

  deleteConversation(id: string): boolean {
    const before = this.state.conversations.length;
    this.state.conversations = this.state.conversations.filter((c) => c.id !== id);
    this.persist();
    return this.state.conversations.length < before;
  }

  getKey(provider: ProviderId): { value: string; source: "env" | "store" } | null {
    const def = PROVIDERS[provider];
    if (!def) return null;
    const env = process.env[def.keyEnv];
    if (env && env.trim()) return { value: env.trim(), source: "env" };
    const sealed = this.state.keys[provider];
    if (sealed) {
      const value = open(sealed);
      if (value) return { value, source: "store" };
    }
    return null;
  }

  setKey(provider: ProviderId, value: string): PublicKeyState {
    const clean = value.trim();
    if (!clean) {
      delete this.state.keys[provider];
      this.persist();
      return { provider, configured: false, source: null };
    }
    this.state.keys[provider] = seal(clean);
    this.persist();
    return {
      provider,
      configured: true,
      source: "store",
      hint: `${clean.slice(0, 3)}••••${clean.slice(-3)}`,
    };
  }

  keyStates(): PublicKeyState[] {
    return Object.values(PROVIDERS).map((def) => {
      const key = this.getKey(def.id);
      return {
        provider: def.id,
        configured: Boolean(key),
        source: key?.source ?? null,
        hint: key ? `${key.value.slice(0, 3)}••••${key.value.slice(-3)}` : undefined,
      } as PublicKeyState;
    });
  }
}

export const store = new Store();

// Never lose cooldowns/usage on a clean shutdown.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    store.flush();
    process.exit(0);
  });
}

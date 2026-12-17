import { store } from "./store.js";
import type { Budget, LedgerEvent, LimitEntry, LimitWindow, ModelDef, ProviderId } from "./types.js";

const MAX_EVENTS = 240;

function pushEvent(event: Omit<LedgerEvent, "id">): void {
  const ledger = store.ledger;
  if (!Array.isArray(ledger.events)) ledger.events = [];
  ledger.events.push({
    id: `${event.at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    ...event,
  });
  if (ledger.events.length > MAX_EVENTS) ledger.events.splice(0, ledger.events.length - MAX_EVENTS);
}

export function recentEvents(limit = 80): LedgerEvent[] {
  const events = store.ledger.events ?? [];
  return events.slice(-Math.max(1, Math.min(MAX_EVENTS, limit))).reverse();
}

interface ScopedBudget extends Budget {
  scope: "account" | "model";
  /** Daily quotas on some providers are account-wide and can't be hard-gated. */
  softDaily?: boolean;
}

/** Conservative defaults, intentionally on the safe side of each provider's free tier. */
function budgetFor(model: ModelDef): ScopedBudget | null {
  const { provider, free } = model;
  if (!free) return null;
  switch (provider) {
    case "openrouter":
      return { requestsPerMinute: 20, requestsPerDay: 50, scope: "account", softDaily: true };
    case "gemini":
      return {
        requestsPerMinute: /pro/i.test(model.id) ? 5 : 10,
        requestsPerDay: /pro/i.test(model.id) ? 100 : 250,
        scope: "model",
      };
    case "groq":
      return { requestsPerMinute: 30, requestsPerDay: 1_000, scope: "model" };
    case "cerebras":
      return { requestsPerMinute: 30, requestsPerDay: 1_000, scope: "model" };
    case "mistral":
      return { requestsPerMinute: 60, requestsPerDay: 500, scope: "model" };
    case "github":
      return { requestsPerMinute: 15, requestsPerDay: 150, scope: "model" };
    case "sambanova":
      return { requestsPerMinute: 20, requestsPerDay: 20, scope: "model" };
    case "nvidia":
      return { requestsPerMinute: 20, scope: "model" };
    case "ollama":
      return null;
    default:
      return { requestsPerMinute: 60, scope: "model" };
  }
}

const DAY_MS = 86_400_000;

export function nextUtcMidnight(now = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

/** Gemini quotas reset at midnight Pacific. */
export function nextPacificMidnight(now = Date.now()): number {
  const tz = "America/Los_Angeles";
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const offsetAt = (date: Date): number => {
    const parts = Object.fromEntries(
      formatter.formatToParts(date).map((part) => [part.type, part.value]),
    ) as Record<string, string>;
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
      Number(parts.second),
    );
    return asUtc - date.getTime();
  };
  const localNow = new Date(now + offsetAt(new Date(now)));
  const nextLocalMidnightAsUtc = Date.UTC(
    localNow.getUTCFullYear(),
    localNow.getUTCMonth(),
    localNow.getUTCDate() + 1,
  );
  // Re-resolve the offset at the boundary so DST transitions stay correct.
  const guess = nextLocalMidnightAsUtc - offsetAt(new Date(now));
  return nextLocalMidnightAsUtc - offsetAt(new Date(guess));
}

function dayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function scopeKey(model: ModelDef): string {
  const budget = budgetFor(model);
  return budget?.scope === "account" ? `${model.provider}:__account__` : model.key;
}

function usageFor(key: string) {
  const now = Date.now();
  const ledger = store.ledger;
  let usage = ledger.usage[key];
  if (!usage) {
    usage = {
      key,
      day: dayKey(now),
      requestsToday: 0,
      tokensToday: 0,
      minuteWindow: Math.floor(now / 60_000),
      requestsThisMinute: 0,
      lastRequestAt: 0,
    };
    ledger.usage[key] = usage;
  }
  if (usage.day !== dayKey(now)) {
    usage.day = dayKey(now);
    usage.requestsToday = 0;
    usage.tokensToday = 0;
  }
  const minute = Math.floor(now / 60_000);
  if (usage.minuteWindow !== minute) {
    usage.minuteWindow = minute;
    usage.requestsThisMinute = 0;
  }
  return usage;
}

export function latestLimit(model: ModelDef): LimitEntry | null {
  cleanupLimits();
  const ledger = store.ledger;
  const direct = ledger.limits[model.key];
  if (direct && direct.resetAt > Date.now()) return direct;
  const account = ledger.limits[`${model.provider}:__account__`];
  if (account && account.resetAt > Date.now()) return account;
  return null;
}

export function recentLimits(): LimitEntry[] {
  cleanupLimits();
  const now = Date.now();
  return Object.values(store.ledger.limits)
    .filter((entry) => entry.resetAt > now)
    .sort((a, b) => a.resetAt - b.resetAt);
}

export function cleanupLimits(): void {
  const ledger = store.ledger;
  const now = Date.now();
  let changed = false;
  for (const [key, entry] of Object.entries(ledger.limits)) {
    if (entry.resetAt <= now - 5_000) {
      delete ledger.limits[key];
      changed = true;
    }
  }
  if (changed) store.touchLedger();
}

export interface BlockedInfo {
  limit: LimitEntry | null;
  blocking: boolean;
  budget: ScopedBudget | null;
  requestsThisMinute: number;
  requestsToday: number;
}

export function checkModel(model: ModelDef): BlockedInfo {
  const budget = budgetFor(model);
  const usage = usageFor(scopeKey(model));
  const limit = latestLimit(model);
  return {
    limit,
    blocking: Boolean(limit && !limit.soft),
    budget,
    requestsThisMinute: usage.requestsThisMinute,
    requestsToday: usage.requestsToday,
  };
}

/** Call immediately before a provider attempt. */
export function noteRequest(model: ModelDef): BlockedInfo {
  pushEvent({
    at: Date.now(),
    type: "request",
    provider: model.provider,
    modelKey: model.key,
    modelName: model.name,
  });
  const budget = budgetFor(model);
  const key = scopeKey(model);
  const usage = usageFor(key);
  usage.requestsThisMinute += 1;
  usage.requestsToday += 1;
  usage.lastRequestAt = Date.now();

  if (budget) {
    const now = Date.now();
    if (budget.requestsPerDay && usage.requestsToday >= budget.requestsPerDay) {
      putLimit({
        model,
        key,
        window: "day",
        resetAt: model.provider === "gemini" ? nextPacificMidnight(now) : nextUtcMidnight(now),
        reason: "quota",
        message: `Daily free quota reached (${usage.requestsToday}/${budget.requestsPerDay}) for ${model.name}.`,
        source: "inferred",
        soft: Boolean(budget.softDaily),
        accountWide: budget.scope === "account",
      });
    } else if (budget.requestsPerMinute && usage.requestsThisMinute >= budget.requestsPerMinute) {
      putLimit({
        model,
        key,
        window: "minute",
        resetAt: (Math.floor(now / 60_000) + 1) * 60_000,
        reason: "rate_limit",
        message: `Per-minute free limit reached (${usage.requestsThisMinute}/${budget.requestsPerMinute}) for ${model.name}.`,
        source: "inferred",
        soft: false,
        accountWide: budget.scope === "account",
      });
    }
  }
  store.touchLedger();
  return checkModel(model);
}

export function noteTokens(model: ModelDef, tokens: number): void {
  if (!tokens) return;
  const usage = usageFor(scopeKey(model));
  usage.tokensToday += Math.round(tokens);
  store.touchLedger();
}

export function noteSuccess(provider: ProviderId, latencyMs?: number): void {
  const at = Date.now();
  store.ledger.health[provider] = { ok: true, at, latencyMs };
  pushEvent({ at, type: "success", provider, latencyMs });
  store.touchLedger();
}

export function noteFailure(provider: ProviderId, error: string): void {
  const at = Date.now();
  store.ledger.health[provider] = { ok: false, at, error: error.slice(0, 240) };
  pushEvent({ at, type: "failure", provider, message: error.slice(0, 240) });
  store.touchLedger();
}

/** Record an authoritative provider-side limit (429 / quota / credits). */
export function noteLimit(
  model: ModelDef,
  opts: {
    message: string;
    resetAt?: number;
    retryAfterMs?: number;
    window?: LimitWindow;
    source?: LimitEntry["source"];
    accountWide?: boolean;
    reason?: LimitEntry["reason"];
  },
): LimitEntry {
  const now = Date.now();
  const budget = budgetFor(model);
  const retryMs = opts.retryAfterMs ?? (opts.resetAt ? opts.resetAt - now : undefined);
  let resetAt = opts.resetAt ?? (retryMs ? now + retryMs : 0);
  let window: LimitWindow = opts.window ?? (retryMs ? windowForMs(retryMs) : "unknown");

  if (!resetAt || resetAt <= now + 1_000) {
    if (/per.?day|daily|quota|credit|billing/i.test(opts.message)) {
      resetAt = model.provider === "gemini" ? nextPacificMidnight(now) : nextUtcMidnight(now);
      window = "day";
    } else if (/per.?min/i.test(opts.message)) {
      resetAt = (Math.floor(now / 60_000) + 1) * 60_000;
      window = "minute";
    } else {
      resetAt = now + (budget?.requestsPerDay ? 60 * 60_000 : 60_000);
      window = budget?.requestsPerDay ? "hour" : "minute";
    }
  }

  const accountWide = opts.accountWide ?? (budget?.scope === "account" && model.free);
  const key = accountWide ? `${model.provider}:__account__` : model.key;
  return putLimit({
    model,
    key,
    window,
    resetAt,
    reason: opts.reason ?? (/credit|billing|payment/i.test(opts.message) ? "quota" : "rate_limit"),
    message: opts.message,
    source: opts.source ?? "header",
    soft: false,
    accountWide,
  });
}

function putLimit(input: {
  model: ModelDef;
  key: string;
  window: LimitWindow;
  resetAt: number;
  reason: LimitEntry["reason"];
  message: string;
  source: LimitEntry["source"];
  soft?: boolean;
  accountWide?: boolean;
}): LimitEntry {
  const ledger = store.ledger;
  const existing = ledger.limits[input.key];
  const entry: LimitEntry = {
    key: input.key,
    provider: input.model.provider,
    model: input.model.id,
    window: input.window,
    resetAt: Math.max(input.resetAt, existing?.resetAt ?? 0),
    reason: input.reason,
    message: input.message,
    hits: (existing?.hits ?? 0) + 1,
    updatedAt: Date.now(),
    source: input.source,
    soft: input.soft,
    accountWide: input.accountWide,
  };
  ledger.limits[input.key] = entry;
  pushEvent({
    at: entry.updatedAt,
    type: "limit",
    provider: input.model.provider,
    modelKey: input.key.endsWith(":__account__") ? undefined : input.model.key,
    modelName: input.model.name,
    message: entry.message,
  });
  store.touchLedger();
  return entry;
}

export function clearLimit(key: string): boolean {
  const ledger = store.ledger;
  const existing = ledger.limits[key];
  if (!existing) return false;
  delete ledger.limits[key];
  pushEvent({
    at: Date.now(),
    type: "clear",
    provider: existing.provider,
    message: "Cooldown cleared manually",
  });
  store.touchLedger();
  return true;
}

export function windowForMs(ms: number): LimitWindow {
  if (ms <= 90_000) return "minute";
  if (ms <= 90 * 60_000) return "hour";
  if (ms <= 2 * DAY_MS) return "day";
  return "unknown";
}

export function budgetSnapshot(model: ModelDef) {
  const budget = budgetFor(model);
  if (!budget) return null;
  const usage = usageFor(scopeKey(model));
  return {
    rpm: budget.requestsPerMinute,
    rpd: budget.requestsPerDay,
    usedThisMinute: usage.requestsThisMinute,
    usedToday: usage.requestsToday,
    tokensToday: usage.tokensToday,
    scope: budget.scope,
    softDaily: Boolean(budget.softDaily),
  };
}

export function usageSnapshot() {
  return Object.values(store.ledger.usage);
}

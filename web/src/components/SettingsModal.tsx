import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Brain,
  Check,
  Cpu,
  Download,
  Eye,
  FileUp,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { api } from "@/lib/api";
import { notificationState, requestNotifications } from "@/lib/pwa";
import type { LedgerEvent, LedgerResponse, OllamaModel, ProviderInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";
import { Logo } from "./Logo";

type Tab = "providers" | "preferences" | "health" | "data" | "security";

export function SettingsModal() {
  const open = useApp((s) => s.modal === "settings");
  const setModal = useApp((s) => s.setModal);
  const [tab, setTab] = useState<Tab>("providers");

  useEffect(() => {
    if (open) setTab("providers");
  }, [open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md sm:p-6"
          onClick={() => setModal(null)}
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.99 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            className="glass-deep flex h-[min(84vh,720px)] w-full max-w-[900px] overflow-hidden rounded-2xl"
          >
            <div className="hidden w-[190px] shrink-0 flex-col border-r border-line-2 bg-surface-1 p-3 sm:flex">
              <div className="mb-5 flex items-center gap-2 px-1 pt-1">
                <Logo size={24} />
                <span className="font-display text-[12.5px] font-semibold text-zinc-100">Settings</span>
              </div>
              {(
                [
                  { id: "providers", label: "Providers", icon: KeyRound },
                  { id: "preferences", label: "Preferences", icon: Settings2 },
                  { id: "health", label: "Health & activity", icon: Activity },
                  { id: "security", label: "Security", icon: Lock },
                  { id: "data", label: "Data & privacy", icon: ShieldCheck },
                ] as Array<{ id: Tab; label: string; icon: typeof KeyRound }>
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "mb-0.5 flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11.5px] transition-colors",
                    tab === item.id
                      ? "bg-surface-5 text-zinc-100"
                      : "text-zinc-500 hover:bg-overlay/[3%] hover:text-zinc-300",
                  )}
                >
                  <item.icon size={13} /> {item.label}
                </button>
              ))}
              <div className="mt-auto rounded-lg border border-line-2 bg-surface-1 p-2.5">
                <div className="flex items-center gap-1 text-[9px] uppercase tracking-[0.14em] text-zinc-600">
                  <Lock size={9} /> Local only
                </div>
                <p className="mt-1 text-[9.5px] leading-relaxed text-zinc-600">
                  Keys are sealed with AES-256-GCM on this machine. They are never logged or sent anywhere except your chosen provider.
                </p>
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-2 border-b border-line-2 px-4 py-3">
                <span className="font-display text-[13px] font-medium text-zinc-100">
                  {tab === "providers"
                    ? "Providers"
                    : tab === "preferences"
                      ? "Preferences"
                      : tab === "health"
                        ? "Health & activity"
                        : tab === "security"
                          ? "Security"
                          : "Data & privacy"}
                </span>
                <span className="text-[10px] text-zinc-600">
                  {tab === "providers"
                    ? "free tiers first, paid optional"
                    : tab === "preferences"
                      ? "routing & interface"
                      : tab === "health"
                        ? "provider calls, local only"
                        : tab === "security"
                          ? "passcode lock & rate limits"
                          : "local-first by design"}
                </span>
                <div className="ml-auto flex items-center gap-1 sm:hidden">
                  <button
                    onClick={() =>
                      setTab(
                        tab === "providers"
                          ? "preferences"
                          : tab === "preferences"
                            ? "health"
                            : tab === "health"
                              ? "security"
                              : tab === "security"
                                ? "data"
                                : "providers",
                      )
                    }
                    className="rounded-md border border-overlay/10 px-2 py-1 text-[10px] text-zinc-400"
                  >
                    next tab
                  </button>
                </div>
                <button
                  onClick={() => setModal(null)}
                  className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                  aria-label="Close settings"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="scroll-thin flex-1 overflow-y-auto p-3 sm:p-4">
                {tab === "providers" ? <ProvidersTab /> : null}
                {tab === "preferences" ? <PreferencesTab /> : null}
                {tab === "health" ? <HealthTab /> : null}
                {tab === "security" ? <SecurityTab /> : null}
                {tab === "data" ? <DataTab /> : null}
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function ProvidersTab() {
  const providers = useApp((s) => s.providers);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="mb-1 rounded-xl border border-[#3ddc97]/20 bg-mint/[0.06] px-3 py-2.5 text-[10.5px] leading-relaxed text-mint/80">
        <span className="inline-flex items-center gap-1 font-medium text-emerald-300/90">
          <Sparkles size={10} /> Start with OpenRouter
        </span>{" "}
        — one key unlocks a rotating catalogue of genuinely free models. Add Gemini, Groq, Cerebras,
        SambaNova or NVIDIA for extra daily quota, or run Ollama locally for unlimited offline use.
      </div>
      {providers.map((provider) => (
        <ProviderCard key={provider.id} provider={provider} />
      ))}
    </div>
  );
}

function ProviderCard({ provider }: { provider: ProviderInfo }) {
  const saveKey = useApp((s) => s.saveKey);
  const removeKey = useApp((s) => s.removeKey);
  const testKey = useApp((s) => s.testKey);
  const toast = useApp((s) => s.toast);

  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const isEnv = provider.keySource === "env";
  const isLocal = provider.id === "ollama";

  const save = async () => {
    if (!value.trim()) {
      toast({ title: "Paste a key first", tone: "warn" });
      return;
    }
    setBusy("save");
    const ok = await saveKey(provider.id, value.trim());
    setBusy(null);
    if (ok) {
      setValue("");
      setResult({ ok: true, text: "Connected" });
    }
  };

  const test = async () => {
    setBusy("test");
    const outcome = await testKey(provider.id, value.trim() || undefined);
    setBusy(null);
    setResult({
      ok: outcome.ok,
      text: outcome.ok
        ? `${outcome.modelCount ?? 0} models · ${outcome.latencyMs}ms`
        : outcome.error ?? "Failed",
    });
  };

  return (
    <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
      <div className="flex items-start gap-2.5">
        <ProviderMark provider={provider.id} size="md" muted={!provider.usable} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-medium text-zinc-100">{provider.name}</span>
            {provider.freeTier ? (
              <span className="rounded border border-emerald-400/15 bg-emerald-400/[0.06] px-1 py-px text-[8px] font-medium uppercase tracking-wider text-emerald-300/80">
                free tier
              </span>
            ) : (
              <span className="rounded border border-zinc-500/20 bg-overlay/[3%] px-1 py-px text-[8px] uppercase tracking-wider text-zinc-500">
                paid api
              </span>
            )}
            {provider.usable ? (
              <span className="inline-flex items-center gap-1 text-[9px] text-emerald-300/80">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {isLocal ? "local models found" : "connected"}
              </span>
            ) : null}
            {provider.health && !provider.health.ok ? (
              <span className="inline-flex items-center gap-0.5 text-[9px] text-rose-300/70">
                <AlertTriangle size={8} /> last call failed
              </span>
            ) : null}
            {provider.health?.latencyMs ? (
              <span className="text-[9px] text-zinc-600">{provider.health.latencyMs}ms</span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">{provider.blurb}</p>
        </div>
        <a
          href={provider.keysUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-[9.5px] text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
        >
          get key <ArrowUpRight size={9} />
        </a>
      </div>

      {isLocal ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <code className="flex-1 truncate rounded-lg border border-overlay/6 bg-black/25 px-2 py-1.5 font-mono text-[10px] text-zinc-400">
            {provider.baseUrl}
          </code>
          <button
            onClick={test}
            disabled={busy !== null}
            className="inline-flex items-center gap-1 rounded-lg border border-overlay/10 bg-overlay/[4%] px-2 py-1.5 text-[10px] text-zinc-300 transition hover:bg-overlay/7 disabled:opacity-50"
          >
            {busy === "test" ? <Loader2 size={10} className="animate-spin" /> : <Zap size={10} />}
            Check connection
          </button>
        </div>
      ) : isEnv ? (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-cyan-400/15 bg-cyan-400/[0.04] px-2.5 py-2 text-[10px] text-cyan-200/80">
          <ShieldCheck size={12} />
          Using <code className="font-mono text-cyan-100/90">{provider.id === "github" ? "GITHUB_TOKEN" : `${provider.id.toUpperCase()}_API_KEY`}</code> from the environment.
          <button onClick={test} className="ml-auto rounded border border-overlay/10 px-1.5 py-0.5 text-[9px] text-zinc-300 hover:bg-overlay/5">
            test
          </button>
        </div>
      ) : (
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-overlay/7 bg-black/20 px-2 py-1.5 focus-within:border-violet-400/30">
            <KeyRound size={11} className="shrink-0 text-zinc-600" />
            <input
              type={reveal ? "text" : "password"}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void save();
              }}
              placeholder={provider.configured ? `Saved key ${provider.keyHint ?? ""} — paste to replace` : "Paste API key…"}
              className="w-full bg-transparent font-mono text-[10.5px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
              spellCheck={false}
              autoComplete="off"
            />
            <button
              onClick={() => setReveal((v) => !v)}
              className="shrink-0 text-zinc-600 transition hover:text-zinc-300"
              aria-label={reveal ? "Hide key" : "Show key"}
            >
              {reveal ? <EyeOff size={11} /> : <Eye size={11} />}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={save}
              disabled={busy !== null || !value.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-[10px] font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === "save" ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
              Save
            </button>
            <button
              onClick={test}
              disabled={busy !== null || (!value.trim() && !provider.configured)}
              className="inline-flex items-center gap-1 rounded-lg border border-overlay/10 bg-overlay/[3%] px-2 py-1.5 text-[10px] text-zinc-400 transition hover:text-zinc-100 disabled:opacity-40"
            >
              {busy === "test" ? <Loader2 size={10} className="animate-spin" /> : <Zap size={10} />}
              Test
            </button>
            {provider.configured && provider.keySource === "store" ? (
              <button
                onClick={() => void removeKey(provider.id)}
                className="grid h-6 w-6 place-items-center rounded-md text-zinc-600 transition hover:bg-rose-500/10 hover:text-rose-300"
                title="Remove saved key"
              >
                <Trash2 size={10} />
              </button>
            ) : null}
          </div>
        </div>
      )}

      {result ? (
        <div className={cn("mt-1.5 text-[9.5px]", result.ok ? "text-emerald-300/80" : "text-rose-300/80")}>
          {result.text}
        </div>
      ) : null}
    </div>
  );
}


function eventTone(event: LedgerEvent): { dot: string; label: string } {
  switch (event.type) {
    case "success":
      return { dot: "bg-mint", label: "replied" };
    case "failure":
      return { dot: "bg-rose", label: "failed" };
    case "limit":
      return { dot: "bg-amber", label: "limited" };
    case "clear":
      return { dot: "bg-zinc-500", label: "cleared" };
    default:
      return { dot: "bg-sky", label: "sent" };
  }
}

function HealthTab() {
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.ledger(80));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const failing = data?.providers.filter((p) => p.health && !p.health.ok).length ?? 0;
  const live = data?.providers.filter((p) => p.usable).length ?? 0;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {[
          { label: "Providers live", value: `${live}`, hint: `${data?.providers.length ?? 0} known` },
          { label: "Calls today", value: data ? data.totals.requestsToday.toLocaleString() : "—", hint: "metered scopes" },
          { label: "Tokens today", value: data ? data.totals.tokensToday.toLocaleString() : "—", hint: "reported + estimated" },
          {
            label: "Cooldowns",
            value: data ? `${data.limits.length}` : "—",
            hint: failing ? `${failing} provider error${failing === 1 ? "" : "s"}` : "active limits",
          },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-overlay/7 bg-overlay/[2%] px-2.5 py-2">
            <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-600">{card.label}</div>
            <div className="mt-1 font-display text-[18px] leading-none tabular-nums text-zinc-100">{card.value}</div>
            <div className="mt-1 truncate text-[9px] text-zinc-600">{card.hint}</div>
          </div>
        ))}
      </div>

      {error ? (
        <div className="rounded-xl border border-rose/25 bg-rose/[0.05] px-3 py-2 text-[10.5px] text-rose">{error}</div>
      ) : null}

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11.5px] font-medium text-zinc-200">Provider health</div>
          <button
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1 text-[9.5px] text-zinc-500 transition hover:text-zinc-300 disabled:opacity-50"
          >
            {loading ? <Loader2 size={9} className="animate-spin" /> : null} Refresh
          </button>
        </div>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {data?.providers.map((provider) => {
            const health = provider.health;
            return (
              <div
                key={provider.id}
                className="flex items-center gap-2 rounded-lg border border-overlay/6 px-2 py-1.5"
              >
                <ProviderMark provider={provider.id} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[10.5px] text-zinc-300">{provider.name}</div>
                  <div className="truncate text-[9px] text-zinc-600">
                    {provider.usable ? "ready" : provider.configured ? "configured" : "no key"}
                    {health ? ` · ${new Date(health.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : " · not called yet"}
                    {health?.ok && health.latencyMs ? ` · ${health.latencyMs}ms` : ""}
                    {health && !health.ok && health.error ? ` · ${health.error}` : ""}
                  </div>
                </div>
                <span
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    !health ? "bg-zinc-700" : health.ok ? "bg-mint" : "bg-rose",
                  )}
                  title={!health ? "No calls yet" : health.ok ? "Last call succeeded" : health.error ?? "Last call failed"}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="text-[11.5px] font-medium text-zinc-200">Recent activity</div>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          Requests, replies, failures and cooldown events from this machine. No prompt content is recorded.
        </p>
        <div className="mt-2 flex flex-col gap-0.5">
          {data?.events.length ? (
            data.events.map((event) => {
              const tone = eventTone(event);
              return (
                <div key={event.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[10px]">
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)} />
                  <span className="w-[52px] shrink-0 text-zinc-500">{tone.label}</span>
                  <span className="min-w-0 flex-1 truncate text-zinc-400">
                    {event.modelName ?? event.provider}
                    {event.message ? <span className="text-zinc-600"> — {event.message}</span> : null}
                  </span>
                  {event.latencyMs ? <span className="shrink-0 font-mono text-[9px] text-zinc-600">{event.latencyMs}ms</span> : null}
                  <span className="w-[52px] shrink-0 text-right font-mono text-[9px] tabular-nums text-zinc-600">
                    {new Date(event.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="py-2 text-[10px] text-zinc-600">
              No activity yet. Calls made in Chat, Playground or Builder appear here.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PreferencesTab() {
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const models = useApp((s) => s.models);
  const providers = useApp((s) => s.providers);
  const usable = useMemo(() => new Set(providers.filter((p) => p.usable).map((p) => p.id)), [providers]);
  const sorted = useMemo(
    () =>
      [...models].sort((a, b) => {
        const ua = Number(usable.has(a.provider));
        const ub = Number(usable.has(b.provider));
        if (ua !== ub) return ub - ua;
        if (a.free !== b.free) return Number(b.free) - Number(a.free);
        return b.quality - a.quality;
      }),
    [models, usable],
  );

  const toast = useApp((s) => s.toast);
  const notifyOnDone = useApp((s) => s.notifyOnDone);
  const setNotifyOnDone = useApp((s) => s.setNotifyOnDone);
  const [permission, setPermission] = useState(notificationState);

  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);
  const scale = useApp((s) => s.typeScale);
  const setTypeScale = useApp((s) => s.setTypeScale);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="text-[11.5px] font-medium text-zinc-200">Appearance</div>
        <p className="mt-0.5 text-[10px] text-zinc-500">Ink is the default dark surface; Bone is the light one; Contrast is for glare and long sessions.</p>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {(
            [
              { id: "dark", label: "Ink", swatch: "#08090c", dot: "#5b6cff" },
              { id: "light", label: "Bone", swatch: "#f1f0ea", dot: "#3d4ce0" },
              { id: "contrast", label: "Contrast", swatch: "#000000", dot: "#ffffff" },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              onClick={() => setTheme(preset.id)}
              aria-pressed={theme === preset.id}
              className={cn(
                "rounded-lg border p-1.5 text-left transition",
                theme === preset.id
                  ? "border-violet-400/45 bg-violet-400/[0.08]"
                  : "border-overlay/8 hover:border-overlay/16",
              )}
            >
              <span
                className="flex h-8 items-end justify-between rounded border border-overlay/10 px-1.5 pb-1.5"
                style={{ background: preset.swatch }}
              >
                <span className="h-1 w-5 rounded-full" style={{ background: "rgba(140,140,140,.5)" }} />
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: preset.dot }} />
              </span>
              <span className="mt-1 block text-[10px] font-medium text-zinc-300">{preset.label}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-medium text-zinc-300">Type scale</div>
            <p className="mt-0.5 text-[10px] text-zinc-500">Density of the reading surface.</p>
          </div>
          <div className="seg">
            {(["compact", "regular", "comfortable"] as const).map((value) => (
              <button key={value} data-active={scale === value} onClick={() => setTypeScale(value)}>
                <span className="capitalize">{value}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <LocalModels />

      <Toggle
        title="Auto-failover"
        detail="When a model hits a limit, instantly hand the full thread to the best model with quota left."
        checked={settings.autoRoute}
        onChange={(value) => void updateSettings({ autoRoute: value })}
      />
      <Toggle
        title="Show reasoning traces"
        detail="Display thinking tokens from reasoning models as a collapsible block."
        checked={settings.showReasoning}
        onChange={(value) => void updateSettings({ showReasoning: value })}
      />
      <Toggle
        title="Notify when a reply lands"
        detail={
          permission === "denied"
            ? "Blocked by the browser — allow notifications for this site to turn this on."
            : permission === "unsupported"
              ? "This browser has no system notifications."
              : "Show a system notification when a reply finishes while the tab is in the background."
        }
        checked={notifyOnDone && permission === "granted"}
        icon={<Bell size={12} />}
        onChange={(value) => {
          if (!value) {
            setNotifyOnDone(false);
            return;
          }
          void requestNotifications().then((result) => {
            setPermission(result);
            if (result === "granted") {
              setNotifyOnDone(true);
              toast({ title: "Notifications on", detail: "You'll hear when a background reply lands.", tone: "success" });
            } else {
              setNotifyOnDone(false);
              toast({ title: "Notifications blocked", detail: "Allow them in your browser's site settings.", tone: "warn" });
            }
          });
        }}
      />
      <Toggle
        title="Agent tools"
        detail="Let models use calculator, clock, Wikipedia and web-fetch tools. Adds a few seconds per call."
        checked={settings.toolsEnabled}
        onChange={(value) => void updateSettings({ toolsEnabled: value })}
        icon={<Wrench size={12} />}
      />
      <Toggle
        title="Send with Enter"
        detail="Off means ⌘/Ctrl+Enter sends, Enter adds a newline."
        checked={settings.sendOnEnter}
        onChange={(value) => void updateSettings({ sendOnEnter: value })}
      />
      <Toggle
        title="Reduce motion"
        detail="Calms aurora drift and entrance animations."
        checked={settings.reduceMotion}
        onChange={(value) => void updateSettings({ reduceMotion: value })}
      />

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="text-[11.5px] font-medium text-zinc-200">Default model for new threads</div>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          Threads remember their own model — this is only where a fresh thread starts.
        </p>
        <select
          value={settings.defaultModelKey ?? ""}
          onChange={(event) => void updateSettings({ defaultModelKey: event.target.value || null })}
          className="mt-2 w-full rounded-lg border border-overlay/8 bg-surface-2 px-2 py-2 text-[11px] text-zinc-200 outline-none focus:border-violet-400/40"
        >
          <option value="">Auto — strongest free model with quota</option>
          {sorted.slice(0, 80).map((model) => (
            <option key={model.key} value={model.key} disabled={!usable.has(model.provider) && model.provider !== "ollama"}>
              {model.name} · {model.provider} {model.free ? "· free" : "· paid"}
              {!usable.has(model.provider) ? " · no key" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11.5px] font-medium text-zinc-200">Auto-compact threshold</div>
            <p className="mt-0.5 text-[10px] text-zinc-500">
              Fold older turns into a continuity brief once the thread passes this share of the context window.
            </p>
          </div>
          <span className="rounded-md border border-overlay/8 bg-overlay/[3%] px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
            {Math.round(settings.compactAt * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={45}
          max={95}
          step={1}
          value={Math.round(settings.compactAt * 100)}
          onChange={(event) => void updateSettings({ compactAt: Number(event.target.value) / 100 })}
          className="mt-3 w-full"
          style={{ "--value": `${((settings.compactAt * 100 - 45) / 50) * 100}%` } as React.CSSProperties}
        />
        <div className="mt-1 flex justify-between text-[8.5px] text-zinc-600">
          <span>45% — compact early</span>
          <span>95% — ride the edge</span>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-violet-400/15 bg-violet-400/[0.03] p-3 text-[10px] leading-relaxed text-zinc-400">
        <Brain size={13} className="mt-0.5 shrink-0 text-violet-300" />
        <span>
          Compaction uses a fast free model to write a structured brief of the thread — goals, facts, decisions,
          open threads. Every subsequent model receives it, so switching never loses the plot.
        </span>
      </div>
    </div>
  );
}

function SecurityTab() {
  const securityEnabled = useApp((s) => s.securityEnabled);
  const rateLimitPerMinute = useApp((s) => s.rateLimitPerMinute);
  const refreshSecurity = useApp((s) => s.refreshSecurity);
  const lockApp = useApp((s) => s.lockApp);
  const toast = useApp((s) => s.toast);
  const [passcode, setPasscode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [rate, setRate] = useState(String(rateLimitPerMinute || 600));

  useEffect(() => {
    void refreshSecurity();
  }, [refreshSecurity]);

  useEffect(() => {
    setRate(String(rateLimitPerMinute || 600));
  }, [rateLimitPerMinute]);

  const enable = async () => {
    if (passcode.length < 4) {
      toast({ title: "Passcode too short", detail: "Use at least 4 characters.", tone: "warn" });
      return;
    }
    if (passcode !== confirm) {
      toast({ title: "Passcodes do not match", tone: "warn" });
      return;
    }
    setBusy("setup");
    try {
      await api.securitySetup(passcode, current || undefined);
      setPasscode("");
      setConfirm("");
      setCurrent("");
      await refreshSecurity();
      toast({
        title: securityEnabled ? "Passcode changed" : "Passcode lock enabled",
        detail: "Other sessions were signed out. Your current browser stays unlocked for 12 hours.",
        tone: "success",
      });
    } catch (error) {
      toast({ title: "Could not update passcode", detail: (error as Error).message, tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const disable = async () => {
    setBusy("disable");
    try {
      await api.securityDisable(current || undefined);
      setCurrent("");
      await refreshSecurity();
      toast({ title: "Passcode lock disabled", detail: "The API is open again on this machine.", tone: "success" });
    } catch (error) {
      toast({ title: "Could not disable lock", detail: (error as Error).message, tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const saveRate = async () => {
    const parsed = Number(rate);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast({ title: "Enter a valid rate limit", detail: "Use 0 to disable or a number of requests per minute.", tone: "warn" });
      return;
    }
    setBusy("rate");
    try {
      const result = await api.securityConfig(parsed);
      await refreshSecurity();
      toast({
        title: "Rate limit saved",
        detail: result.rateLimitPerMinute
          ? `${result.rateLimitPerMinute} requests per minute per client`
          : "Local API rate limiting is off",
        tone: "success",
      });
    } catch (error) {
      toast({ title: "Could not save rate limit", detail: (error as Error).message, tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        className={cn(
          "rounded-xl border px-3 py-2.5 text-[10.5px] leading-relaxed",
          securityEnabled
            ? "border-mint/20 bg-mint/[0.06] text-mint/80"
            : "border-line bg-overlay/[2%] text-zinc-500",
        )}
      >
        {securityEnabled
          ? "Passcode lock is on. Every API route except health and unlock requires a signed session cookie."
          : "Passcode lock is off. Enable one to require a passcode before the app can reach threads, keys or settings."}
      </div>

      <section className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-overlay/7 bg-overlay/[3%] text-cyan-300/80">
            <Lock size={12} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] font-medium text-zinc-200">
              {securityEnabled ? "Change or disable passcode" : "Set a passcode"}
            </div>
            <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">
              Stored as a salted scrypt hash in <code className="text-zinc-400">data/security.json</code>; never sent
              anywhere. Five wrong attempts pause sign-in for five minutes.
            </p>
          </div>
          {securityEnabled ? (
            <button
              onClick={() => void lockApp()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-bone px-2.5 py-1.5 text-[10.5px] font-medium text-on-bone transition hover:bg-paper"
            >
              <Lock size={10} /> Lock now
            </button>
          ) : null}
        </div>

        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {securityEnabled ? (
            <input
              type="password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              placeholder="Current passcode"
              autoComplete="current-password"
              className="h-8 rounded-lg border border-line bg-surface-2 px-2 text-[10.5px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
            />
          ) : null}
          <input
            type="password"
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            placeholder={securityEnabled ? "New passcode (4+ chars)" : "Passcode (4+ chars)"}
            autoComplete="new-password"
            maxLength={128}
            className="h-8 rounded-lg border border-line bg-surface-2 px-2 text-[10.5px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
          />
          <input
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="Confirm passcode"
            autoComplete="new-password"
            maxLength={128}
            className="h-8 rounded-lg border border-line bg-surface-2 px-2 text-[10.5px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => void enable()}
            disabled={!passcode || !confirm || Boolean(busy)}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-bone px-2.5 text-[10.5px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-40"
          >
            {busy === "setup" ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
            {securityEnabled ? "Update passcode" : "Enable passcode"}
          </button>
          {securityEnabled ? (
            <button
              onClick={() => void disable()}
              disabled={Boolean(busy)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose/25 px-2.5 text-[10.5px] text-rose transition hover:bg-rose/[0.08] disabled:opacity-40"
            >
              {busy === "disable" ? <Loader2 size={10} className="animate-spin" /> : <Trash2 size={10} />}
              Disable lock
            </button>
          ) : null}
          <span className="ml-auto text-[9px] text-mute-2/70">Sessions last 12 hours</span>
        </div>
      </section>

      <section className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-overlay/7 bg-overlay/[3%] text-cyan-300/80">
            <ShieldCheck size={12} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] font-medium text-zinc-200">API rate limit</div>
            <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">
              Per-client request budget over a 60 second window. Responses include{" "}
              <code className="text-zinc-400">X-RateLimit-*</code>; over-budget calls get 429 with{" "}
              <code className="text-zinc-400">Retry-After</code>. Set 0 to disable.
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <input
            type="number"
            min={0}
            max={100000}
            step={30}
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            aria-label="Requests per minute"
            className="h-8 w-28 rounded-lg border border-line bg-surface-2 px-2 text-[10.5px] tabular-nums text-bone outline-none focus:border-brand/40"
          />
          <span className="text-[10px] text-mute-2">requests / minute</span>
          <button
            onClick={() => void saveRate()}
            disabled={Boolean(busy)}
            className="ml-auto inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface-3 px-2.5 text-[10.5px] text-zinc-300 transition hover:text-bone disabled:opacity-40"
          >
            {busy === "rate" ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
            Save limit
          </button>
        </div>
        <p className="mt-1.5 text-[9px] text-mute-2/70">
          Values are clamped between 30 and 100,000; 0 turns the budget off.
        </p>
      </section>
    </div>
  );
}

function DataTab() {
  const conversation = useApp((s) => s.conversation);
  const conversations = useApp((s) => s.conversations);
  const models = useApp((s) => s.models);
  const limits = useApp((s) => s.limits);
  const compactThread = useApp((s) => s.compactThread);
  const refreshMeta = useApp((s) => s.refreshMeta);
  const toast = useApp((s) => s.toast);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const clearBrief = useApp((s) => s.clearBrief);
  const clearLimit = useApp((s) => s.clearLimit);
  const deleteConversation = useApp((s) => s.deleteConversation);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const exportThread = () => {
    if (!conversation) return;
    const lines = [`# ${conversation.title}`, "", `_Exported from Constellation · ${new Date().toLocaleString()}_`, ""];
    if (conversation.brief) lines.push(`> **Continuity brief:** ${conversation.brief.replace(/\n/g, "\n> ")}`, "");
    for (const message of conversation.messages) {
      const label = message.role === "user" ? "You" : `Assistant${message.modelKey ? ` (${message.modelKey})` : ""}`;
      lines.push(`## ${label}`, "", message.content, "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${conversation.title.replace(/[^\w\- ]+/g, "").slice(0, 60) || "thread"}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportLibrary = async () => {
    setExporting(true);
    try {
      const backup = await api.exportData();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `constellation-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast({
        title: "Library backup downloaded",
        detail: `${backup.conversations.length} threads · keys are never included`,
        tone: "success",
      });
    } catch (error) {
      toast({ title: "Backup failed", detail: (error as Error).message, tone: "error" });
    } finally {
      setExporting(false);
    }
  };

  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      const isMarkdown = /\.(md|markdown|txt)$/i.test(file.name);
      let payload: { conversations?: unknown[]; conversation?: unknown; markdown?: string };
      if (isMarkdown) {
        payload = { markdown: text };
      } else {
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error("That file is not valid JSON. Import a .json backup or a .md transcript.");
        }
        if (Array.isArray(parsed)) payload = { conversations: parsed };
        else if (parsed && typeof parsed === "object") {
          const record = parsed as Record<string, unknown>;
          if (Array.isArray(record.conversations)) payload = { conversations: record.conversations };
          else if (record.conversation) payload = { conversation: record.conversation };
          else if (record.messages) payload = { conversation: record };
          else throw new Error("No conversations found in that backup.");
        } else {
          throw new Error("Unrecognised backup file.");
        }
      }
      const result = await api.importData(payload);
      await refreshMeta();
      toast({
        title: `Imported ${result.imported} thread${result.imported === 1 ? "" : "s"}`,
        detail: result.skipped ? `${result.skipped} skipped` : "They are in your library now.",
        tone: "success",
      });
    } catch (error) {
      toast({ title: "Import failed", detail: (error as Error).message, tone: "error" });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Threads", value: conversations.length },
          { label: "Models", value: models.length },
          { label: "Free", value: models.filter((m) => m.free).length },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-overlay/6 bg-overlay/[2%] p-3">
            <div className="font-display text-[18px] font-semibold text-zinc-100">{stat.value}</div>
            <div className="text-[9px] uppercase tracking-[0.14em] text-zinc-600">{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-200">
          <ShieldCheck size={12} className="text-emerald-300" /> Privacy model
        </div>
        <ul className="mt-1.5 space-y-1 text-[10px] leading-relaxed text-zinc-500">
          <li>• API keys are encrypted at rest with AES-256-GCM using a per-install machine key.</li>
          <li>• Conversations live in a local JSON store under <code className="text-zinc-400">./data</code>.</li>
          <li>• Prompts go only to the provider currently generating — never to a Constellation server.</li>
          <li>• No telemetry, no accounts, no cloud sync.</li>
        </ul>
      </div>

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="text-[11.5px] font-medium text-zinc-200">Backup &amp; import</div>
        <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">
          Download every thread as a JSON backup (API keys are never included), or import a Constellation
          backup, a bare array of threads, or Markdown transcripts with <code className="text-zinc-400">## You</code> /{" "}
          <code className="text-zinc-400">## Assistant</code> headings.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => void exportLibrary()}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 bg-overlay/[3%] px-2.5 py-1.5 text-[10px] text-zinc-300 transition hover:bg-overlay/6 disabled:opacity-50"
          >
            <Download size={10} /> {exporting ? "Preparing…" : "Download backup"}
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={importing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-bone px-2.5 py-1.5 text-[10px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-50"
          >
            <FileUp size={10} /> {importing ? "Importing…" : "Import file"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
            }}
            aria-label="Import backup or transcript file"
          />
          <span className="text-[9px] text-zinc-600">JSON or Markdown · up to 250 threads at once</span>
        </div>
      </div>

      {conversation ? (
        <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
          <div className="text-[11.5px] font-medium text-zinc-200">Current thread</div>
          <p className="mt-0.5 truncate text-[10px] text-zinc-500">
            {conversation.title} · {conversation.messages.length} messages
            {conversation.brief ? ` · brief covers ${conversation.compactedUpTo ?? 0} turns` : ""}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              onClick={exportThread}
              className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 bg-overlay/[3%] px-2.5 py-1.5 text-[10px] text-zinc-300 transition hover:bg-overlay/6"
            >
              <Download size={10} /> Export Markdown
            </button>
            <button
              onClick={() => void compactThread()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 bg-overlay/[3%] px-2.5 py-1.5 text-[10px] text-zinc-300 transition hover:bg-overlay/6"
            >
              <Sparkles size={10} /> Compact memory
            </button>
            {conversation.brief ? (
              <button
                onClick={() => void clearBrief()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 bg-overlay/[3%] px-2.5 py-1.5 text-[10px] text-zinc-300 transition hover:bg-overlay/6"
              >
                <X size={10} /> Drop brief
              </button>
            ) : null}
            <button
              onClick={() => {
                if (confirmDelete) {
                  void deleteConversation(conversation.id);
                  setConfirmDelete(false);
                } else {
                  setConfirmDelete(true);
                  setTimeout(() => setConfirmDelete(false), 2500);
                }
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] transition",
                confirmDelete
                  ? "border-rose-400/40 bg-rose-500/10 text-rose-200"
                  : "border-overlay/10 bg-overlay/[3%] text-zinc-400 hover:border-rose-400/25 hover:text-rose-300",
              )}
            >
              <Trash2 size={10} /> {confirmDelete ? "Click to confirm" : "Delete thread"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
        <div className="text-[11.5px] font-medium text-zinc-200">Cooldowns</div>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          Clear local cooldowns if you know a provider's quota has reset early (for example after adding credits).
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {limits.length === 0 ? (
            <span className="text-[10px] text-emerald-300/70">No active cooldowns.</span>
          ) : (
            limits.map((limit) => (
              <button
                key={limit.key}
                onClick={() => void clearLimit(limit.key)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-2 py-1 text-[9.5px] text-amber-200/80 transition hover:bg-amber-400/[0.09]"
                title={limit.message}
              >
                <X size={9} /> {limit.accountWide ? `${limit.provider} acct` : limit.model.split("/").pop()}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="rounded-xl border border-overlay/5 bg-overlay/[1.5%] p-3 text-[9.5px] leading-relaxed text-zinc-600">
        <div className="flex items-center gap-1 text-zinc-500">
          <Lock size={9} /> Local server
        </div>
        <p className="mt-1">
          Constellation runs entirely on this machine. Back up the <code>./data</code> folder to keep your threads and
          encrypted keys; delete it to reset everything. Free-tier quotas are estimates, refined by provider headers on
          every call.
        </p>
      </div>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return "—";
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

function LocalModels() {
  const refreshMeta = useApp((s) => s.refreshMeta);
  const toast = useApp((s) => s.toast);
  const [data, setData] = useState<{ baseUrl: string; reachable: boolean; models: OllamaModel[] } | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ status: string; completed: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.ollamaModels());
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pull = () => {
    const target = name.trim();
    if (!target || busy) return;
    setError(null);
    setBusy(target);
    setProgress(null);
    void api.pullOllama(target, {
      onEvent: (event) => {
        if (event.type === "progress") {
          setProgress({
            status: event.status ?? "pulling",
            completed: event.completed ?? 0,
            total: event.total ?? 0,
          });
        }
        if (event.type === "error") {
          setError(event.message ?? "Pull failed");
          setBusy(null);
        }
        if (event.type === "done") {
          setBusy(null);
          setProgress(null);
          setName("");
          toast({ title: "Model ready", detail: target, tone: "success" });
          void load();
          void refreshMeta();
        }
      },
      onError: (err) => {
        setError(err.message);
        setBusy(null);
      },
    });
  };

  const remove = (model: string) => {
    if (busy) return;
    setBusy(model);
    setError(null);
    void api
      .deleteOllama(model)
      .then(() => {
        toast({ title: "Model removed", detail: model, tone: "success" });
        void load();
        void refreshMeta();
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(null));
  };

  const pct = progress && progress.total ? Math.round((progress.completed / progress.total) * 100) : null;

  return (
    <div className="rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-200">
          <Cpu size={12} /> Local models
        </div>
        <button onClick={() => void load()} className="text-[9.5px] text-zinc-500 transition hover:text-zinc-300">
          Refresh
        </button>
      </div>
      <p className="mt-0.5 text-[10px] text-zinc-500">
        {data
          ? data.reachable
            ? `Ollama at ${data.baseUrl}`
            : `Ollama is not reachable at ${data.baseUrl}`
          : "Checking Ollama…"}
      </p>

      <div className="mt-2 flex gap-1.5">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") pull();
          }}
          placeholder="qwen2.5:3b — pull a new model"
          className="w-full rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[10.5px] text-zinc-200 placeholder:text-zinc-600 focus:border-overlay/20 focus:outline-none"
        />
        <button
          onClick={pull}
          disabled={!name.trim() || Boolean(busy)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10px] text-zinc-300 transition hover:text-bone disabled:opacity-40"
        >
          {busy ? <Loader2 size={10} className="animate-spin" /> : <Download size={10} />}
          Pull
        </button>
      </div>

      {progress ? (
        <div className="mt-2">
          <div className="flex justify-between text-[9px] text-zinc-500">
            <span className="truncate">{progress.status}</span>
            {pct !== null ? <span>{pct}%</span> : null}
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-overlay/10">
            <div className="h-full bg-brand transition-all" style={{ width: `${pct ?? 15}%` }} />
          </div>
        </div>
      ) : null}

      {error ? <div className="mt-2 text-[10px] text-rose">{error}</div> : null}

      <div className="mt-2 flex flex-col gap-1">
        {data?.models.map((model) => (
          <div
            key={model.name}
            className="flex items-center gap-2 rounded-lg border border-overlay/6 px-2 py-1.5"
          >
            <HardDrive size={11} className="shrink-0 text-zinc-600" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-mono text-[10px] text-zinc-300">{model.name}</div>
              <div
                className="text-[9px] text-zinc-600"
                title={
                  model.contextLength
                    ? `Model supports ${Math.round(model.contextLength / 1024)}k; this app runs it at ${Math.min(
                        Math.round(model.contextLength / 1024),
                        32,
                      )}k`
                    : undefined
                }
              >
                {model.parameters} · {model.quantization} ·{" "}
                {model.contextLength
                  ? `${Math.min(Math.round(model.contextLength / 1024), 32)}k ctx`
                  : "ctx unknown"}{" "}
                · {formatBytes(model.size)}
              </div>
            </div>
            <button
              onClick={() => remove(model.name)}
              disabled={Boolean(busy)}
              className="grid h-6 w-6 place-items-center rounded text-zinc-600 transition hover:text-rose disabled:opacity-40"
              title={`Delete ${model.name}`}
            >
              {busy === model.name ? <Loader2 size={10} className="animate-spin" /> : <Trash2 size={10} />}
            </button>
          </div>
        ))}
        {data?.reachable && data.models.length === 0 ? (
          <div className="text-[10px] text-zinc-600">No models pulled yet.</div>
        ) : null}
      </div>
      <p className="mt-2 text-[9px] leading-relaxed text-zinc-600">
        Models run on this machine. Pulling downloads weights from ollama.com; conversations stay local.
      </p>
    </div>
  );
}

function Toggle({
  title,
  detail,
  checked,
  onChange,
  icon,
}: {
  title: string;
  detail: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-overlay/7 bg-overlay/[2%] p-3">
      {icon ? (
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-overlay/7 bg-overlay/[3%] text-cyan-300/80">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-medium text-zinc-200">{title}</div>
        <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">{detail}</p>
      </div>
      <button className="switch" data-on={checked} onClick={() => onChange(!checked)} aria-label={title}>
        <span />
      </button>
    </div>
  );
}

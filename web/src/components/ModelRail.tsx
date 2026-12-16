import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  Clock3,
  Gauge,
  KeyRound,
  Layers,
  RefreshCw,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { api } from "@/lib/api";
import { cn, formatTokens, resetClock } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";
import { Countdown, CountdownRing } from "./Countdown";

const WINDOW_MS: Record<string, number> = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  unknown: 3_600_000,
};

export function ModelRail() {
  const railOpen = useApp((s) => s.railOpen);
  const conversation = useApp((s) => s.conversation);
  const context = useApp((s) => s.context);
  const recommendations = useApp((s) => s.recommendations);
  const recommendationsAll = recommendations;
  const limits = useApp((s) => s.limits);
  const models = useApp((s) => s.models);
  const providers = useApp((s) => s.providers);
  const selectModel = useApp((s) => s.selectModel);
  const clearLimit = useApp((s) => s.clearLimit);
  const compactThread = useApp((s) => s.compactThread);
  const setModal = useApp((s) => s.setModal);
  const refreshMeta = useApp((s) => s.refreshMeta);
  const toast = useApp((s) => s.toast);
  const settings = useApp((s) => s.settings);

  const [refreshing, setRefreshing] = useState(false);

  const currentKey = conversation?.modelKey ?? settings.defaultModelKey;
  const current = models.find((m) => m.key === currentKey);
  const top = recommendations[0];
  const rest = recommendations.slice(1, 3);
  const visibleLimits = limits.slice(0, 5);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const result = await api.refreshModels();
      await refreshMeta();
      toast({
        title: "Catalogue refreshed",
        detail: result.error ? result.error : "Live model lists pulled from every connected provider.",
        tone: result.error ? "warn" : "success",
      });
    } catch (error) {
      toast({ title: "Refresh failed", detail: (error as Error).message, tone: "error" });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <AnimatePresence initial={false}>
      {railOpen ? (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 304, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-20 hidden shrink-0 overflow-hidden border-l border-line-2 bg-surface-1 xl:block"
        >
          <div className="scroll-thin flex h-full w-[304px] flex-col gap-3 overflow-y-auto p-3">
            <div className="flex items-center justify-between px-0.5 pt-0.5">
              <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-500">
                <Gauge size={11} className="text-violet-300" />
                Live routing
              </span>
              <button
                onClick={refresh}
                className="grid h-6 w-6 place-items-center rounded-md text-zinc-600 transition hover:bg-overlay/5 hover:text-zinc-200"
                title="Refresh model catalogues"
              >
                <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
              </button>
            </div>

            {/* Recommended */}
            <div className="overflow-hidden rounded-xl border border-line-2 bg-surface-2">
              <div className="flex items-center justify-between px-3 pt-2.5">
                <span className="inline-flex items-center gap-1 text-[9.5px] uppercase tracking-[0.14em] text-violet-300/70">
                  <Sparkles size={9} /> Recommended now
                </span>
                {current?.limit ? <Countdown until={current.limit.resetAt} className="text-[9px] text-amber-300/80" /> : null}
              </div>

              {top ? (
                <div className="p-3 pt-2">
                  <div className="flex items-start gap-2.5">
                    <ProviderMark provider={top.model.provider} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-zinc-100">{top.model.name}</div>
                      <div className="text-[9.5px] text-zinc-500">
                        {top.model.provider} · {formatTokens(top.model.contextWindow)} ctx
                      </div>
                    </div>
                    <ScoreRing score={top.score} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {top.reasons.slice(0, 3).map((reason) => (
                      <span
                        key={reason}
                        className="rounded border border-overlay/7 bg-overlay/[3%] px-1.5 py-0.5 text-[9px] text-zinc-400"
                      >
                        {reason}
                      </span>
                    ))}
                  </div>
                  <button
                    onClick={() => void selectModel(top.model.key)}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand py-1.5 text-[10.5px] font-semibold text-white transition-colors hover:bg-brand-hover"
                  >
                    Switch to {top.model.name.split(" ").slice(0, 2).join(" ")}
                    <ArrowUpRight size={11} />
                  </button>

                  {rest.length ? (
                    <div className="mt-2 flex flex-col gap-0.5 border-t border-overlay/6 pt-1.5">
                      {rest.map((rec) => (
                        <button
                          key={rec.model.key}
                          onClick={() => void selectModel(rec.model.key)}
                          className="flex items-center gap-1.5 rounded-md px-1 py-1 text-left transition hover:bg-overlay/[4%]"
                        >
                          <ProviderMark provider={rec.model.provider} size="xs" muted />
                          <span className="min-w-0 flex-1 truncate text-[10px] text-zinc-400">{rec.model.name}</span>
                          <span className="text-[9px] tabular-nums text-zinc-600">{rec.reasons[0]}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="px-3 pb-3 pt-1.5">
                  <p className="text-[10.5px] leading-relaxed text-zinc-500">
                    {providers.some((p) => p.usable)
                      ? conversation
                        ? "No alternatives with quota left right now. Add another key to widen the pool."
                        : "Start a thread and Constellation will rank the best model for it."
                      : "No keys connected yet. Add one and Constellation ranks live alternatives for every thread."}
                  </p>
                  {!providers.some((p) => p.usable) ? (
                    <button
                      onClick={() => setModal("settings")}
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-line-2 bg-surface-3 py-1.5 text-[10px] font-medium text-brand-soft transition-colors hover:bg-surface-5"
                    >
                      <KeyRound size={10} /> Connect a free provider
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            {/* Context */}
            {conversation ? (
              <div className="rounded-xl border border-overlay/6 bg-overlay/[2%] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">Thread context</span>
                  <span className="text-[9.5px] tabular-nums text-zinc-500">
                    {context ? `${Math.round(context.pct * 100)}%` : "—"}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-overlay/15">
                  <motion.div
                    className="h-full rounded-full"
                    style={{
                      background:
                        (context?.pct ?? 0) > 0.85
                          ? "#ff6b81"
                          : (context?.pct ?? 0) > 0.65
                            ? "#f2b34c"
                            : "#5b6cff",
                    }}
                    animate={{ width: `${Math.min(100, (context?.pct ?? 0) * 100)}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[9.5px] text-zinc-600">
                  <span className="tabular-nums">
                    {context ? `${formatTokens(context.tokens)} / ${formatTokens(context.limit)}` : "—"}
                  </span>
                  {context?.compacted ? (
                    <span className="inline-flex items-center gap-1 text-cyan-400/80">
                      <Check size={9} /> brief active
                    </span>
                  ) : null}
                </div>
                <button
                  onClick={() => void compactThread()}
                  disabled={!conversation.messages.length}
                  className="mt-2 w-full rounded-lg border border-overlay/7 bg-overlay/[2%] py-1.5 text-[10px] text-zinc-400 transition hover:border-cyan-400/25 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Compact memory
                </button>
              </div>
            ) : null}

            {/* Limits */}
            <div className="rounded-xl border border-overlay/6 bg-overlay/[2%] p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                  <Clock3 size={9} /> Cooldowns
                </span>
                <span className="text-[9px] tabular-nums text-zinc-600">{visibleLimits.length}</span>
              </div>
              {visibleLimits.length === 0 ? (
                <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-emerald-300/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  All providers have quota
                </div>
              ) : (
                <div className="mt-2 flex flex-col gap-1.5">
                  {visibleLimits.map((limit) => {
                    const model = models.find((m) => m.key === limit.key);
                    const providerName = limit.provider;
                    const alternative = recommendationsAll.find((r) => !limits.some((l) => l.key === r.model.key))?.model;
                    return (
                      <div key={limit.key} className="rounded-lg border border-amber-400/10 bg-amber-400/[0.03] p-2">
                        <div className="flex items-center gap-1.5">
                          <ProviderMark provider={limit.provider} size="xs" />
                          <span className="min-w-0 flex-1 truncate text-[10px] text-zinc-300">
                            {limit.accountWide ? `${providerName} free tier` : model?.name ?? limit.model}
                          </span>
                          <CountdownRing until={limit.resetAt} windowMs={WINDOW_MS[limit.window] ?? 3_600_000} />
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-[9px] text-zinc-600">
                          <span>
                            resets in <Countdown until={limit.resetAt} className="text-amber-300/80" />
                          </span>
                          <span className="opacity-40">·</span>
                          <span className="truncate">{resetClock(limit.resetAt)}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1">
                          {alternative ? (
                            <button
                              onClick={() => void selectModel(alternative.key)}
                              className="min-w-0 flex-1 truncate rounded border border-overlay/7 bg-overlay/[3%] px-1.5 py-0.5 text-left text-[9px] text-zinc-400 transition hover:border-violet-400/25 hover:text-violet-200"
                              title={`Switch to ${alternative.name}`}
                            >
                              → {alternative.name}
                            </button>
                          ) : (
                            <span className="flex-1 text-[9px] text-zinc-600">No alternative free</span>
                          )}
                          <button
                            onClick={() => void clearLimit(limit.key)}
                            className="grid h-5 w-5 shrink-0 place-items-center rounded text-zinc-600 transition hover:bg-overlay/5 hover:text-rose-300"
                            title="Dismiss this cooldown"
                          >
                            <X size={9} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Wallet / budgets */}
            <div className="rounded-xl border border-overlay/6 bg-overlay/[2%] p-3">
              <div className="flex items-center gap-1 text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                <Wallet size={9} /> Today's free budget
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {models
                  .filter((m) => m.free && m.budget?.rpd && m.provider !== "ollama")
                  .sort((a, b) => (b.budget?.usedToday ?? 0) - (a.budget?.usedToday ?? 0))
                  .slice(0, 4)
                  .map((m) => {
                    const used = m.budget?.usedToday ?? 0;
                    const total = m.budget?.rpd ?? 1;
                    const pct = Math.min(1, used / total);
                    return (
                      <div key={m.key}>
                        <div className="flex items-center justify-between gap-2 text-[9px]">
                          <span className="min-w-0 truncate text-zinc-500">{m.name}</span>
                          <span className="shrink-0 tabular-nums text-zinc-600">
                            {used}/{total}
                          </span>
                        </div>
                        <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-overlay/10">
                          <div
                            className={cn("h-full rounded-full", pct > 0.85 ? "bg-rose" : "bg-brand")}
                            style={{ width: `${Math.max(2, pct * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                {!models.some((m) => m.free && m.budget?.rpd) ? (
                  <div className="text-[10px] text-zinc-600">Connect a free-tier provider to see daily budgets.</div>
                ) : null}
              </div>
            </div>

            {/* Providers */}
            <div className="rounded-xl border border-overlay/6 bg-overlay/[2%] p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                  <Layers size={9} /> Providers
                </span>
                <button
                  onClick={() => setModal("settings")}
                  className="text-[9px] text-zinc-500 underline-offset-2 hover:text-zinc-200 hover:underline"
                >
                  manage
                </button>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {providers.map((provider) => (
                  <button
                    key={provider.id}
                    onClick={() => setModal("settings")}
                    title={`${provider.name} — ${provider.usable ? "connected" : "no key"}`}
                    className="group relative flex flex-col items-center gap-1 rounded-lg border border-overlay/5 bg-overlay/[2%] py-1.5 transition hover:border-overlay/12"
                  >
                    <ProviderMark provider={provider.id} size="xs" muted={!provider.usable} />
                    <span className="max-w-full truncate px-0.5 text-[8px] text-zinc-600">
                      {provider.name.split(" ")[0]}
                    </span>
                    <span
                      className={cn(
                        "absolute right-1 top-1 h-1 w-1 rounded-full",
                        provider.usable ? "bg-emerald-400" : provider.id === "ollama" ? "bg-zinc-600" : "bg-zinc-700",
                      )}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="pb-1 text-center text-[8.5px] leading-relaxed text-zinc-700">
              Quotas are estimates from provider free tiers,
              <br />
              refined by live 429 headers. Resets follow the provider's clock.
            </div>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

function ScoreRing({ score }: { score: number }) {
  const size = 30;
  const stroke = 2.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = Math.max(0, Math.min(1, score / 100));
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#5b6cff"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value)}
        />
      </svg>
      <span className="absolute text-[8px] font-semibold text-brand-soft">{Math.round(score)}</span>
    </span>
  );
}

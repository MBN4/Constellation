import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  Cpu,
  Eye,
  KeyRound,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { api } from "@/lib/api";
import type { ModelInfo } from "@/lib/types";
import { cn, familyLabel, formatTokens } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";
import { Countdown } from "./Countdown";
import { Logo } from "./Logo";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "free", label: "Free" },
  { id: "ready", label: "Ready now" },
  { id: "vision", label: "Vision" },
  { id: "tools", label: "Tools" },
  { id: "reasoning", label: "Reasoning" },
  { id: "fast", label: "Fast" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

export function ModelPicker() {
  const open = useApp((s) => s.modal === "models");
  const setModal = useApp((s) => s.setModal);
  const models = useApp((s) => s.models);
  const providers = useApp((s) => s.providers);
  const conversation = useApp((s) => s.conversation);
  const settings = useApp((s) => s.settings);
  const recommendations = useApp((s) => s.recommendations);
  const selectModel = useApp((s) => s.selectModel);
  const refreshMeta = useApp((s) => s.refreshMeta);
  const toast = useApp((s) => s.toast);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [refreshing, setRefreshing] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const currentKey = conversation?.modelKey ?? settings.defaultModelKey;
  const usableIds = useMemo(() => new Set<string>(providers.filter((p) => p.usable).map((p) => p.id as string)), [providers]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models
      .filter((model) => {
        if (q) {
          const hay = `${model.name} ${model.id} ${model.provider} ${model.family}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        switch (filter) {
          case "free":
            return model.free;
          case "ready":
            return usableIds.has(model.provider) && !model.limit;
          case "vision":
            return model.input.includes("image");
          case "tools":
            return model.tools;
          case "reasoning":
            return model.reasoning;
          case "fast":
            return model.speed >= 90;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        const usableDiff = Number(usableIds.has(b.provider)) - Number(usableIds.has(a.provider));
        if (usableDiff) return usableDiff;
        const limitDiff = Number(Boolean(a.limit)) - Number(Boolean(b.limit));
        if (limitDiff) return limitDiff;
        return b.quality - a.quality;
      });
  }, [models, usableIds, query, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, ModelInfo[]>();
    for (const model of visible) {
      const list = map.get(model.provider) ?? [];
      list.push(model);
      map.set(model.provider, list);
    }
    return [...map.entries()].sort((a, b) => {
      const aUsable = usableIds.has(a[0]) ? 1 : 0;
      const bUsable = usableIds.has(b[0]) ? 1 : 0;
      if (aUsable !== bUsable) return bUsable - aUsable;
      const aFree = a[1].some((m) => m.free) ? 1 : 0;
      const bFree = b[1].some((m) => m.free) ? 1 : 0;
      if (aFree !== bFree) return bFree - aFree;
      const aQuality = Math.max(...a[1].map((m) => m.quality));
      const bQuality = Math.max(...b[1].map((m) => m.quality));
      return bQuality - aQuality;
    });
  }, [visible, usableIds]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await api.refreshModels();
      await refreshMeta();
      toast({ title: "Catalogues refreshed", detail: "Free model lists pulled live.", tone: "success" });
    } finally {
      setRefreshing(false);
    }
  };

  const choose = async (model: ModelInfo) => {
    if (!usableIds.has(model.provider)) {
      setModal("settings");
      toast({
        title: `${model.provider} needs a key`,
        detail: "Paste a key in Settings to unlock this model.",
        tone: "warn",
      });
      return;
    }
    await selectModel(model.key);
    setModal(null);
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/75 px-3 py-[5vh] backdrop-blur-md sm:px-6"
          onClick={() => setModal(null)}
        >
          <motion.div
            initial={{ opacity: 0, y: 26, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            onClick={(event) => event.stopPropagation()}
            className="glass-deep flex max-h-[86vh] w-full max-w-[790px] flex-col overflow-hidden rounded-2xl"
          >
            <div className="flex items-start gap-3 border-b border-line-2 p-4">
              <Logo size={36} />
              <div className="min-w-0 flex-1">
                <div className="font-display text-[15px] font-semibold tracking-[-0.01em] text-zinc-100">
                  Model constellation
                </div>
                <div className="text-[10.5px] text-zinc-500">
                  {models.length} models · {models.filter((m) => m.free).length} free ·{" "}
                  {providers.filter((p) => p.usable).length} providers live
                </div>
              </div>
              <button
                onClick={refresh}
                className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                title="Refresh catalogues"
              >
                <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
              </button>
              <button
                onClick={() => setModal(null)}
                className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            <div className="border-b border-line-2 p-3">
              <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-1 px-2.5 py-2 transition-colors focus-within:border-brand/45">
                <Search size={13} className="shrink-0 text-zinc-500" />
                <input
                  ref={searchRef}
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search models, labs, families…"
                  className="w-full bg-transparent text-[12.5px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
                />
                {query ? (
                  <button onClick={() => setQuery("")} className="text-zinc-500 hover:text-zinc-200">
                    <X size={12} />
                  </button>
                ) : (
                  <kbd className="rounded border border-overlay/10 px-1 py-px text-[9px] text-zinc-600">esc</kbd>
                )}
              </div>
              <div className="scroll-thin mt-2 flex gap-1 overflow-x-auto pb-0.5">
                {FILTERS.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setFilter(item.id)}
                    className={cn(
                      "shrink-0 rounded-lg border px-2 py-1 text-[10px] transition-colors",
                      filter === item.id
                        ? "border-brand/40 bg-brand/15 text-brand-soft"
                        : "border-line bg-surface-1 text-zinc-500 hover:border-line-2 hover:text-zinc-300",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="scroll-thin flex-1 overflow-y-auto px-3 pb-3">
              {recommendations.length && !query ? (
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[9.5px] uppercase tracking-[0.16em] text-violet-300/70">
                    <Sparkles size={9} /> Recommended for this thread
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {recommendations.slice(0, 3).map((rec) => (
                      <button
                        key={rec.model.key}
                        onClick={() => void choose(rec.model)}
                        className="sheen group rounded-xl border border-line-2 bg-surface-2 p-2.5 text-left transition-colors hover:border-brand/40 hover:bg-brand/[0.08]"
                      >
                        <div className="flex items-center gap-2">
                          <ProviderMark provider={rec.model.provider} size="sm" />
                          <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-100">
                            {rec.model.name}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {rec.reasons.slice(0, 2).map((reason) => (
                            <span key={reason} className="rounded bg-overlay/5 px-1 py-px text-[8.5px] text-zinc-400">
                              {reason}
                            </span>
                          ))}
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[9px] text-zinc-500">
                          <span>{formatTokens(rec.model.contextWindow)} ctx</span>
                          <span className="inline-flex items-center gap-0.5 text-violet-300/80 opacity-0 transition group-hover:opacity-100">
                            switch <ArrowRight size={9} />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {grouped.length === 0 ? (
                <div className="py-14 text-center text-[12px] text-zinc-500">No models match that search.</div>
              ) : (
                grouped.map(([provider, list]) => (
                  <div key={provider} className="mt-4 first:mt-3">
                    <div className="sticky top-0 z-10 mb-1 flex items-center gap-2 bg-surface-1 px-1 py-1">
                      <ProviderMark provider={provider as ModelInfo["provider"]} size="xs" muted={!usableIds.has(provider)} />
                      <span className="text-[10px] font-medium text-zinc-400">
                        {providers.find((p) => p.id === provider)?.name ?? provider}
                      </span>
                      <span className="text-[9px] text-zinc-600">{list.length}</span>
                      {!usableIds.has(provider) ? (
                        <button
                          onClick={() => setModal("settings")}
                          className="ml-auto inline-flex items-center gap-1 rounded border border-amber-400/20 bg-amber-400/[0.06] px-1.5 py-0.5 text-[9px] text-amber-200/90"
                        >
                          <KeyRound size={8} /> add key
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {list.map((model) => {
                        const active = model.key === currentKey;
                        const usable = usableIds.has(model.provider);
                        return (
                          <button
                            key={model.key}
                            onClick={() => void choose(model)}
                            className={cn(
                              "group relative flex items-center gap-2.5 rounded-lg border px-2 py-2 text-left transition-colors",
                              active
                                ? "border-brand/35 bg-brand/[0.08]"
                                : "border-transparent hover:border-line hover:bg-overlay/[3%]",
                              !usable && "opacity-60 hover:opacity-100",
                            )}
                          >
                            {active ? (
                              <motion.span
                                layoutId="picker-active"
                                className="absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 rounded-full bg-brand"
                                transition={{ type: "spring", stiffness: 500, damping: 40 }}
                              />
                            ) : null}
                            <ProviderMark provider={model.provider} size="sm" muted={!usable} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[11.5px] font-medium text-zinc-200">{model.name}</span>
                                <span className="shrink-0 text-[8.5px] uppercase tracking-wider text-zinc-600">
                                  {familyLabel(model.family)}
                                </span>
                                {model.free ? (
                                  <span className="shrink-0 rounded border border-emerald-400/15 bg-emerald-400/[0.06] px-1 text-[8px] uppercase tracking-wider text-emerald-300/80">
                                    free
                                  </span>
                                ) : (
                                  <span className="shrink-0 rounded border border-amber-400/15 bg-amber-400/[0.05] px-1 text-[8px] uppercase tracking-wider text-amber-300/70">
                                    paid
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-zinc-600">
                                <span>{formatTokens(model.contextWindow)} ctx</span>
                                {model.input.includes("image") ? (
                                  <span className="inline-flex items-center gap-0.5"><Eye size={8} /> vision</span>
                                ) : null}
                                {model.tools ? (
                                  <span className="inline-flex items-center gap-0.5"><Wrench size={8} /> tools</span>
                                ) : null}
                                {model.reasoning ? (
                                  <span className="inline-flex items-center gap-0.5"><Cpu size={8} /> reasoning</span>
                                ) : null}
                                <span className="hidden sm:inline">Q{model.quality}</span>
                              </div>
                            </div>

                            <div className="hidden w-14 shrink-0 sm:block">
                              <div className="quality-bar">
                                <span style={{ width: `${model.quality}%` }} />
                              </div>
                              <div className="mt-0.5 text-right text-[8px] text-zinc-600">speed {model.speed}</div>
                            </div>

                            <div className="flex w-[92px] shrink-0 justify-end">
                              {active ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-violet-400/25 bg-violet-400/10 px-1.5 py-0.5 text-[9px] text-violet-200">
                                  <Check size={9} /> active
                                </span>
                              ) : !usable ? (
                                <span className="text-[9px] text-zinc-600">needs key</span>
                              ) : model.limit ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/20 bg-amber-400/[0.06] px-1.5 py-0.5 text-[9px] text-amber-200/90">
                                  <Zap size={8} />
                                  <Countdown until={model.limit.resetAt} />
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[9px] text-emerald-300/70">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  ready
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-overlay/6 px-4 py-2 text-[9.5px] text-zinc-600">
              <span>Free quotas are shared per provider — limits reset automatically.</span>
              <span className="inline-flex items-center gap-1 text-zinc-500">
                <Sparkles size={9} /> {visible.length} shown
              </span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

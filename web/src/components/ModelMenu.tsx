import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { ModelInfo } from "@/lib/types";
import { cn, formatTokens } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";

export function ModelMenu({
  value,
  models,
  onSelect,
  disabled,
  width = 300,
}: {
  value: string;
  models: ModelInfo[];
  onSelect: (key: string) => void;
  disabled?: boolean;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = models.find((m) => m.key === value);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = models.filter(
      (m) => !q || `${m.name} ${m.provider} ${m.family}`.toLowerCase().includes(q),
    );
    return filtered
      .slice()
      .sort((a, b) => {
        const score = (m: ModelInfo) => (m.limit ? 0 : m.free ? 2 : 1) * 100 + m.quality;
        return score(b) - score(a);
      })
      .slice(0, 40);
  }, [models, query]);

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-8 min-w-0 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] transition-colors",
          open
            ? "border-overlay/20 bg-surface-4 text-bone"
            : "border-transparent text-bone-dim hover:border-line hover:bg-overlay/[3%]",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        {selected ? <ProviderMark provider={selected.provider} size="xs" /> : null}
        <span className="max-w-[190px] truncate font-medium">{selected?.name ?? "Select model"}</span>
        {selected?.limit ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber" /> : null}
        <ChevronDown size={11} className="shrink-0 text-mute-2" />
      </button>

      <AnimatePresence>
        {open ? (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -4, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.985 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="glass-deep absolute left-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl"
              style={{ width }}
            >
              <div className="flex items-center gap-1.5 border-b border-line px-2.5 py-2">
                <Search size={12} className="text-mute-2" />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search models"
                  className="w-full bg-transparent text-[11.5px] text-bone placeholder:text-mute-2 focus:outline-none"
                />
                <button onClick={() => setOpen(false)} className="text-mute-2 hover:text-bone-dim">
                  <X size={12} />
                </button>
              </div>
              <div className="scroll-thin max-h-[280px] overflow-y-auto p-1">
                {list.length === 0 ? (
                  <div className="px-2 py-6 text-center text-[11px] text-mute-2">No models match.</div>
                ) : (
                  list.map((model) => {
                    const active = model.key === value;
                    return (
                      <button
                        key={model.key}
                        onClick={() => {
                          onSelect(model.key);
                          setOpen(false);
                          setQuery("");
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2 py-[7px] text-left transition-colors",
                          active ? "bg-overlay/6" : "hover:bg-overlay/[3.5%]",
                        )}
                      >
                        <ProviderMark provider={model.provider} size="xs" muted={model.status === "unconfigured"} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11.5px] text-bone-dim">{model.name}</span>
                          <span className="block text-[9px] text-mute-2">
                            {model.provider} · {formatTokens(model.contextWindow)} ctx
                            {model.limit ? " · cooling down" : model.status === "unconfigured" ? " · needs key" : model.free ? " · free" : ""}
                          </span>
                        </span>
                        {active ? <Check size={12} className="text-brand-soft" /> : null}
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

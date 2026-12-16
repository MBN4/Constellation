import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Clock3, Gauge, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { Countdown } from "./Countdown";
import { ProviderMark } from "./ProviderMark";
import { resetClock } from "@/lib/utils";

export function LimitBanner() {
  const limit = useApp((s) => s.activeLimit);
  const dismiss = useApp((s) => s.dismissLimit);
  const selectModel = useApp((s) => s.selectModel);
  const setModal = useApp((s) => s.setModal);

  return (
    <AnimatePresence>
      {limit ? (
        <motion.div
          initial={{ opacity: 0, y: 10, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, y: 8, height: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="mb-2.5 overflow-hidden"
        >
          <div className="limit-stripes rounded-xl border border-amber/25 px-3 py-2.5 backdrop-blur">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-amber-400/25 bg-amber-400/10 text-amber-300">
                <Clock3 size={13} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12px] font-medium text-amber-100">
                    {limit.modelName} hit its {limit.window === "day" ? "daily" : limit.window === "minute" ? "per-minute" : ""} limit
                  </span>
                  {limit.accountWide ? (
                    <span className="rounded border border-amber-400/25 px-1 py-px text-[9px] uppercase tracking-wider text-amber-300/80">
                      account-wide
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-amber-200/60">
                  <span>
                    Resets in{" "}
                    <span className="font-medium text-amber-100">
                      <Countdown until={limit.resetAt} />
                    </span>
                  </span>
                  <span className="opacity-50">·</span>
                  <span>{resetClock(limit.resetAt)}</span>
                  <span className="opacity-50">·</span>
                  <span className="truncate">{limit.message}</span>
                </div>

                {limit.recommendations.length ? (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="mr-0.5 inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-amber-200/50">
                      <Gauge size={10} /> Best instead
                    </span>
                    {limit.recommendations.slice(0, 3).map((rec) => (
                      <button
                        key={rec.key}
                        onClick={() => {
                          void selectModel(rec.key);
                          dismiss();
                        }}
                        className="group inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 bg-overlay/[4.5%] px-2 py-1 text-[10.5px] text-zinc-200 transition hover:border-violet-400/30 hover:bg-violet-400/10"
                        title={rec.reasons.join(" · ")}
                      >
                        <ProviderMark provider={rec.provider} size="xs" />
                        <span className="max-w-[130px] truncate">{rec.name}</span>
                        <ArrowRight size={9} className="text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-violet-300" />
                      </button>
                    ))}
                    <button
                      onClick={() => setModal("models")}
                      className="rounded-lg px-1.5 py-1 text-[10.5px] text-zinc-400 underline-offset-2 transition hover:text-zinc-100 hover:underline"
                    >
                      all models
                    </button>
                  </div>
                ) : null}
              </div>
              <button
                onClick={dismiss}
                className="rounded-md p-1 text-amber-200/40 transition hover:bg-overlay/5 hover:text-amber-100"
                aria-label="Dismiss"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

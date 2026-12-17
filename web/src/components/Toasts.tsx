import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Info,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { useApp, type Toast } from "@/lib/store";

const TONES: Record<Toast["tone"], { icon: typeof Info; color: string; ring: string; bg: string }> = {
  info: { icon: Info, color: "#a5b4fc", ring: "rgba(165,180,252,0.25)", bg: "rgba(99,102,241,0.08)" },
  success: { icon: CheckCircle2, color: "#6ee7b7", ring: "rgba(110,231,183,0.22)", bg: "rgba(16,185,129,0.07)" },
  warn: { icon: TriangleAlert, color: "#fcd34d", ring: "rgba(252,211,77,0.25)", bg: "rgba(245,158,11,0.07)" },
  error: { icon: AlertCircle, color: "#fda4af", ring: "rgba(253,164,175,0.25)", bg: "rgba(244,63,94,0.07)" },
  limit: { icon: Clock3, color: "#fcd34d", ring: "rgba(252,211,77,0.3)", bg: "rgba(245,158,11,0.09)" },
};

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-[66px] z-[95] flex flex-col items-end gap-2 sm:left-auto sm:right-4 sm:top-[70px] sm:w-[356px]"
      role="status"
      aria-live="polite"
      aria-label="Notifications"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const tone = TONES[toast.tone];
          const Icon = tone.icon;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, x: 28, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 30, scale: 0.96 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto w-full overflow-hidden rounded-xl border p-3 shadow-[0_20px_60px_-24px_rgba(0,0,0,0.9)] backdrop-blur-xl"
              style={{ borderColor: tone.ring, background: "#0e0f15", boxShadow: `inset 2px 0 0 ${tone.color}, 0 20px 60px -24px rgba(0,0,0,0.9)` }}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 shrink-0" style={{ color: tone.color }}>
                  <Icon size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-medium text-zinc-100">{toast.title}</div>
                  {toast.detail ? (
                    <div className="mt-0.5 text-[10.5px] leading-relaxed text-zinc-400">{toast.detail}</div>
                  ) : null}
                  {toast.action ? (
                    <button
                      onClick={() => {
                        toast.action?.run();
                        dismiss(toast.id);
                      }}
                      className="mt-2 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition hover:brightness-125"
                      style={{ borderColor: tone.ring, color: tone.color, background: tone.bg }}
                    >
                      <Sparkles size={9} />
                      {toast.action.label}
                    </button>
                  ) : null}
                </div>
                <button
                  onClick={() => dismiss(toast.id)}
                  className="shrink-0 rounded p-0.5 text-zinc-600 transition hover:bg-overlay/5 hover:text-zinc-300"
                  aria-label="Dismiss"
                >
                  <X size={11} />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

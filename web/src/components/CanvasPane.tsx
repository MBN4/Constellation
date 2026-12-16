import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Code2,
  Copy,
  GitBranch,
  Hammer,
  PanelRightClose,
  Pin,
  Sparkles,
  X,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, copyText, relativeTime } from "@/lib/utils";
import { Markdown } from "./Markdown";

const CANVAS_KEY = "constellation.canvas.v1";

function loadNotes(): string {
  try {
    return localStorage.getItem(CANVAS_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Right-hand canvas: reads the same thread, keeps a scratch pad beside it. */
export function CanvasPane() {
  const conversation = useApp((s) => s.conversation);
  const models = useApp((s) => s.models);
  const toggleCanvas = useApp((s) => s.toggleCanvas);
  const forkThread = useApp((s) => s.forkThread);
  const togglePin = useApp((s) => s.togglePin);
  const sendToBuilder = useApp((s) => s.sendToBuilder);
  const toast = useApp((s) => s.toast);
  const [notes, setNotes] = useState(loadNotes);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(CANVAS_KEY, notes);
      } catch {
        /* storage unavailable */
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [notes]);

  const messages = conversation?.messages ?? [];
  const lastAnswer = useMemo(
    () => [...messages].reverse().find((m) => m.role === "assistant" && m.content.trim()),
    [messages],
  );
  const lastUser = useMemo(() => [...messages].reverse().find((m) => m.role === "user"), [messages]);
  const model = models.find((m) => m.key === lastAnswer?.modelKey);

  const artifacts = useMemo(() => {
    if (!lastAnswer) return [];
    const found: string[] = [];
    const re = /```(\w+)?\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(lastAnswer.content)) && found.length < 4) {
      if ((match[2] ?? "").trim().length > 40) found.push((match[1] ?? "code").toLowerCase());
    }
    return found;
  }, [lastAnswer]);

  const onCopy = async () => {
    if (!lastAnswer) return;
    if (await copyText(lastAnswer.content)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    }
  };

  return (
    <motion.aside
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="hidden w-[clamp(320px,34vw,460px)] shrink-0 flex-col border-l border-line bg-surface-1 xl:flex"
      aria-label="Canvas"
    >
      <div className="flex h-[42px] items-center gap-2 border-b border-line px-3">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-mute-2">Canvas</span>
        <span className="text-[10px] text-mute-2/60">reads this thread</span>
        <span className="ml-auto inline-flex items-center gap-1 rounded border border-line bg-surface-3 px-1.5 py-0.5 text-[9.5px] text-mute-2">
          <Sparkles size={9} className="text-brand-soft" />
          {messages.length} turns
        </span>
        <button
          onClick={toggleCanvas}
          className="grid h-6 w-6 place-items-center rounded-md text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
          title="Close canvas (⌘⇧C)"
          aria-label="Close canvas"
        >
          <PanelRightClose size={13} />
        </button>
      </div>

      <div className="scroll-thin flex-1 overflow-y-auto px-4 py-4">
        {lastAnswer ? (
          <article className="rounded-xl border border-line bg-surface-2 p-3.5">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-[10px] text-mute-2">
              <span className="font-medium text-bone-dim">{model?.name ?? "Last answer"}</span>
              <span className="opacity-60">{relativeTime(lastAnswer.createdAt)}</span>
              {lastAnswer.pinned ? (
                <span className="inline-flex items-center gap-1 rounded border border-amber/25 bg-amber/10 px-1 py-px text-[9px] text-amber">
                  <Pin size={8} /> pinned
                </span>
              ) : null}
              {artifacts.length ? (
                <span className="inline-flex items-center gap-1 rounded border border-sky/25 bg-sky/[0.07] px-1 py-px text-[9px] text-sky">
                  <Code2 size={8} /> {artifacts.join(" · ")}
                </span>
              ) : null}
            </div>
            <div className="canvas-answer">
              <Markdown content={lastAnswer.content} />
            </div>
          </article>
        ) : (
          <div className="rounded-xl border border-dashed border-line-2 px-4 py-10 text-center">
            <div className="mx-auto grid h-9 w-9 place-items-center rounded-lg border border-line bg-surface-3 text-mute-2">
              <Code2 size={15} />
            </div>
            <p className="mt-3 text-[12px] font-medium text-bone-dim">Nothing to read yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-mute-2">
              Ask anything in Chat. The latest answer lands here, ready to branch, build from, or pin.
            </p>
          </div>
        )}

        {lastAnswer ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              onClick={onCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10.5px] text-mute transition hover:border-overlay/15 hover:text-bone"
            >
              <Copy size={11} /> {copied ? "Copied" : "Copy"}
            </button>
            <button
              onClick={() => void forkThread(lastAnswer.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10.5px] text-mute transition hover:border-overlay/15 hover:text-bone"
            >
              <GitBranch size={11} /> Branch here
            </button>
            <button
              onClick={() => void togglePin(lastAnswer.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10.5px] text-mute transition hover:border-overlay/15 hover:text-bone"
            >
              <Pin size={11} /> {lastAnswer.pinned ? "Unpin" : "Pin"}
            </button>
            <button
              onClick={() => {
                const seed = lastUser?.content ? `Build an app that answers this need:\n\n${lastUser.content}` : lastAnswer.content.slice(0, 600);
                sendToBuilder(seed);
                toast({ title: "Builder seeded", detail: "Your brief carries the last turn.", tone: "info" });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand/40 bg-brand/10 px-2 py-1.5 text-[10.5px] text-brand-soft transition hover:bg-brand/15"
            >
              <Hammer size={11} /> Build from this
            </button>
          </div>
        ) : null}

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">Scratch</span>
            <span className="text-[9px] text-mute-2/60">saved locally</span>
          </div>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Rough notes, decisions, the next prompt…"
            spellCheck={false}
            className={cn(
              "scroll-thin h-40 w-full resize-y rounded-xl border border-line bg-surface-2 px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-bone-dim outline-none transition placeholder:text-mute-2/60 focus:border-brand/40",
            )}
          />
        </div>
      </div>
    </motion.aside>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, ChevronDown, FileText, Sparkles, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";
import { Message } from "./Message";

export function ChatView() {
  const conversation = useApp((s) => s.conversation);
  const streaming = useApp((s) => s.streaming);
  const context = useApp((s) => s.context);
  const focusMessageId = useApp((s) => s.focusMessageId);
  const focusMessage = useApp((s) => s.focusMessage);
  const clearBrief = useApp((s) => s.clearBrief);
  const messages = conversation?.messages ?? [];
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [briefOpen, setBriefOpen] = useState(false);

  const last = messages.at(-1);
  const lastLength = last?.content.length ?? 0;
  const isEmpty = !conversation || messages.length === 0;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (isEmpty) {
      // The welcome screen is taller than short viewports; never scroll it out.
      if (el.scrollTop !== 0) el.scrollTop = 0;
      return;
    }
    if (stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, lastLength, streaming.active, briefOpen, isEmpty]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    stick.current = true;
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTop = isEmpty ? 0 : el.scrollHeight;
    });
    // Only when the thread itself changes — not on every message.
  }, [conversation?.id]);

  // Jump to a message chosen from full-text search, then fade the marker.
  useEffect(() => {
    if (!focusMessageId) return;
    stick.current = false;
    const timer = window.setTimeout(() => {
      const node = scrollRef.current?.querySelector<HTMLElement>(`[data-mid="${focusMessageId}"]`);
      node?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
    const clear = window.setTimeout(() => focusMessage(null), 2800);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clear);
    };
  }, [focusMessageId, conversation?.id, focusMessage]);

  return (
    <div
      ref={scrollRef}
      className="scroll-thin relative flex-1 overflow-y-auto overflow-x-hidden"
      role="log"
      aria-label="Conversation"
      aria-relevant="additions"
    >
      <div
        className={cn(
          "mx-auto flex min-h-full w-full flex-col px-4 pb-8 pt-6 sm:px-6",
          isEmpty ? "max-w-4xl" : "max-w-3xl",
        )}
      >
        {isEmpty ? (
          <EmptyState />
        ) : (
          <>
            {conversation?.brief ? (
              <div className="mb-5 overflow-hidden rounded-xl border border-sky/20 bg-sky/[0.06]">
                <button
                  onClick={() => setBriefOpen((v) => !v)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-sky/85 transition-colors hover:bg-sky/[0.04]"
                >
                  <Brain size={12} className="text-sky" />
                  <span className="font-medium">Continuity brief active</span>
                  <span className="text-sky/45">
                    · {conversation.compactedUpTo ?? 0} earlier turns compressed so every model keeps the thread's memory
                  </span>
                  <ChevronDown
                    size={12}
                    className={`ml-auto shrink-0 transition ${briefOpen ? "rotate-180" : ""}`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {briefOpen ? (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-sky/12 px-3 py-2.5">
                        <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-[11.5px] leading-relaxed text-zinc-400 scroll-thin">
                          {conversation.brief}
                        </pre>
                        <button
                          onClick={() => void clearBrief()}
                          className="mt-2 inline-flex items-center gap-1 rounded-md border border-line-2 px-2 py-1 text-[10px] text-zinc-500 transition-colors hover:border-[#ff6b81]/35 hover:text-rose"
                        >
                          <X size={10} /> Drop brief
                        </button>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            ) : null}

            <div className="flex flex-col gap-6">
              {messages.map((message, index) => (
                <div
                  key={message.id}
                  data-mid={message.id}
                  className={cn(
                    "scroll-mt-24 rounded-2xl transition-colors duration-500",
                    focusMessageId === message.id && "-mx-2 bg-brand/[0.04] px-2 ring-1 ring-brand/25",
                  )}
                >
                  <Message
                    message={message}
                    isLast={index === messages.length - 1}
                    isStreaming={streaming.active && index === messages.length - 1}
                    laterCount={messages.length - index - 1}
                  />
                </div>
              ))}
            </div>

            {streaming.active && streaming.tools.some((t) => t.status === "running") ? (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-3 flex items-center gap-2 rounded-lg border border-sky/20 bg-sky/[0.06] px-2.5 py-1.5 text-[11px] text-sky/85"
              >
                <Sparkles size={11} className="animate-pulse" />
                Running {streaming.tools.find((t) => t.status === "running")?.name}…
              </motion.div>
            ) : null}

            {context && !streaming.active ? (
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-[10px] text-zinc-600">
                <span className="inline-flex items-center gap-1">
                  <FileText size={10} />
                  {context.messages} messages
                </span>
                <span className="h-2.5 w-px bg-overlay/10" />
                <span>
                  context {Math.round(context.tokens).toLocaleString()} / {context.limit.toLocaleString()} tokens
                </span>
                <span className="h-2.5 w-px bg-overlay/10" />
                <span>{Math.round(context.pct * 100)}% used</span>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

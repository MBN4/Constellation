import { memo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRightLeft,
  Check,
  Copy,
  CornerDownRight,
  GitBranch,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { useApp } from "@/lib/store";
import type { ChatMessage } from "@/lib/types";
import { cn, copyText, familyLabel, formatTokens, providerAccent, relativeTime } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { ProviderMark } from "./ProviderMark";
import { Countdown } from "./Countdown";

export const Message = memo(function Message({
  message,
  isStreaming,
  isLast,
  laterCount = 0,
}: {
  message: ChatMessage;
  isStreaming: boolean;
  isLast: boolean;
  laterCount?: number;
}) {
  const models = useApp((s) => s.models);
  const streaming = useApp((s) => s.streaming);
  const activeLimit = useApp((s) => s.activeLimit);
  const recommendations = useApp((s) => s.recommendations);
  const send = useApp((s) => s.send);
  const selectModel = useApp((s) => s.selectModel);
  const togglePin = useApp((s) => s.togglePin);
  const forkThread = useApp((s) => s.forkThread);
  const setModal = useApp((s) => s.setModal);
  const editAndRerun = useApp((s) => s.editAndRerun);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const model = models.find((m) => m.key === message.modelKey);
  const startModel = message.startedBy ? models.find((m) => m.key === message.startedBy) : undefined;
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const handedOff = Boolean(startModel && message.modelKey && startModel.key !== message.modelKey);
  const best = recommendations[0];
  const showCaret = isStreaming && streaming.active && streaming.messageId === message.id;
  const limitForMessage = activeLimit && activeLimit.modelKey === message.modelKey ? activeLimit : null;

  const onCopy = async () => {
    if (await copyText(message.content)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="flex justify-end"
      >
        <div className="max-w-[86%]">
          {message.attachments?.length ? (
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {message.attachments.map((image, index) => (
                <img
                  key={index}
                  src={image.url}
                  alt={image.name ?? "attachment"}
                  className="max-h-52 rounded-xl border border-line-2 object-cover"
                />
              ))}
            </div>
          ) : null}
          {editing ? (
            <div className="rounded-2xl rounded-br-md border border-overlay/15 bg-bone px-3 py-2.5 text-[0.9375rem] leading-relaxed text-on-bone shadow-[0_14px_40px_-26px_rgba(0,0,0,0.9)]">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                autoFocus
                rows={Math.min(8, Math.max(2, draft.split("\n").length))}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setEditing(false);
                    setDraft(message.content);
                  }
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    if (draft.trim() && !streaming.active) {
                      setEditing(false);
                      void editAndRerun(message.id, draft);
                    }
                  }
                }}
                className="scroll-thin w-full resize-none bg-transparent text-[0.9375rem] leading-relaxed text-on-bone outline-none"
              />
              <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-on-bone/10 pt-2 text-[10px]">
                {laterCount > 0 ? (
                  <span className="mr-auto text-on-bone/50">
                    Resending replaces {laterCount} later {laterCount === 1 ? "message" : "messages"}
                  </span>
                ) : null}
                <button
                  onClick={() => {
                    setEditing(false);
                    setDraft(message.content);
                  }}
                  className="rounded-md px-2 py-1 text-on-bone/60 transition hover:bg-on-bone/10 hover:text-on-bone"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!draft.trim() || streaming.active) return;
                    setEditing(false);
                    void editAndRerun(message.id, draft);
                  }}
                  disabled={!draft.trim() || streaming.active}
                  className="rounded-md border border-on-bone/20 bg-on-bone/10 px-2.5 py-1 font-medium text-on-bone transition hover:bg-on-bone/15 disabled:opacity-40"
                >
                  Save & rerun
                </button>
              </div>
            </div>
          ) : (
            <div className="group/user outgoing relative rounded-2xl rounded-br-md px-4 py-2.5 text-[0.9375rem] leading-relaxed text-bone shadow-[0_14px_40px_-26px_rgba(0,0,0,0.9)]">
              <div className="whitespace-pre-wrap break-words">{message.content}</div>
            </div>
          )}
          <div className="mt-1.5 flex items-center justify-end gap-2 pr-1 text-[10px] text-zinc-600">
            {!editing && message.content ? (
              <button
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
                disabled={streaming.active}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-zinc-600 transition hover:bg-overlay/6 hover:text-zinc-300 disabled:opacity-40"
                title="Edit this prompt and rerun from here"
              >
                <Pencil size={9} /> Edit
              </button>
            ) : null}
            <span>{relativeTime(message.createdAt)}</span>
          </div>
        </div>
      </motion.div>
    );
  }

  if (!isAssistant) return null;

  const accent = model ? providerAccent(model.provider) : "#8d99ff";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="group/message response"
    >
      <div className="flex gap-3">
        <div className="pt-0.5">
          {model ? (
            <ProviderMark provider={model.provider} size="sm" />
          ) : (
            <span className="grid h-7 w-7 place-items-center rounded-lg border border-overlay/10 bg-overlay/5 text-violet-300">
              <Sparkles size={13} />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[15px] font-semibold text-zinc-100">
              {model?.name ?? (message.modelKey === "preview" ? "Helix preview" : "Assistant")}
            </span>
            {model ? (
              <>
                <span className="text-[10px] text-zinc-600">via {model.provider}</span>
                <span
                  className="rounded-[5px] border px-1 py-px text-[9px] font-medium uppercase tracking-wider"
                  style={{ borderColor: `${accent}30`, color: accent, background: `${accent}10` }}
                >
                  {familyLabel(model.family)}
                </span>
                {model.free ? (
                  <span className="rounded-[5px] border border-emerald-400/20 bg-emerald-400/[0.07] px-1 py-px text-[9px] font-medium uppercase tracking-wider text-emerald-300/90">
                    free
                  </span>
                ) : null}
              </>
            ) : null}
            {message.pinned ? (
              <span className="inline-flex items-center gap-1 rounded-[5px] border border-amber-300/25 bg-amber-300/[0.07] px-1.5 py-px text-[9px] text-amber-200/90">
                <Pin size={8} />
                pinned to context
              </span>
            ) : null}
            {handedOff && startModel ? (
              <span className="inline-flex items-center gap-1 rounded-[5px] border border-cyan-400/20 bg-cyan-400/[0.06] px-1.5 py-px text-[9px] text-cyan-300/90">
                <ArrowRightLeft size={8} />
                from {startModel.name}
              </span>
            ) : null}
            {isStreaming && streaming.active && streaming.handoff && streaming.messageId === message.id ? (
              <motion.span
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="inline-flex items-center gap-1 rounded-[5px] border border-violet-400/25 bg-violet-400/[0.08] px-1.5 py-px text-[9px] text-violet-200"
              >
                <CornerDownRight size={8} />
                live handoff
              </motion.span>
            ) : null}
          </div>

          {message.reasoning ? (
            <details className="mb-2 rounded-lg border border-overlay/6 bg-overlay/[2%] px-3 py-2 text-[12px] text-zinc-400 open:pb-2">
              <summary className="cursor-pointer select-none text-[11px] font-medium text-zinc-500 hover:text-zinc-300">
                Reasoning trace · {formatTokens(message.reasoning.length)} chars
              </summary>
              <div className="mt-2 whitespace-pre-wrap border-l border-violet-400/25 pl-2.5 leading-relaxed text-zinc-500">
                {message.reasoning}
              </div>
            </details>
          ) : null}

          {message.usedTools?.length ? (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {message.usedTools.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-md border border-overlay/7 bg-overlay/[3%] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400"
                >
                  <Wrench size={9} className="text-cyan-400/80" />
                  {name}
                </span>
              ))}
            </div>
          ) : null}

          {message.content ? (
            <div className="relative">
              <Markdown content={message.content} />
              {showCaret ? <span className="caret" /> : null}
            </div>
          ) : showCaret ? (
            <div className="flex h-6 items-center">
              <span className="typing-dots mr-2 flex items-center">
                <span /><span /><span />
              </span>
              <span className="text-[12px] text-zinc-500">
                {streaming.modelName ? `${streaming.modelName} is thinking` : "Thinking"}
              </span>
            </div>
          ) : null}

          {message.error ? (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-2.5 py-2 text-[12px] text-rose-200/80">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" />
              <span>{message.error}</span>
            </div>
          ) : null}

          {message.interrupted && !isStreaming ? (
            <div className="mt-3 rounded-xl border border-amber/25 bg-amber/[0.07] p-3">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-amber">
                <TriangleAlert size={13} className="text-amber" />
                <span>
                  Paused{limitForMessage ? ` — ${limitForMessage.modelName} is cooling down` : " — the model stopped early"}
                  {limitForMessage ? (
                    <>
                      {" · resets in "}
                      <span className="font-medium text-amber-100">
                        <Countdown until={limitForMessage.resetAt} />
                      </span>
                    </>
                  ) : null}
                </span>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {best ? (
                  <button
                    onClick={() => void send("", { continue: true, modelKey: best.model.key })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 transition hover:bg-amber-300/15"
                  >
                    <CornerDownRight size={11} />
                    Continue on {best.model.name}
                  </button>
                ) : null}
                <button
                  onClick={() => void send("", { regenerate: true, modelKey: best?.model.key })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 bg-overlay/[4%] px-2.5 py-1.5 text-[11px] text-zinc-300 transition hover:bg-overlay/7"
                >
                  <RefreshCw size={11} />
                  Regenerate
                </button>
                <button
                  onClick={() => setModal("models")}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] text-zinc-500 transition hover:text-zinc-200"
                >
                  Choose another model
                </button>
              </div>
            </div>
          ) : null}

          <div className="mt-1.5 flex items-center gap-1 text-[10px] text-zinc-600">
            <span className="opacity-0 transition group-hover/message:opacity-100">
              {relativeTime(message.createdAt)}
            </span>
            <div className="ml-auto flex items-center gap-0.5 opacity-0 transition group-hover/message:opacity-100">
              <button
                onClick={onCopy}
                className="rounded-md p-1 text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                title="Copy answer"
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
              </button>
              <button
                onClick={() => void togglePin(message.id)}
                className={cn(
                  "rounded-md p-1 transition hover:bg-overlay/5 hover:text-zinc-200",
                  message.pinned ? "text-amber-300/90" : "text-zinc-500",
                )}
                title={message.pinned ? "Unpin from context" : "Pin to every request"}
              >
                {message.pinned ? <PinOff size={12} /> : <Pin size={12} />}
              </button>
              <button
                onClick={() => void forkThread(message.id)}
                className="rounded-md p-1 text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                title="Fork the thread here"
              >
                <GitBranch size={12} />
              </button>
              {isLast ? (
                <button
                  onClick={() => void send("", { regenerate: true })}
                  className="rounded-md p-1 text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                  title="Regenerate"
                  disabled={isStreaming}
                >
                  <RefreshCw size={12} />
                </button>
              ) : null}
              {model ? (
                <button
                  onClick={() => void selectModel(model.key)}
                  className="rounded-md p-1 text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
                  title="Keep this model for the thread"
                >
                  <ArrowRightLeft size={12} />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
});

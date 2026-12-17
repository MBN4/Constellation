import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUp,
  Braces,
  ChevronDown,
  ImagePlus,
  ListPlus,
  Paperclip,
  Play,
  Square,
  Trash2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, formatTokens } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";
import { LimitBanner } from "./LimitBanner";

interface Attachment {
  type: "image";
  url: string;
  name?: string;
}

async function fileToAttachment(file: File): Promise<Attachment> {
  if (!file.type.startsWith("image/")) throw new Error("Only images are supported");
  if (file.size > 12 * 1024 * 1024) throw new Error("Image must be under 12 MB");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1400;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { type: "image", url: dataUrl, name: file.name };
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return { type: "image", url: canvas.toDataURL("image/jpeg", 0.86), name: file.name };
  } catch {
    return { type: "image", url: dataUrl, name: file.name };
  }
}

export function Composer() {
  const draft = useApp((s) => s.draft);
  const setDraft = useApp((s) => s.setDraft);
  const send = useApp((s) => s.send);
  const stop = useApp((s) => s.stop);
  const streaming = useApp((s) => s.streaming);
  const queued = useApp((s) => s.queued);
  const queuePaused = useApp((s) => s.queuePaused);
  const queuePrompt = useApp((s) => s.queuePrompt);
  const removeQueued = useApp((s) => s.removeQueued);
  const clearQueue = useApp((s) => s.clearQueue);
  const runQueue = useApp((s) => s.runQueue);
  const settings = useApp((s) => s.settings);
  const conversation = useApp((s) => s.conversation);
  const models = useApp((s) => s.models);
  const providers = useApp((s) => s.providers);
  const context = useApp((s) => s.context);
  const recommendations = useApp((s) => s.recommendations);
  const selectModel = useApp((s) => s.selectModel);
  const compactThread = useApp((s) => s.compactThread);
  const setModal = useApp((s) => s.setModal);
  const setAutoRoute = useApp((s) => s.setAutoRoute);
  const toast = useApp((s) => s.toast);

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const modelKey = conversation?.modelKey ?? settings.defaultModelKey ?? models[0]?.key;
  const model = models.find((m) => m.key === modelKey);
  const autoRoute = conversation?.autoRoute ?? settings.autoRoute;
  const busy = streaming.active;
  const best = recommendations[0];

  // Local models have a hard context ceiling; warn before a turn silently
  // overflows it and offer the two fixes that actually work.
  const usableProviders = new Set(providers.filter((p) => p.usable).map((p) => p.id as string));
  const estimatedTurn = (context?.tokens ?? 0) + Math.ceil(draft.trim().length / 3.6);
  const windowSize = model?.contextWindow ?? 0;
  const nearlyFull = Boolean(model) && windowSize > 0 && estimatedTurn > windowSize * 0.85;
  const guardAlt = nearlyFull
    ? models
        .filter(
          (candidate) =>
            candidate.key !== modelKey &&
            candidate.free &&
            usableProviders.has(candidate.provider) &&
            candidate.contextWindow > Math.max(estimatedTurn * 1.35, windowSize),
        )
        .sort((a, b) => b.quality - a.quality)[0]
    : null;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(190, el.scrollHeight)}px`;
  }, [draft]);

  const submit = async () => {
    const text = draft.trim();
    if (!text && !attachments.length) return;
    const payload = attachments;
    setDraft("");
    setAttachments([]);
    if (busy) {
      queuePrompt(text, payload.length ? payload : undefined);
      requestAnimationFrame(() => textareaRef.current?.focus());
      return;
    }
    await send(text, { attachments: payload.length ? payload : undefined });
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const wantsSend = settings.sendOnEnter
      ? event.key === "Enter" && !event.shiftKey
      : event.key === "Enter" && (event.metaKey || event.ctrlKey);
    if (wantsSend) {
      event.preventDefault();
      void submit();
    }
  };

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, 3 - attachments.length);
    if (!list.length) return;
    setReading(true);
    for (const file of list) {
      try {
        const attachment = await fileToAttachment(file);
        setAttachments((current) => (current.length >= 3 ? current : [...current, attachment]));
      } catch (error) {
        toast({ title: "Could not attach image", detail: (error as Error).message, tone: "error" });
      }
    }
    setReading(false);
  };

  const tokensEstimate = Math.ceil(draft.length / 3.6);

  // Dropping an image anywhere over the chat surface attaches it here.
  useEffect(() => {
    if (useApp.getState().surface !== "chat") return;
    let depth = 0;
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (event.defaultPrevented) {
        setDragging(false);
        return;
      }
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      void addFiles(event.dataTransfer.files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative z-10 px-3 pb-3 pt-1 sm:px-4 sm:pb-4">
      <div className="mx-auto w-full max-w-3xl">
        <LimitBanner />

        {queued.length ? (
          <div className="mb-2 rounded-xl border border-line bg-surface-2 px-2.5 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-mute-2">
                <ListPlus size={10} /> Queue
                <span className="rounded bg-overlay/6 px-1 tabular-nums">{queued.length}</span>
              </span>
              <span className="text-[9.5px] text-mute-2">
                {queuePaused
                  ? "Paused after Stop — resume when you are ready"
                  : streaming.active
                    ? "Runs after the current reply finishes"
                    : "Ready to run"}
              </span>
              <div className="ml-auto flex items-center gap-1.5">
                {queuePaused ? (
                  <button
                    onClick={() => void runQueue()}
                    disabled={streaming.active}
                    className="inline-flex items-center gap-1 rounded-md bg-bone px-2 py-1 text-[10px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-40"
                  >
                    <Play size={9} /> Resume queue
                  </button>
                ) : null}
                <button
                  onClick={clearQueue}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[9.5px] text-mute-2 transition hover:bg-overlay/5 hover:text-rose"
                  title="Clear queued messages"
                >
                  <Trash2 size={9} /> Clear
                </button>
              </div>
            </div>
            <div className="mt-1.5 flex flex-col gap-1">
              {queued.map((item, index) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface-1 px-2 py-1"
                >
                  <span className="w-4 shrink-0 text-right font-mono text-[9px] tabular-nums text-mute-2/70">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[10.5px] text-bone-dim">
                    {item.content || `${item.attachments?.length ?? 0} image attachment`}
                  </span>
                  {item.attachments?.length ? (
                    <span className="shrink-0 rounded bg-overlay/6 px-1 text-[8.5px] text-mute-2">
                      {item.attachments.length} img
                    </span>
                  ) : null}
                  <button
                    onClick={() => removeQueued(item.id)}
                    className="rounded p-0.5 text-mute-2/60 transition hover:bg-overlay/5 hover:text-rose"
                    title="Remove from queue"
                    aria-label={`Remove queued message ${index + 1}`}
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {nearlyFull && model ? (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-amber/25 bg-amber/[0.06] px-2.5 py-2 text-[10.5px] leading-relaxed text-amber">
            <AlertTriangle size={11} className="shrink-0" />
            <span className="min-w-0 flex-1">
              This turn needs about {formatTokens(estimatedTurn)} tokens; {model.name} holds{" "}
              {formatTokens(windowSize)}.
            </span>
            {guardAlt ? (
              <button
                onClick={() => void selectModel(guardAlt.key)}
                className="shrink-0 rounded border border-amber/30 px-1.5 py-0.5 font-medium transition hover:bg-amber/10"
              >
                Switch to {guardAlt.name}
              </button>
            ) : null}
            <button
              onClick={() => void compactThread()}
              className="shrink-0 rounded border border-amber/30 px-1.5 py-0.5 font-medium transition hover:bg-amber/10"
            >
              Compact memory
            </button>
          </div>
        ) : null}

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
          }}
          className={cn(
            "group relative rounded-2xl border bg-surface-1 transition-all duration-300",
            dragging
              ? "border-brand/60 shadow-[0_0_0_3px_rgba(91,108,255,0.14)]"
              : "border-line shadow-[0_18px_60px_-34px_rgba(0,0,0,0.95)] focus-within:border-brand/45 focus-within:shadow-[0_0_0_3px_rgba(91,108,255,0.1),0_18px_60px_-34px_rgba(0,0,0,0.95)]",
          )}
        >
          <AnimatePresence>
            {dragging ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl bg-surface-1/95"
              >
                <motion.div
                  initial={{ scale: 0.94 }}
                  animate={{ scale: 1 }}
                  className="flex items-center gap-2 text-[12px] text-brand-soft"
                >
                  <ImagePlus size={15} /> Drop images to attach
                </motion.div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {attachments.length ? (
            <div className="flex flex-wrap gap-2 border-b border-line-2 p-2.5">
              {attachments.map((attachment, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="group/image relative"
                >
                  <img
                    src={attachment.url}
                    alt={attachment.name ?? "attachment"}
                    className="h-16 w-16 rounded-lg border border-line-2 object-cover"
                  />
                  <button
                    onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                    className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-line-2 bg-surface-5 text-zinc-400 opacity-0 transition hover:text-rose group-hover/image:opacity-100"
                    aria-label="Remove image"
                  >
                    <X size={10} />
                  </button>
                </motion.div>
              ))}
              {reading ? <div className="h-16 w-16 animate-pulse rounded-lg bg-overlay/5" /> : null}
            </div>
          ) : null}

          <textarea
            id="composer-input"
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder={
              busy
                ? "Reply in progress — write the next message to queue it…"
                : model
                  ? `Message ${model.name.split(" ").slice(0, 3).join(" ")}…`
                  : "Ask anything — Constellation picks the best free model…"
            }
            className="scroll-thin block max-h-[190px] w-full resize-none bg-transparent px-4 pb-1 pt-3.5 text-[14px] leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
          />

          <div className="flex items-center gap-1.5 px-2 pb-2 pt-1">
            <button
              onClick={() => setModal("models")}
              className="group/model flex min-w-0 items-center gap-1.5 rounded-lg border border-line bg-surface-4 px-2 py-1.5 text-[11px] text-zinc-300 transition-colors hover:border-[#3a3c49] hover:bg-surface-5"
              title="Switch model (⌘K)"
            >
              {model ? <ProviderMark provider={model.provider} size="xs" /> : <Zap size={11} />}
              <span className="max-w-[150px] truncate">{model?.name ?? "Select model"}</span>
              {model?.limit ? (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
              ) : null}
              <ChevronDown size={10} className="shrink-0 text-zinc-500 transition group-hover/model:text-zinc-300" />
            </button>

            <button
              onClick={() => void setAutoRoute(!autoRoute)}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-1.5 py-1.5 text-[10px] transition-colors",
                autoRoute
                  ? "border-[#3ddc97]/25 bg-[#3ddc97]/[0.07] text-mint"
                  : "border-line bg-surface-4 text-zinc-500 hover:text-zinc-300",
              )}
              title="Automatically fail over to the best model when a limit is hit"
            >
              <Zap size={10} />
              auto
            </button>

            <button
              onClick={() => setModal("snippets")}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
              title="Snippets (⌘⇧S)"
            >
              <Braces size={14} />
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-overlay/5 hover:text-zinc-200"
              title="Attach image"
            >
              <Paperclip size={14} />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files) void addFiles(event.target.files);
                event.target.value = "";
              }}
            />

            {settings.toolsEnabled ? (
              <span className="hidden items-center gap-1 rounded-md border border-line px-1.5 py-1 text-[9px] uppercase tracking-wider text-zinc-600 sm:inline-flex">
                <Wrench size={9} /> tools
              </span>
            ) : null}

            <div className="ml-auto flex items-center gap-2">
              {draft ? (
                <span className="hidden text-[10px] tabular-nums text-zinc-600 sm:inline">
                  ~{tokensEstimate} tok
                </span>
              ) : best && autoRoute ? (
                <span className="hidden max-w-[190px] truncate text-[10px] text-zinc-600 sm:inline">
                  best now · {best.model.name}
                </span>
              ) : null}

              {busy && (draft.trim() || attachments.length) ? (
                <button
                  onClick={() => void submit()}
                  className="grid h-8 w-8 place-items-center rounded-xl border border-line-2 bg-surface-4 text-zinc-300 transition-colors hover:bg-surface-5 hover:text-bone"
                  title="Queue message"
                  aria-label="Queue message"
                >
                  <ListPlus size={14} />
                </button>
              ) : null}
              {busy ? (
                <button
                  onClick={stop}
                  className="grid h-8 w-8 place-items-center rounded-xl border border-line-2 bg-surface-5 text-zinc-200 transition-colors hover:bg-surface-5"
                  title="Stop generating"
                >
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <motion.button
                  id="composer-send"
                  onClick={() => void submit()}
                  disabled={!draft.trim() && !attachments.length}
                  whileTap={{ scale: 0.94 }}
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-xl transition-colors duration-200",
                    draft.trim() || attachments.length
                      ? "bg-bone text-on-bone hover:bg-paper"
                      : "cursor-not-allowed border border-line bg-surface-4 text-zinc-600",
                  )}
                  title="Send"
                >
                  <ArrowUp size={15} strokeWidth={2.5} />
                </motion.button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-1.5 hidden items-center justify-center gap-2 text-[9.5px] text-zinc-600 sm:flex">
          <span>
            <kbd className="rounded border border-line-2 bg-surface-4 px-1 py-px font-sans">↵</kbd> send
          </span>
          <span className="opacity-40">·</span>
          <span>
            <kbd className="rounded border border-line-2 bg-surface-4 px-1 py-px font-sans">⇧↵</kbd> newline
          </span>
          <span className="opacity-40">·</span>
          <span>
            <kbd className="rounded border border-line-2 bg-surface-4 px-1 py-px font-sans">⌘K</kbd> models
          </span>
          <span className="opacity-40">·</span>
          <span>
            <kbd className="rounded border border-line-2 bg-surface-4 px-1 py-px font-sans">⌘2</kbd> compare
          </span>
          <span className="opacity-40">·</span>
          <span>
            <kbd className="rounded border border-line-2 bg-surface-4 px-1 py-px font-sans">⌘3</kbd> build
          </span>
        </div>
      </div>
    </div>
  );
}

import { Fragment, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Braces,
  Check,
  Clock3,
  Copy,
  GitBranch,
  QrCode,
  Share2,
  GitCompare,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";
import type { BuildVersion } from "@/lib/store";
import type { ChatMessage, LimitHistoryEntry } from "@/lib/types";
import { cn, copyText, formatTokens, relativeTime } from "@/lib/utils";

/* ── Shell ─────────────────────────────────────────────────────────────── */

function Sheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  wide,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.99 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            onClick={(event) => event.stopPropagation()}
            className={cn(
              "glass-deep flex max-h-[min(86vh,760px)] w-full flex-col overflow-hidden rounded-2xl",
              wide ? "max-w-[980px]" : "max-w-[720px]",
            )}
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <header className="flex items-start gap-3 border-b border-line-2 px-4 py-3">
              <div className="min-w-0">
                <h2 className="font-display text-[13px] font-semibold tracking-[-0.01em] text-bone">{title}</h2>
                {subtitle ? <p className="mt-0.5 text-[10.5px] text-mute-2">{subtitle}</p> : null}
              </div>
              <button
                onClick={onClose}
                className="ml-auto grid h-7 w-7 place-items-center rounded-md text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                aria-label="Close"
              >
                <X size={14} />
              </button>
            </header>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
            {footer ? <div className="border-t border-line-2 px-4 py-2.5">{footer}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-2 px-4 py-8 text-center text-[11.5px] text-mute-2">
      {children}
    </div>
  );
}

/* ── Context inspector ─────────────────────────────────────────────────── */

const tokenEstimate = (message: ChatMessage) => Math.ceil((message.content?.length ?? 0) / 3.6) + 6;

function ContextInspector() {
  const open = useApp((s) => s.modal === "context");
  const setModal = useApp((s) => s.setModal);
  const conversation = useApp((s) => s.conversation);
  const context = useApp((s) => s.context);
  const models = useApp((s) => s.models);
  const togglePin = useApp((s) => s.togglePin);
  const forkThread = useApp((s) => s.forkThread);
  const toast = useApp((s) => s.toast);

  const messages = conversation?.messages ?? [];
  const pinned = messages.filter((m) => m.pinned);
  const cutoff = conversation?.compactedUpTo ?? 0;
  const rows = messages
    .map((message, index) => ({ message, index, tokens: tokenEstimate(message) }))
    .reverse();
  const total = rows.reduce((sum, row) => sum + row.tokens, 0);
  const pct = context?.pct ?? 0;

  const copyBrief = async () => {
    if (!conversation?.brief) {
      toast({ title: "No brief yet", detail: "Compact the thread first to create a continuity brief.", tone: "warn" });
      return;
    }
    if (await copyText(conversation.brief)) {
      toast({ title: "Brief copied", detail: "Paste it into any model to resume outside Constellation.", tone: "success" });
    }
  };

  return (
    <Sheet
      open={open}
      onClose={() => setModal(null)}
      title="Context inspector"
      subtitle={
        conversation
          ? `${messages.length} turns · ${conversation.modelKey.split(":")[1] ?? conversation.modelKey} · ${pct}% of window`
          : "No thread loaded"
      }
      wide
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={copyBrief}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-[11px] text-mute transition hover:border-overlay/15 hover:text-bone"
          >
            <Copy size={11} /> Copy continuity brief
          </button>
          <button
            onClick={() => void forkThread()}
            disabled={!conversation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-[11px] text-mute transition hover:border-overlay/15 hover:text-bone disabled:opacity-40"
          >
            <GitBranch size={11} /> Fork whole thread
          </button>
          <span className="ml-auto text-[10px] text-mute-2">
            {pinned.length} pinned · compaction keeps the most recent turns verbatim
          </span>
        </div>
      }
    >
      {!conversation || !messages.length ? (
        <EmptyLine>Start a thread to see what each turn costs.</EmptyLine>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Est. tokens", value: formatTokens(total), hint: "all turns" },
              { label: "Window used", value: `${pct}%`, hint: context ? `${formatTokens(context.tokens)} / ${formatTokens(context.limit)}` : "—" },
              { label: "Pinned", value: String(pinned.length), hint: "survive compaction" },
              { label: "Compacted", value: String(cutoff), hint: "turns folded into brief" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                <div className="text-[9px] uppercase tracking-[0.14em] text-mute-2">{stat.label}</div>
                <div className="mt-0.5 font-display text-[15px] font-medium tabular-nums text-bone">{stat.value}</div>
                <div className="text-[9.5px] text-mute-2/70">{stat.hint}</div>
              </div>
            ))}
          </div>

          {conversation.brief ? (
            <div className="rounded-lg border border-sky/20 bg-sky/[0.04] px-3 py-2">
              <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-sky/80">Continuity brief</div>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[11.5px] leading-relaxed text-bone-dim/80">
                {conversation.brief}
              </p>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-xl border border-line">
            {rows.map(({ message, index, tokens }) => {
              const model = models.find((m) => m.key === message.modelKey);
              const compacted = index < cutoff && !message.pinned;
              return (
                <div
                  key={message.id}
                  className={cn(
                    "flex items-start gap-2.5 border-b border-line px-3 py-2.5 last:border-0",
                    compacted ? "opacity-55" : "hover:bg-overlay/[2%]",
                  )}
                >
                  <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-[9.5px] text-mute-2/60">
                    {index + 1}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 shrink-0 rounded px-1 py-px text-[8.5px] font-semibold uppercase tracking-wider",
                      message.role === "user" ? "bg-overlay/7 text-bone-dim" : "bg-brand/12 text-brand-soft",
                    )}
                  >
                    {message.role === "user" ? "you" : "ai"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[11.5px] leading-relaxed text-bone-dim/85">
                      {message.content || "(empty)"}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[9px] text-mute-2/70">
                      <span className="tabular-nums">~{tokens.toLocaleString()} tok</span>
                      {model ? <span>{model.name}</span> : null}
                      <span>{relativeTime(message.createdAt)}</span>
                      {message.pinned ? <span className="text-amber">pinned</span> : null}
                      {compacted ? <span className="text-mute-2/60">in brief</span> : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      onClick={() => void togglePin(message.id)}
                      title={message.pinned ? "Unpin turn" : "Pin turn to context"}
                      className={cn(
                        "grid h-6 w-6 place-items-center rounded-md transition hover:bg-overlay/5",
                        message.pinned ? "text-amber" : "text-mute-2 hover:text-bone",
                      )}
                    >
                      {message.pinned ? <PinOff size={11} /> : <Pin size={11} />}
                    </button>
                    <button
                      onClick={() => {
                        setModal(null);
                        void forkThread(message.id);
                      }}
                      title="Branch the thread from here"
                      className="grid h-6 w-6 place-items-center rounded-md text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                    >
                      <GitBranch size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* ── Quota timeline ────────────────────────────────────────────────────── */

function dayLabel(at: number): string {
  const date = new Date(at);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(date, today)) return "Today";
  if (same(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function QuotaTimeline() {
  const open = useApp((s) => s.modal === "limits");
  const setModal = useApp((s) => s.setModal);
  const history = useApp((s) => s.limitHistory);
  const limits = useApp((s) => s.limits);
  const clearLimit = useApp((s) => s.clearLimit);

  const groups = useMemo(() => {
    const map = new Map<string, LimitHistoryEntry[]>();
    for (const entry of [...history].reverse()) {
      const label = dayLabel(entry.at);
      map.set(label, [...(map.get(label) ?? []), entry]);
    }
    return [...map.entries()];
  }, [history]);

  const byModel = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of history) map.set(entry.key, (map.get(entry.key) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [history]);

  return (
    <Sheet
      open={open}
      onClose={() => setModal(null)}
      title="Quota timeline"
      subtitle={`${history.length} cooldowns recorded on this machine · resets are exact`}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-line bg-surface-2 px-3 py-2">
            <div className="text-[9px] uppercase tracking-[0.14em] text-mute-2">Active now</div>
            <div className="mt-0.5 font-display text-[15px] tabular-nums text-bone">{limits.length}</div>
          </div>
          <div className="rounded-lg border border-line bg-surface-2 px-3 py-2">
            <div className="text-[9px] uppercase tracking-[0.14em] text-mute-2">Most hit model</div>
            <div className="mt-0.5 truncate font-display text-[12px] text-bone">
              {byModel[0] ? byModel[0][0].split(":").slice(1).join(":") : "None yet"}
            </div>
          </div>
        </div>

        {limits.length ? (
          <div>
            <div className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">Cooling down</div>
            <div className="space-y-1.5">
              {limits.map((entry) => (
                <div key={entry.key} className="flex items-center gap-2 rounded-lg border border-amber/20 bg-amber/[0.04] px-3 py-2">
                  <Clock3 size={12} className="shrink-0 text-amber" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] text-bone-dim">{entry.model}</div>
                    <div className="text-[9.5px] text-mute-2">
                      {entry.window} window · resets {new Date(entry.resetAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <button
                    onClick={() => void clearLimit(entry.key)}
                    className="rounded-md border border-line bg-surface-3 px-1.5 py-1 text-[9.5px] text-mute transition hover:text-bone"
                  >
                    Clear
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {groups.length ? (
          <div className="space-y-4">
            {groups.map(([label, entries]) => (
              <div key={label}>
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">{label}</span>
                  <span className="h-px flex-1 bg-line" />
                  <span className="text-[9px] text-mute-2/60">{entries.length}</span>
                </div>
                <div className="space-y-1">
                  {entries.map((entry, index) => (
                    <div
                      key={`${entry.key}-${entry.resetAt}-${index}`}
                      className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-1.5"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber/70" />
                      <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-bone-dim/85">
                        {entry.key}
                      </span>
                      <span className="shrink-0 rounded border border-line bg-surface-3 px-1 py-px text-[8.5px] uppercase tracking-wider text-mute-2">
                        {entry.window}
                      </span>
                      <span className="shrink-0 text-[9.5px] tabular-nums text-mute-2/70">
                        {new Date(entry.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyLine>
            No cooldowns recorded yet. Every limit the router sees is logged here with its exact reset time, so you can
            spot the pattern instead of guessing.
          </EmptyLine>
        )}
      </div>
    </Sheet>
  );
}

/* ── Snippet library ───────────────────────────────────────────────────── */

function SnippetLibrary() {
  const open = useApp((s) => s.modal === "snippets");
  const setModal = useApp((s) => s.setModal);
  const snippets = useApp((s) => s.snippets);
  const draft = useApp((s) => s.draft);
  const saveSnippet = useApp((s) => s.saveSnippet);
  const deleteSnippet = useApp((s) => s.deleteSnippet);
  const insertSnippet = useApp((s) => s.insertSnippet);
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setBody("");
      setFormOpen(false);
      setQuery("");
    }
  }, [open]);

  const filtered = snippets.filter((snippet) => {
    const q = query.trim().toLowerCase();
    return !q || snippet.title.toLowerCase().includes(q) || snippet.body.toLowerCase().includes(q);
  });

  const submit = () => {
    if (!body.trim()) return;
    saveSnippet(title, body);
    setFormOpen(false);
    setTitle("");
    setBody("");
  };

  return (
    <Sheet
      open={open}
      onClose={() => setModal(null)}
      title="Snippets"
      subtitle="Reusable prompts with {{variables}}. Insert into the active composer."
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-mute-2">
            {snippets.length} saved · stored on this machine only
          </span>
          <button
            onClick={() => {
              setFormOpen(true);
              setBody(draft);
              setTitle("");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-[11px] text-mute transition hover:border-overlay/15 hover:text-bone"
          >
            <Plus size={11} /> Save current draft
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search snippets"
          className="h-8 w-full rounded-lg border border-line bg-surface-2 px-2.5 text-[11.5px] text-bone outline-none transition placeholder:text-mute-2/60 focus:border-brand/40"
        />

        {formOpen ? (
          <div className="rounded-xl border border-brand/30 bg-brand/[0.04] p-2.5">
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Title"
              className="h-8 w-full rounded-md border border-line bg-surface-2 px-2 text-[11.5px] text-bone outline-none focus:border-brand/40"
            />
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Body — use {{topic}} for variables"
              rows={4}
              className="mt-1.5 w-full resize-y rounded-md border border-line bg-surface-2 px-2 py-1.5 text-[11.5px] leading-relaxed text-bone outline-none focus:border-brand/40"
            />
            <div className="mt-1.5 flex items-center gap-1.5">
              <button
                onClick={submit}
                disabled={!body.trim()}
                className="inline-flex items-center gap-1 rounded-md bg-bone px-2.5 py-1 text-[10.5px] font-semibold text-on-bone transition hover:bg-paper disabled:opacity-40"
              >
                <Check size={10} /> Save snippet
              </button>
              <button
                onClick={() => setFormOpen(false)}
                className="rounded-md px-2 py-1 text-[10.5px] text-mute-2 transition hover:text-bone"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {filtered.length ? (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {filtered.map((snippet) => (
              <div key={snippet.id} className="group rounded-xl border border-line bg-surface-2 p-2.5">
                <div className="flex items-start gap-1.5">
                  <Braces size={11} className="mt-0.5 shrink-0 text-brand-soft/70" />
                  <div className="min-w-0 flex-1 text-[11.5px] font-medium text-bone-dim">{snippet.title}</div>
                  <button
                    onClick={() => deleteSnippet(snippet.id)}
                    className="grid h-5 w-5 place-items-center rounded text-mute-2/50 opacity-0 transition group-hover:opacity-100 hover:bg-overlay/5 hover:text-rose"
                    title="Delete snippet"
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
                <p className="mt-1 line-clamp-3 text-[10.5px] leading-relaxed text-mute-2">{snippet.body}</p>
                <button
                  onClick={() => insertSnippet(snippet.id)}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-line bg-surface-3 px-1.5 py-1 text-[9.5px] text-mute transition hover:border-overlay/15 hover:text-bone"
                >
                  <ArrowRight size={9} /> Insert
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyLine>No snippets match. Save your current draft to start the library.</EmptyLine>
        )}
      </div>
    </Sheet>
  );
}

/* ── Branch compare ────────────────────────────────────────────────────── */

function BranchCompare() {
  const open = useApp((s) => s.modal === "branch");
  const setModal = useApp((s) => s.setModal);
  const conversation = useApp((s) => s.conversation);
  const conversations = useApp((s) => s.conversations);
  const models = useApp((s) => s.models);
  const loadConversation = useApp((s) => s.loadConversation);
  const mergeThreads = useApp((s) => s.mergeThreads);
  const setSurface = useApp((s) => s.setSurface);
  const [otherId, setOtherId] = useState<string>("");
  const [mergeId, setMergeId] = useState<string>("");
  const [other, setOther] = useState<ChatMessage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [merging, setMerging] = useState(false);

  const candidates = conversations.filter((item) => {
    if (!conversation) return false;
    if (item.id === conversation.id) return false;
    return item.parentId === conversation.id || item.parentId === conversation.parentId;
  });
  const allOthers = conversations.filter((item) => item.id !== conversation?.id);

  useEffect(() => {
    if (!open) return;
    setOtherId(candidates[0]?.id ?? "");
    setMergeId(candidates[0]?.id ?? allOthers[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, conversation?.id]);

  useEffect(() => {
    if (!otherId) {
      setOther(null);
      return;
    }
    let alive = true;
    setLoading(true);
    api
      .conversation(otherId)
      .then((data) => {
        if (alive) setOther(data.conversation.messages);
      })
      .catch(() => {
        if (alive) setOther(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [otherId]);

  const currentAnswer = [...(conversation?.messages ?? [])].reverse().find((m) => m.role === "assistant");
  const otherAnswer = [...(other ?? [])].reverse().find((m) => m.role === "assistant");
  const label = (key?: string) => models.find((m) => m.key === key)?.name ?? key?.split(":").slice(1).join(":") ?? "";

  return (
    <Sheet
      open={open}
      onClose={() => setModal(null)}
      title="Compare branches"
      subtitle="Two futures from the same thread, side by side."
      wide
    >
      {!conversation ? (
        <EmptyLine>Open a thread first.</EmptyLine>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
              <div className="text-[9px] uppercase tracking-[0.14em] text-mute-2">This branch</div>
              <div className="truncate text-[11.5px] text-bone-dim">{conversation.title}</div>
            </div>
            <GitCompare size={14} className="shrink-0 text-mute-2" />
            <div className="min-w-0 flex-1">
              <label className="mb-1 block text-[9px] uppercase tracking-[0.14em] text-mute-2">Compare with</label>
              <select
                value={otherId}
                onChange={(event) => setOtherId(event.target.value)}
                className="h-[30px] w-full rounded-lg border border-line bg-surface-2 px-2 text-[11px] text-bone-dim outline-none focus:border-brand/40"
              >
                {candidates.length ? (
                  candidates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))
                ) : (
                  <option value="">No forks yet</option>
                )}
              </select>
            </div>
          </div>

          {!candidates.length ? (
            <EmptyLine>
              No forks of this thread yet. Fork from any turn (context inspector or canvas) to compare branches side by side; you can still merge with another thread below.
            </EmptyLine>
          ) : null}
          {(
            <>
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-2.5 py-2">
              <span className="text-[10px] leading-relaxed text-mute">
                Merge this thread with any other: shared turns are kept once and the rest interleave by time.
              </span>
              <select
                value={mergeId}
                onChange={(event) => setMergeId(event.target.value)}
                aria-label="Thread to merge with"
                className="h-[28px] min-w-[140px] flex-1 rounded-lg border border-line bg-surface-1 px-2 text-[10.5px] text-bone-dim outline-none focus:border-brand/40"
              >
                {allOthers.length ? (
                  allOthers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} · {item.messageCount} msg
                    </option>
                  ))
                ) : (
                  <option value="">No other threads yet</option>
                )}
              </select>
              <button
                onClick={() => {
                  if (!mergeId || merging) return;
                  setMerging(true);
                  setModal(null);
                  void mergeThreads(mergeId).finally(() => setMerging(false));
                }}
                disabled={!mergeId || merging}
                className="inline-flex items-center gap-1.5 rounded-lg bg-bone px-2.5 py-1.5 text-[10.5px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-40"
              >
                Merge into a new thread <ArrowRight size={9} />
              </button>
            </div>
            {candidates.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { title: conversation.title, answer: currentAnswer, id: conversation.id },
                { title: candidates.find((c) => c.id === otherId)?.title ?? "Branch", answer: otherAnswer, id: otherId },
              ].map((side, index) => (
                <div key={index} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface-2">
                  <div className="flex items-center gap-1.5 border-b border-line px-2.5 py-1.5">
                    <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-mute-2">
                      {index === 0 ? "A · current" : "B · branch"}
                    </span>
                    <span className="truncate text-[10px] text-mute-2/60">{side.title}</span>
                  </div>
                  <div className="min-h-0 flex-1 px-2.5 py-2">
                    {loading && index === 1 ? (
                      <div className="py-6 text-center text-[10.5px] text-mute-2">Loading branch…</div>
                    ) : side.answer ? (
                      <>
                        <div className="mb-1 text-[9.5px] text-brand-soft">{label(side.answer.modelKey)}</div>
                        <p className="max-h-[280px] overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-bone-dim/85">
                          {side.answer.content.slice(0, 2600)}
                        </p>
                      </>
                    ) : (
                      <div className="py-6 text-center text-[10.5px] text-mute-2">No answer on this branch yet.</div>
                    )}
                  </div>
                  <div className="border-t border-line px-2.5 py-1.5">
                    <button
                      onClick={() => {
                        setModal(null);
                        void loadConversation(side.id);
                        setSurface("chat");
                      }}
                      className="inline-flex items-center gap-1 text-[10px] text-mute transition hover:text-bone"
                    >
                      Open branch <ArrowRight size={9} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            ) : null}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

/* ── Version diff ──────────────────────────────────────────────────────── */

type DiffLine = { type: "same" | "add" | "remove"; text: string; oldNo?: number; newNo?: number };

function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split("\n").slice(0, 600);
  const b = after.split("\n").slice(0, 600);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i], oldNo: i + 1, newNo: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: "remove", text: a[i], oldNo: i + 1 });
      i += 1;
    } else {
      out.push({ type: "add", text: b[j], newNo: j + 1 });
      j += 1;
    }
  }
  while (i < a.length) {
    out.push({ type: "remove", text: a[i], oldNo: i + 1 });
    i += 1;
  }
  while (j < b.length) {
    out.push({ type: "add", text: b[j], newNo: j + 1 });
    j += 1;
  }
  return out;
}

function VersionDiff() {
  const open = useApp((s) => s.modal === "diff");
  const setModal = useApp((s) => s.setModal);
  const builder = useApp((s) => s.builder);
  const restoreBuildVersion = useApp((s) => s.restoreBuildVersion);

  const index = builder.versions.findIndex((v) => v.id === builder.activeVersionId);
  const active: BuildVersion | undefined = index >= 0 ? builder.versions[index] : builder.versions[0];
  const previous: BuildVersion | undefined = builder.versions[index + 1] ?? builder.versions[1];
  const lines = useMemo(
    () => (active && previous ? diffLines(previous.code, active.code) : []),
    [active, previous],
  );
  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const line of lines) {
      if (line.type === "add") added += 1;
      if (line.type === "remove") removed += 1;
    }
    return { added, removed };
  }, [lines]);

  return (
    <Sheet
      open={open}
      onClose={() => setModal(null)}
      title="Build versions"
      subtitle={
        active && previous
          ? `${previous.modelName} → ${active.modelName} · +${stats.added} / −${stats.removed} lines`
          : "Two versions are needed to diff."
      }
      wide
      footer={
        previous ? (
          <button
            onClick={() => restoreBuildVersion(previous.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-[11px] text-mute transition hover:border-overlay/15 hover:text-bone"
          >
            <RotateCcw size={11} /> Restore previous version
          </button>
        ) : null
      }
    >
      {!active || !previous ? (
        <EmptyLine>Build the same app twice (change the brief and run again) to compare versions here.</EmptyLine>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {[previous, active].map((version, i) => (
              <div key={version.id} className="rounded-lg border border-line bg-surface-2 px-3 py-2">
                <div className="text-[9px] uppercase tracking-[0.14em] text-mute-2">
                  {i === 0 ? "Previous" : "Current"}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-bone-dim">{version.brief}</div>
                <div className="mt-0.5 text-[9.5px] text-mute-2">
                  {version.modelName} · {relativeTime(version.createdAt)}
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-surface-0 font-mono text-[10.5px] leading-[1.55]">
            <div className="max-h-[420px] overflow-auto">
              {lines.map((line, n) => (
                <div
                  key={n}
                  className={cn(
                    "flex gap-2 px-2 py-px",
                    line.type === "add" && "bg-mint/[0.07] text-mint",
                    line.type === "remove" && "bg-rose/[0.07] text-rose/90",
                    line.type === "same" && "text-bone-dim/65",
                  )}
                >
                  <span className="w-8 shrink-0 select-none text-right text-mute-2/40">{line.oldNo ?? ""}</span>
                  <span className="w-8 shrink-0 select-none text-right text-mute-2/40">{line.newNo ?? ""}</span>
                  <span className="w-2 shrink-0 select-none text-mute-2/50">
                    {line.type === "add" ? "+" : line.type === "remove" ? "−" : " "}
                  </span>
                  <span className="whitespace-pre-wrap break-all">{line.text || " "}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* ── Share dialog ──────────────────────────────────────────────────────── */

const TTL_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: "1 hour", value: 60 * 60_000 },
  { label: "1 day", value: 24 * 60 * 60_000 },
  { label: "7 days", value: 7 * 24 * 60 * 60_000 },
  { label: "Never", value: null },
];

function SharePanel() {
  const open = useApp((s) => s.modal === "share");
  const setModal = useApp((s) => s.setModal);
  const conversation = useApp((s) => s.conversation);
  const toast = useApp((s) => s.toast);
  const [ttl, setTtl] = useState<number | null>(TTL_OPTIONS[1].value);
  const [result, setResult] = useState<{ token: string; url: string; expiresAt: number | null } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setQr(null);
    setError(null);
    setBusy(false);
  }, [open]);

  useEffect(() => {
    if (!result?.url) return;
    let cancelled = false;
    import("qrcode")
      .then((mod) =>
        mod.toDataURL(result.url, {
          width: 220,
          margin: 1,
          color: { dark: "#08090cff", light: "#f1f0eaff" },
        }),
      )
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [result?.url]);

  const create = async () => {
    if (!conversation || busy) return;
    setBusy(true);
    setError(null);
    setQr(null);
    try {
      const data = await api.createShare(conversation.id, ttl);
      setResult({ token: data.token, url: data.url, expiresAt: data.expiresAt });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!result || busy) return;
    setBusy(true);
    try {
      await api.revokeShare(result.token);
      setResult(null);
      setQr(null);
      toast({ title: "Share link revoked", detail: "The old link no longer opens.", tone: "success" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={() => setModal(null)}
      title="Share thread"
      subtitle="A read-only HTML snapshot served from this machine — no account needed."
    >
      {!conversation ? (
        <EmptyLine>Open a thread before creating a share link.</EmptyLine>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-[11px] font-medium text-bone-dim">Link expires after</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TTL_OPTIONS.map((option) => (
                <button
                  key={option.label}
                  onClick={() => setTtl(option.value)}
                  aria-pressed={ttl === option.value}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-[10.5px] transition",
                    ttl === option.value
                      ? "border-brand/40 bg-brand/[0.08] text-bone"
                      : "border-line text-mute hover:border-overlay/15 hover:text-bone-dim",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                onClick={() => void create()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-bone px-3 py-1.5 text-[11px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-50"
              >
                <Share2 size={11} /> {busy ? "Creating…" : result ? "Create new link" : "Create link"}
              </button>
              <span className="text-[9.5px] text-mute-2">
                Anyone who can reach this server can read the snapshot while it exists.
              </span>
            </div>
            {error ? <div className="mt-2 text-[10.5px] text-rose">{error}</div> : null}
          </div>

          {result ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-bone-dim">
                  <Check size={12} className="text-mint" /> Link ready
                </div>
                <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-line bg-surface-0 px-2 py-1.5">
                  <input
                    readOnly
                    value={result.url}
                    onFocus={(event) => event.currentTarget.select()}
                    className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-bone-dim outline-none"
                    aria-label="Share link"
                  />
                  <button
                    onClick={async () => {
                      if (await copyText(result.url)) toast({ title: "Share link copied", tone: "success" });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-[10px] text-mute transition hover:text-bone"
                  >
                    <Copy size={10} /> Copy
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2 text-[10px] text-mute-2">
                  <Clock3 size={10} />
                  {result.expiresAt
                    ? `Expires ${new Date(result.expiresAt).toLocaleString()}`
                    : "This link never expires until revoked"}
                </div>
                <button
                  onClick={() => void revoke()}
                  disabled={busy}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-rose/25 bg-rose/[0.04] px-2.5 py-1.5 text-[10px] text-rose transition hover:bg-rose/[0.08] disabled:opacity-50"
                >
                  <Trash2 size={10} /> Revoke link
                </button>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-surface-2 p-3">
                {qr ? (
                  <img src={qr} alt="QR code for the share link" className="h-[150px] w-[150px] rounded-lg" />
                ) : (
                  <div className="grid h-[150px] w-[150px] place-items-center text-mute-2">
                    <QrCode size={30} />
                  </div>
                )}
                <div className="mt-1.5 text-[9px] text-mute-2">Scan to open</div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}

/* ── Mount ─────────────────────────────────────────────────────────────── */

export function Panels() {
  return (
    <Fragment>
      <ContextInspector />
      <QuotaTimeline />
      <SnippetLibrary />
      <BranchCompare />
      <VersionDiff />
      <SharePanel />
    </Fragment>
  );
}

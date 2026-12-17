import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Columns3,
  FlaskConical,
  Hammer,
  Layers,
  MessageSquare,
  Plus,
  Search,
  Settings2,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, relativeTime, truncate } from "@/lib/utils";
import type { Surface } from "@/lib/types";
import { ProviderMark } from "./ProviderMark";
import { Logo } from "./Logo";

const NAV: Array<{ id: Surface; label: string; hint: string; icon: typeof MessageSquare }> = [
  { id: "chat", label: "Chat", hint: "⌘1", icon: MessageSquare },
  { id: "playground", label: "Playground", hint: "⌘2", icon: Columns3 },
  { id: "builder", label: "App Builder", hint: "⌘3", icon: Hammer },
  { id: "forge", label: "Forge", hint: "⌘4", icon: FlaskConical },
  { id: "team", label: "Agent team", hint: "⌘5", icon: Users },
];

function useIsDesktop() {
  const [desktop, setDesktop] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return desktop;
}

export function Sidebar() {
  const conversations = useApp((s) => s.conversations);
  const conversation = useApp((s) => s.conversation);
  const providers = useApp((s) => s.providers);
  const models = useApp((s) => s.models);
  const sidebarOpen = useApp((s) => s.sidebarOpen);
  const sidebarWidth = useApp((s) => s.sidebarWidth);
  const sidebarCollapsed = useApp((s) => s.sidebarCollapsed);
  const surface = useApp((s) => s.surface);
  const toggleSidebar = useApp((s) => s.toggleSidebar);
  const setSidebarWidth = useApp((s) => s.setSidebarWidth);
  const persistSidebar = useApp((s) => s.persistSidebar);
  const resetSidebarWidth = useApp((s) => s.resetSidebarWidth);
  const newChat = useApp((s) => s.newChat);
  const loadConversation = useApp((s) => s.loadConversation);
  const deleteConversation = useApp((s) => s.deleteConversation);
  const setModal = useApp((s) => s.setModal);
  const setSurface = useApp((s) => s.setSurface);
  const setPaletteSeed = useApp((s) => s.setPaletteSeed);

  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ x: number; width: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const isDesktop = useIsDesktop();
  const collapsed = sidebarCollapsed && isDesktop;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) => c.title.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q),
    );
  }, [conversations, query]);

  const usable = providers.filter((p) => p.usable);
  const freeModels = models.filter((m) => m.free).length;

  const openThread = (id: string) => {
    void loadConversation(id);
    setSurface("chat");
  };

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best-effort (synthetic events, older engines) */
    }
    dragRef.current = { x: event.clientX, width: sidebarWidth };
    setDragging(true);
    document.body.classList.add("sidebar-resizing");
  };

  const onResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start) return;
    setSidebarWidth(start.width + (event.clientX - start.x));
  };

  const endResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    document.body.classList.remove("sidebar-resizing");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    persistSidebar();
  };

  const expand = () => {
    useApp.getState().setSidebarCollapsed(false);
    setTimeout(() => searchRef.current?.focus(), 220);
  };

  return (
    <>
      <AnimatePresence>
        {sidebarOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={toggleSidebar}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          />
        ) : null}
      </AnimatePresence>

      <aside
        style={{ width: isDesktop ? (collapsed ? 68 : sidebarWidth) : Math.min(344, sidebarWidth) }}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex shrink-0 flex-col border-r border-line bg-surface-1 transition-[width,transform] duration-[240ms] ease-out lg:static lg:z-0 lg:translate-x-0",
          dragging && "transition-none",
          sidebarOpen ? "max-lg:translate-x-0" : "max-lg:-translate-x-full",
        )}
      >
        {/* Header */}
        <div
          className={cn(
            "flex items-center gap-2.5 pb-4 pt-4",
            collapsed ? "justify-center px-0" : "px-4",
          )}
        >
          <Logo size={28} />
          {collapsed ? null : (
            <>
              <div className="min-w-0 flex-1">
                <div className="font-display text-[13px] font-semibold tracking-[-0.02em] text-bone">
                  Constellation
                </div>
                <div className="text-[9.5px] uppercase tracking-[0.16em] text-mute-2">
                  unified free ai
                </div>
              </div>
            </>
          )}
          <button
            onClick={toggleSidebar}
            className="grid h-7 w-7 place-items-center rounded-md text-mute transition-colors hover:bg-overlay/5 hover:text-bone lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={15} />
          </button>
        </div>

        {/* New thread */}
        <div className={collapsed ? "px-2" : "px-3"}>
          {collapsed ? (
            <button
              onClick={() => {
                newChat();
                setSurface("chat");
              }}
              aria-label="New thread"
              title="New thread ⌘⇧O"
              className="mx-auto grid h-9 w-9 place-items-center rounded-[10px] bg-bone text-on-bone transition-colors hover:bg-paper"
            >
              <Plus size={15} strokeWidth={2.6} />
            </button>
          ) : (
            <motion.button
              onClick={() => {
                newChat();
                setSurface("chat");
              }}
              whileTap={{ scale: 0.985 }}
              className="group flex w-full items-center gap-2 rounded-[10px] bg-bone px-3 py-[7px] text-[12px] font-semibold text-on-bone shadow-[0_10px_28px_-18px_rgba(0,0,0,0.9)] transition-colors hover:bg-paper"
            >
              <Plus size={13.5} strokeWidth={2.6} />
              New thread
              <span className="ml-auto rounded-[5px] border border-on-bone/15 px-1 py-px text-[9px] font-medium text-on-bone/45">
                ⌘⇧O
              </span>
            </motion.button>
          )}
        </div>

        {/* Workspace nav */}
        <nav aria-label="Workspaces" className={cn(collapsed ? "mt-4 px-2" : "mt-5 px-2")}>
          <div
            className={cn(
              "flex items-center justify-between pb-1.5",
              collapsed ? "justify-center px-0" : "px-2.5",
            )}
          >
            {collapsed ? (
              <span className="h-px w-5 bg-line" />
            ) : (
              <>
                <span className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-mute-2">
                  Workspace
                </span>
                <span className="text-[9px] text-mute-2/70">shared context</span>
              </>
            )}
          </div>
          <div className={cn("flex flex-col", collapsed ? "items-center gap-1" : "gap-0.5")}>
            {NAV.map((item) => {
              const active = surface === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setSurface(item.id)}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? `${item.label} ${item.hint}` : undefined}
                  title={collapsed ? `${item.label} ${item.hint}` : undefined}
                  className={cn(
                    "group relative flex items-center transition-colors",
                    collapsed
                      ? "h-9 w-9 justify-center rounded-[9px]"
                      : "h-[34px] w-full gap-2.5 rounded-lg pl-2.5 pr-2 text-left text-[12.5px]",
                    active
                      ? "bg-overlay/[5.5%] font-medium text-bone"
                      : "text-mute hover:bg-overlay/[3%] hover:text-bone-dim",
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="surface-active"
                      className={cn(
                        "absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-brand",
                        collapsed && "-left-1",
                      )}
                      transition={{ type: "spring", stiffness: 520, damping: 42 }}
                    />
                  ) : null}
                  <Icon
                    size={collapsed ? 15.5 : 14.5}
                    className={cn(
                      "shrink-0 transition-colors",
                      active ? "text-brand-soft" : "text-mute-2 group-hover:text-mute",
                    )}
                  />
                  {collapsed ? null : (
                    <>
                      <span className="flex-1">{item.label}</span>
                      {item.id !== "chat" && conversation ? (
                        <span
                          className="h-1 w-1 rounded-full bg-mint/70"
                          title="Uses this thread's context"
                        />
                      ) : null}
                      <span
                        className={cn(
                          "font-mono text-[9px] transition-opacity",
                          active ? "text-mute-2" : "text-mute-2 opacity-0 group-hover:opacity-100",
                        )}
                      >
                        {item.hint}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        <div className={cn("my-3 h-px bg-line", collapsed ? "mx-3" : "mx-4")} />

        {/* Search */}
        {collapsed ? (
          <button
            onClick={expand}
            title="Search threads"
            className="mx-auto grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface-3 text-mute-2 transition-colors hover:text-bone"
          >
            <Search size={13} />
          </button>
        ) : (
          <div className="px-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-[6px] transition-colors focus-within:border-overlay/20">
              <Search size={12} className="shrink-0 text-mute-2" />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && query.trim()) {
                    setPaletteSeed(query.trim());
                    setModal("palette");
                  }
                }}
                placeholder="Search threads · ↵ for all"
                className="w-full bg-transparent text-[11.5px] text-bone-dim placeholder:text-mute-2 focus:outline-none"
              />
              {query ? (
                <button onClick={() => setQuery("")} className="text-mute-2 hover:text-bone-dim">
                  <X size={11} />
                </button>
              ) : (
                <span className="shrink-0 font-mono text-[9px] text-mute-2/60">/</span>
              )}
            </div>
          </div>
        )}

        <div
          className={cn(
            "mt-4 flex items-center justify-between pb-1.5",
            collapsed ? "justify-center px-0" : "px-4",
          )}
        >
          {collapsed ? (
            <span className="h-px w-5 bg-line" />
          ) : (
            <>
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-mute-2">
                Threads
              </span>
              <span className="font-mono text-[9.5px] tabular-nums text-mute-2">
                {conversations.length}
              </span>
            </>
          )}
        </div>

        <div
          className={cn(
            "scroll-thin flex-1 overflow-y-auto pb-3",
            collapsed ? "px-2" : "px-2",
          )}
        >
          {filtered.length === 0 ? (
            <div
              className={cn(
                "mt-6 text-center text-[11px] leading-relaxed text-mute-2",
                collapsed ? "px-1 text-[10px]" : "px-3",
              )}
            >
              {conversations.length === 0 ? (
                collapsed ? (
                  "—"
                ) : (
                  <>
                    No threads yet.
                    <br />
                    Your first message starts one.
                  </>
                )
              ) : collapsed ? (
                "—"
              ) : (
                "Nothing matches that search."
              )}
            </div>
          ) : collapsed ? (
            <div className="flex flex-col items-center gap-1">
              {filtered.slice(0, 9).map((item) => {
                const model = models.find((m) => m.key === item.modelKey);
                const active = surface === "chat" && conversation?.id === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => openThread(item.id)}
                    title={`${item.title} · ${relativeTime(item.updatedAt)}`}
                    className={cn(
                      "grid h-9 w-9 place-items-center rounded-[9px] transition-colors",
                      active ? "bg-overlay/7" : "hover:bg-overlay/[4.5%]",
                    )}
                  >
                    {model ? (
                      <ProviderMark provider={model.provider} size="xs" muted={!active} />
                    ) : (
                      <span className="block h-[18px] w-[18px] rounded-md border border-overlay/10" />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-px">
              {filtered.map((item, index) => {
                const active = surface === "chat" && conversation?.id === item.id;
                const model = models.find((m) => m.key === item.modelKey);
                return (
                  <motion.div
                    key={item.id}
                    layout="position"
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: 0.24,
                      delay: Math.min(index * 0.02, 0.16),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className={cn(
                      "group relative flex cursor-pointer items-start gap-2 rounded-lg px-2 py-[7px] transition-colors",
                      active ? "bg-overlay/5" : "hover:bg-overlay/[2.8%]",
                    )}
                    onClick={() => openThread(item.id)}
                  >
                    <span className="mt-[3px]">
                      {model ? (
                        <ProviderMark provider={model.provider} size="xs" muted={!active} />
                      ) : (
                        <span className="block h-[18px] w-[18px] rounded-md border border-overlay/10" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={cn(
                          "truncate text-[11.5px] leading-snug",
                          active ? "text-bone" : "text-bone-dim/90",
                        )}
                      >
                        {item.title}
                      </div>
                      <div className="mt-[2px] flex items-center gap-1 text-[9px] text-mute-2">
                        <span>{relativeTime(item.updatedAt)}</span>
                        {item.brief ? (
                          <>
                            <span className="opacity-40">·</span>
                            <span className="text-sky/80">brief</span>
                          </>
                        ) : null}
                        {item.messageCount > 0 ? (
                          <>
                            <span className="opacity-40">·</span>
                            <span>{item.messageCount} msg</span>
                          </>
                        ) : null}
                      </div>
                      {item.preview && active && item.preview !== item.title ? (
                        <div className="mt-1 line-clamp-1 text-[9px] leading-relaxed text-mute-2">
                          {truncate(item.preview, 46)}
                        </div>
                      ) : null}
                    </div>
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        if (confirmId === item.id) {
                          void deleteConversation(item.id);
                          setConfirmId(null);
                        } else {
                          setConfirmId(item.id);
                          setTimeout(
                            () => setConfirmId((id) => (id === item.id ? null : id)),
                            2500,
                          );
                        }
                      }}
                      className={cn(
                        "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded text-mute-2 opacity-0 transition group-hover:opacity-100",
                        confirmId === item.id
                          ? "bg-rose/15 text-rose opacity-100"
                          : "hover:bg-overlay/5 hover:text-bone-dim",
                      )}
                      title={confirmId === item.id ? "Click again to delete" : "Delete thread"}
                    >
                      {confirmId === item.id ? <Check size={10} /> : <Trash2 size={10} />}
                    </button>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={cn("border-t border-line", collapsed ? "px-2 py-2.5" : "p-2.5")}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <button
                onClick={() => setModal("settings")}
                title={
                  usable.length
                    ? `${usable.length} provider${usable.length > 1 ? "s" : ""} live · ${freeModels} free models`
                    : "Preview mode · add a key"
                }
                className="relative grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface-3 transition-colors hover:border-overlay/15"
              >
                {usable.length ? (
                  <ProviderMark provider={usable[0].id} size="xs" />
                ) : (
                  <Zap size={11} className="text-amber" />
                )}
                <span className="absolute right-1 top-1 h-1 w-1 rounded-full bg-mint/70" />
              </button>
              <button
                onClick={() => setModal("models")}
                title="Models"
                className="grid h-8 w-8 place-items-center rounded-lg text-mute-2 transition-colors hover:bg-overlay/[4%] hover:text-bone"
              >
                <Layers size={13} />
              </button>
              <button
                onClick={() => setModal("settings")}
                title="Settings ⌘,"
                className="grid h-8 w-8 place-items-center rounded-lg text-mute-2 transition-colors hover:bg-overlay/[4%] hover:text-bone"
              >
                <Settings2 size={13} />
              </button>
              <span className="mt-1 text-center text-[8px] leading-tight text-mute-2/60">⌘B</span>
            </div>
          ) : (
            <>
              <button
                onClick={() => setModal("settings")}
                className="mb-1.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-overlay/[3.5%]"
              >
                <div className="flex -space-x-1">
                  {usable.slice(0, 3).map((p) => (
                    <span key={p.id} className="rounded-md ring-2 ring-[#09090c]">
                      <ProviderMark provider={p.id} size="xs" />
                    </span>
                  ))}
                  {!usable.length ? (
                    <span className="grid h-5 w-5 place-items-center rounded-md border border-amber/25 bg-amber/10">
                      <Zap size={9} className="text-amber" />
                    </span>
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] text-bone-dim">
                    {usable.length
                      ? `${usable.length} provider${usable.length > 1 ? "s" : ""} live`
                      : "Preview mode"}
                  </div>
                  <div className="text-[9px] text-mute-2">
                    {freeModels} free models · {providers.length} providers
                  </div>
                </div>
                <span className="text-mute-2">›</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setModal("models")}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-[7px] text-[10px] text-mute transition-colors hover:border-overlay/15 hover:text-bone"
                >
                  <Layers size={11} /> Models
                </button>
                <button
                  onClick={() => setModal("settings")}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-[7px] text-[10px] text-mute transition-colors hover:border-overlay/15 hover:text-bone"
                >
                  <Settings2 size={11} /> Settings
                </button>
              </div>

              <div className="mt-2 flex items-center justify-center gap-1 text-[8.5px] text-mute-2/70">
                <span className="h-1 w-1 rounded-full bg-mint/60" />
                keys encrypted locally · never synced
              </div>
            </>
          )}
        </div>

        {/* Resize handle */}
        <div
          onPointerDown={startResize}
          onPointerMove={onResize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onDoubleClick={resetSidebarWidth}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          title="Drag to resize · double-click to reset"
          className={cn(
            "group absolute inset-y-0 -right-[3px] z-30 hidden w-[6px] cursor-col-resize touch-none lg:block",
            collapsed && "pointer-events-none",
          )}
        >
          <span
            className={cn(
              "absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors",
              dragging ? "bg-brand" : "bg-transparent group-hover:bg-brand/50",
            )}
          />
          <span
            className={cn(
              "absolute left-1/2 top-1/2 h-9 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-all",
              dragging
                ? "bg-brand opacity-100"
                : "bg-overlay/25 opacity-0 group-hover:opacity-100",
            )}
          />
        </div>
      </aside>
    </>
  );
}

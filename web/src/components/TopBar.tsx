import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Command,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Settings2,
  Sparkles,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, formatTokens } from "@/lib/utils";
import { Countdown } from "./Countdown";
import { ThemeToggle } from "./ThemeToggle";

function ContextRing({ pct }: { pct: number }) {
  const size = 22;
  const stroke = 2.2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = Math.min(1, Math.max(0, pct));
  const color = value > 0.85 ? "#ff6b81" : value > 0.65 ? "#f2b34c" : "#59c9f2";
  return (
    <span className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value)}
          style={{ transition: "stroke-dashoffset .5s ease, stroke .4s ease" }}
        />
      </svg>
    </span>
  );
}

const SURFACE_LABEL = {
  chat: "Chat",
  playground: "Playground",
  builder: "App Builder",
  forge: "Forge",
  team: "Agent team",
} as const;

export function TopBar() {
  const conversation = useApp((s) => s.conversation);
  const context = useApp((s) => s.context);
  const models = useApp((s) => s.models);
  const settings = useApp((s) => s.settings);
  const streaming = useApp((s) => s.streaming);
  const railOpen = useApp((s) => s.railOpen);
  const sidebarCollapsed = useApp((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useApp((s) => s.toggleSidebarCollapsed);
  const surface = useApp((s) => s.surface);
  const playground = useApp((s) => s.playground);
  const builder = useApp((s) => s.builder);
  const renameConversation = useApp((s) => s.renameConversation);
  const toggleRail = useApp((s) => s.toggleRail);
  const toggleSidebar = useApp((s) => s.toggleSidebar);
  const setModal = useApp((s) => s.setModal);
  const setAutoRoute = useApp((s) => s.setAutoRoute);
  const setSurface = useApp((s) => s.setSurface);
  const canvasOpen = useApp((s) => s.canvasOpen);
  const toggleCanvas = useApp((s) => s.toggleCanvas);

  const [title, setTitle] = useState("");
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitle(conversation?.title ?? "");
  }, [conversation?.id, conversation?.title]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const autoRoute = conversation?.autoRoute ?? settings.autoRoute;
  const modelKey = conversation?.modelKey ?? settings.defaultModelKey;
  const model = models.find((m) => m.key === modelKey);
  const pct = context?.pct ?? 0;

  const commit = () => {
    setEditing(false);
    const clean = title.trim();
    if (conversation && clean && clean !== conversation.title) void renameConversation(clean);
    else setTitle(conversation?.title ?? "");
  };

  const sharedContext = (
    <button
      onClick={() => setSurface("chat")}
      className="group hidden items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-[5px] text-[10px] text-mute transition-colors hover:border-overlay/15 hover:text-bone-dim sm:flex"
      title="Open the thread this workspace is reading"
    >
      <span className="h-1 w-1 rounded-full bg-mint" />
      {conversation ? `${conversation.messages.length} turns shared` : "no thread context yet"}
      <ChevronRight size={10} className="text-mute-2 transition-transform group-hover:translate-x-0.5" />
    </button>
  );

  return (
    <header className="relative z-10 flex h-[58px] shrink-0 items-center gap-2 border-b border-line bg-surface-1/90 px-3 backdrop-blur-xl sm:px-4">
      <button
        onClick={toggleSidebar}
        className="grid h-8 w-8 place-items-center rounded-lg text-mute transition hover:bg-overlay/5 hover:text-bone lg:hidden"
        aria-label="Open workspace"
      >
        <Menu size={16} />
      </button>
      <button
        onClick={toggleSidebarCollapsed}
        title={sidebarCollapsed ? "Expand sidebar ⌘B" : "Collapse sidebar ⌘B"}
        aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="hidden h-8 w-8 place-items-center rounded-lg text-mute-2 transition hover:bg-overlay/5 hover:text-bone lg:grid"
      >
        {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
      </button>
      <ThemeToggle />

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="hidden shrink-0 text-[9.5px] font-semibold tracking-[0.18em] text-mute-2 uppercase sm:inline">
            {SURFACE_LABEL[surface]}
          </span>
          <ChevronRight size={9} className="hidden shrink-0 text-mute-2/60 sm:block" />
          {surface === "chat" ? (
            editing ? (
              <input
                ref={inputRef}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commit();
                  if (event.key === "Escape") {
                    setTitle(conversation?.title ?? "");
                    setEditing(false);
                  }
                }}
                className="min-w-0 max-w-[340px] rounded-md border border-overlay/15 bg-overlay/5 px-1.5 py-0.5 font-display text-[13px] font-medium text-bone outline-none"
                autoFocus
              />
            ) : (
              <button
                onClick={() => conversation && setEditing(true)}
                className={cn(
                  "max-w-[46vw] truncate font-display text-[13px] font-medium text-bone sm:max-w-[420px]",
                  conversation && "hover:text-white",
                )}
                title={conversation ? "Rename thread" : undefined}
              >
                {conversation?.title ?? "New thread"}
              </button>
            )
          ) : (
            <span className="truncate font-display text-[13px] font-medium text-bone">
              {surface === "playground"
                ? playground.running
                  ? "Comparing in flight"
                  : "Compare models"
                : surface === "builder"
                  ? builder.running
                    ? "Building"
                    : "Build an app"
                  : surface === "forge"
                    ? "Reverse-engineer a workflow"
                    : "Agents on this machine"}
            </span>
          )}
          {surface === "chat" && conversation?.brief ? (
            <span className="hidden items-center gap-1 rounded border border-sky/25 bg-sky/[0.07] px-1 py-px text-[9px] text-sky sm:inline-flex">
              <Sparkles size={8} /> brief
            </span>
          ) : null}
        </div>

        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] text-mute-2">
          {surface !== "chat" ? (
            <>
              {conversation ? (
                <>
                  <span className="truncate">{conversation.title}</span>
                  <span className="opacity-40">·</span>
                  <span className="shrink-0 text-mint/80">context inherited</span>
                </>
              ) : (
                <span>No thread yet — this workspace starts one on first run</span>
              )}
            </>
          ) : streaming.active ? (
            <span className="inline-flex items-center gap-1 text-brand-soft" role="status" aria-live="polite">
              <span className="relative h-1.5 w-1.5 rounded-full bg-brand pulse-dot" aria-hidden="true" />
              {streaming.modelName ?? "Routing"} is generating
            </span>
          ) : model ? (
            <>
              <span className="truncate">{model.name}</span>
              <ChevronRight size={9} className="shrink-0 opacity-50" />
              <span className="shrink-0">{model.provider}</span>
              {model.limit ? (
                <>
                  <span className="opacity-40">·</span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-amber/80">
                    <span className="h-1 w-1 rounded-full bg-amber" />
                    resets in <Countdown until={model.limit.resetAt} />
                  </span>
                </>
              ) : null}
            </>
          ) : (
            <span>Preview mode · add a key to route real prompts</span>
          )}
        </div>
      </div>

      <div className="ml-auto flex items-center gap-1">
        {surface !== "chat" ? sharedContext : null}

        {surface === "chat" && context ? (
          <button
            onClick={() => setModal("models")}
            className="hidden items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-[5px] text-[10px] text-mute transition hover:border-overlay/15 hover:text-bone-dim sm:flex"
            title={`${Math.round(context.tokens).toLocaleString()} / ${formatTokens(context.limit)} tokens used`}
          >
            <ContextRing pct={pct} />
            <span className="tabular-nums text-bone-dim">{formatTokens(context.tokens)}</span>
            <span className="opacity-40">/</span>
            <span>{formatTokens(context.limit)}</span>
          </button>
        ) : null}

        <button
          onClick={() => void setAutoRoute(!autoRoute)}
          className={cn(
            "flex items-center gap-1.5 rounded-lg border px-2 py-[5px] text-[10px] font-medium transition",
            autoRoute
              ? "border-mint/25 bg-mint/[0.08] text-mint"
              : "border-line bg-surface-3 text-mute hover:text-bone-dim",
          )}
          title="Auto-route on limits"
        >
          <Zap size={11} />
          <span className="hidden sm:inline">auto-failover</span>
          <span className={cn("h-1.5 w-1.5 rounded-full", autoRoute ? "bg-mint" : "bg-zinc-600")} />
        </button>

        <button
          onClick={() => setModal("palette")}
          className="hidden h-8 w-8 place-items-center rounded-lg text-mute transition hover:bg-overlay/5 hover:text-bone sm:grid"
          title="Command palette (⌘K)"
        >
          <Command size={15} />
        </button>

        <button
          onClick={() => setModal("settings")}
          className="grid h-8 w-8 place-items-center rounded-lg text-mute transition hover:bg-overlay/5 hover:text-bone"
          title="Settings"
        >
          <Settings2 size={15} />
        </button>

        {surface === "chat" ? (
          <button
            onClick={toggleRail}
            className="hidden h-8 w-8 place-items-center rounded-lg text-mute transition hover:bg-overlay/5 hover:text-bone xl:grid"
            title="Toggle routing rail"
          >
            {railOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
          </button>
        ) : null}
      </div>
    </header>
  );
}

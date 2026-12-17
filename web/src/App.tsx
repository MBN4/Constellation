import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ArrowRight, LockKeyhole, RefreshCw, WifiOff } from "lucide-react";
import { useApp } from "@/lib/store";
import { api } from "@/lib/api";
import { cn, isTypingTarget } from "@/lib/utils";
import { Aurora } from "@/components/Aurora";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { ChatView } from "@/components/ChatView";
import { Composer } from "@/components/Composer";
import { Toasts } from "@/components/Toasts";
import { Logo } from "@/components/Logo";
import { useOnline } from "@/lib/pwa";

// Chat ships in the initial bundle; the other workspaces load on demand.
const PlaygroundView = lazy(() => import("./components/PlaygroundView").then((m) => ({ default: m.PlaygroundView })));
const AppBuilderView = lazy(() => import("./components/AppBuilderView").then((m) => ({ default: m.AppBuilderView })));
const ForgeView = lazy(() => import("./components/ForgeView").then((m) => ({ default: m.ForgeView })));
const TeamView = lazy(() => import("./components/TeamView").then((m) => ({ default: m.TeamView })));
const ModelRail = lazy(() => import("./components/ModelRail").then((m) => ({ default: m.ModelRail })));
const ModelPicker = lazy(() => import("./components/ModelPicker").then((m) => ({ default: m.ModelPicker })));
const SettingsModal = lazy(() => import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal })));
const CommandPalette = lazy(() => import("./components/CommandPalette").then((m) => ({ default: m.CommandPalette })));
const CanvasPane = lazy(() => import("./components/CanvasPane").then((m) => ({ default: m.CanvasPane })));
const Panels = lazy(() => import("./components/Panels").then((m) => ({ default: m.Panels })));

const workspaceNames = {
  chat: "Chat", playground: "Playground", builder: "App Builder", forge: "Forge", team: "Agent team",
};

function useLoadingScreen(surface: keyof typeof workspaceNames, booted: boolean, quiet: boolean) {
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!booted) return;
    const overlay = document.getElementById("helix-loader")!;
    const reduced = quiet || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const initial = first.current;
    overlay.toggleAttribute("data-quiet", reduced);
    const workspace = document.getElementById("main-workspace");
    if (workspace && !initial) {
      const rect = workspace.getBoundingClientRect();
      overlay.style.left = rect.left + "px";
      overlay.style.right = (window.innerWidth - rect.right) + "px";
    }
    overlay.toggleAttribute("data-page", !initial);
    overlay.querySelector("small")!.textContent = initial ? "Starting workspace" : workspaceNames[surface];
    overlay.toggleAttribute("data-ready", reduced);
    const delay = initial ? Math.max(240, 1140 - performance.now()) : 280;
    const timer = window.setTimeout(() => {
      overlay.setAttribute("data-ready", "");
      first.current = false;
    }, reduced ? 0 : delay);
    return () => window.clearTimeout(timer);
  }, [surface, booted, quiet]);
}

function SurfaceFallback() {
  return <div className="grid flex-1 place-items-center text-sm text-mute" role="status">Loading workspace…</div>;
}

function LockScreen() {
  const unlockApp = useApp((s) => s.unlockApp);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!passcode || busy) return;
    setBusy(true);
    setError(null);
    const result = await unlockApp(passcode);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Could not unlock");
      setPasscode("");
    }
  };

  return (
    <div className="relative grid h-screen place-items-center overflow-hidden bg-surface-0 p-6">
      <Aurora />
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="glass relative z-10 w-full max-w-sm rounded-2xl p-6"
        aria-label="Unlock Helix"
      >
        <div className="flex items-center gap-3">
          <Logo size={30} />
          <div>
            <h1 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-zinc-100">
              Helix is locked
            </h1>
            <p className="mt-0.5 text-[10.5px] text-zinc-500">
              Enter the local passcode to open your threads and keys.
            </p>
          </div>
        </div>
        <div className="mt-5">
          <label className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Passcode
          </label>
          <div className="relative">
            <LockKeyhole size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
            <input
              type="password"
              autoFocus
              value={passcode}
              onChange={(event) => {
                setPasscode(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void submit();
                }
              }}
              maxLength={128}
              autoComplete="current-password"
              placeholder="Passcode"
              aria-label="Passcode"
              className="h-10 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-3 text-[12.5px] text-bone outline-none transition placeholder:text-mute-2/60 focus:border-brand/50"
            />
          </div>
          {error ? (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose/25 bg-rose/[0.07] px-2.5 py-2 text-[10.5px] leading-relaxed text-rose">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}
          <button
            onClick={() => void submit()}
            disabled={!passcode || busy}
            className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-bone text-[12px] font-semibold text-on-bone transition hover:bg-paper active:scale-[0.99] disabled:opacity-40"
          >
            {busy ? <RefreshCw size={12} className="animate-spin" /> : <ArrowRight size={12} />}
            {busy ? "Unlocking…" : "Unlock workspace"}
          </button>
          <p className="mt-3 text-center text-[9.5px] leading-relaxed text-mute-2/70">
            Sessions last 12 hours. Lost the passcode? Stop the server and remove{" "}
            <code className="text-mute">data/security.json</code>.
          </p>
        </div>
      </motion.main>
    </div>
  );
}

let bootedOnce = false;

export default function App() {
  const booted = useApp((s) => s.booted);
  const fatal = useApp((s) => s.fatal);
  const locked = useApp((s) => s.locked);
  const settings = useApp((s) => s.settings);
  const activeLimit = useApp((s) => s.activeLimit);
  const streaming = useApp((s) => s.streaming);
  const bootstrap = useApp((s) => s.bootstrap);
  const refreshLimits = useApp((s) => s.refreshLimits);
  const refreshMeta = useApp((s) => s.refreshMeta);
  const dismissLimit = useApp((s) => s.dismissLimit);
  const newChat = useApp((s) => s.newChat);
  const setModal = useApp((s) => s.setModal);
  const surface = useApp((s) => s.surface);
  const setSurface = useApp((s) => s.setSurface);
  const railOpen = useApp((s) => s.railOpen);
  const theme = useApp((s) => s.theme);
  const typeScale = useApp((s) => s.typeScale);
  const canvasOpen = useApp((s) => s.canvasOpen);
  const online = useOnline();
  const serverDown = useApp((s) => s.serverDown);
  const setServerDown = useApp((s) => s.setServerDown);

  // Installed-app shortcuts land with ?surface=…; honour it once boot has
  // finished (loading a thread resets the surface), then tidy the URL.
  useEffect(() => {
    if (!booted) return;
    const wanted = new URLSearchParams(window.location.search).get("surface");
    if (!wanted) return;
    if (["chat", "playground", "builder", "forge", "team"].includes(wanted)) {
      setSurface(wanted as typeof surface);
    }
    window.history.replaceState({}, "", window.location.pathname);
  }, [booted, setSurface]);

  useEffect(() => {
    if (bootedOnce) return;
    bootedOnce = true;
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.scale = typeScale;
  }, [theme, typeScale]);

  // The local API can restart (tsx watch) without the network dropping. Poll it
  // so the banner is honest and state catches up the moment it returns.
  useEffect(() => {
    if (!booted) return;
    let cancelled = false;
    const check = async () => {
      try {
        await api.health();
        if (cancelled) return;
        if (useApp.getState().serverDown) {
          setServerDown(false);
          void refreshMeta();
          void refreshLimits();
        }
      } catch {
        if (!cancelled) setServerDown(true);
      }
    };
    void check();
    const timer = setInterval(() => void check(), 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [booted, refreshLimits, refreshMeta, setServerDown]);

  useEffect(() => {
    if (!booted) return;
    const tick = () => void useApp.getState().tickSchedules();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, [booted]);

  useEffect(() => {
    const limits = setInterval(() => void refreshLimits(), 25_000);
    const meta = setInterval(() => {
      if (!useApp.getState().streaming.active) void refreshMeta();
    }, 120_000);
    return () => {
      clearInterval(limits);
      clearInterval(meta);
    };
  }, [refreshLimits, refreshMeta]);

  // When a cooldown expires, clear the banner and pull fresh state.
  useEffect(() => {
    if (!activeLimit) return;
    const delay = Math.max(0, activeLimit.resetAt - Date.now()) + 1200;
    const timer = setTimeout(() => {
      dismissLimit();
      void refreshLimits();
    }, Math.min(delay, 24 * 60 * 60 * 1000));
    return () => clearTimeout(timer);
  }, [activeLimit, dismissLimit, refreshLimits]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setModal(useApp.getState().modal === "palette" ? null : "palette");
        return;
      }
      if (mod && !event.shiftKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        if (window.matchMedia("(min-width: 1024px)").matches) {
          useApp.getState().toggleSidebarCollapsed();
        } else {
          useApp.getState().toggleSidebar();
        }
        return;
      }
      if (mod && event.key.toLowerCase() === "o") {
        event.preventDefault();
        newChat();
        return;
      }
      if (mod && event.key === ",") {
        event.preventDefault();
        setModal("settings");
        return;
      }
      if (mod && ["1", "2", "3", "4", "5"].includes(event.key)) {
        event.preventDefault();
        setSurface(
          event.key === "1"
            ? "chat"
            : event.key === "2"
              ? "playground"
              : event.key === "3"
                ? "builder"
                : event.key === "4"
                  ? "forge"
                  : "team",
        );
        return;
      }
      if (mod && event.shiftKey) {
        const key = event.key.toLowerCase();
        const shortcuts: Record<string, () => void> = {
          c: () => useApp.getState().toggleCanvas(),
          k: () => setModal("context"),
          l: () => setModal("limits"),
          s: () => setModal("snippets"),
          b: () => setModal("branch"),
          d: () => setModal("diff"),
          e: () => setModal("share"),
          m: () => useApp.getState().toggleTheme(),
        };
        if (shortcuts[key]) {
          event.preventDefault();
          shortcuts[key]();
          return;
        }
        if (/^[1-9]$/.test(event.key)) {
          const model = useApp.getState().models[Number(event.key) - 1];
          if (model) {
            event.preventDefault();
            void useApp.getState().selectModel(model.key);
          }
          return;
        }
      }
      if (mod && event.key === ".") {
        event.preventDefault();
        const state = useApp.getState();
        state.stop();
        state.stopPlayground();
        state.stopBuild();
        return;
      }
      if (mod && event.key === "Enter") {
        const state = useApp.getState();
        if (state.surface === "playground") {
          event.preventDefault();
          void state.runPlayground();
          return;
        }
        if (state.surface === "builder") {
          event.preventDefault();
          void state.runBuild();
          return;
        }
        if (state.surface === "chat") {
          event.preventDefault();
          document.getElementById("composer-send")?.click();
          return;
        }
      }
      if (event.key === "Escape") {
        if (useApp.getState().modal) {
          setModal(null);
        } else if (useApp.getState().streaming.active) {
          useApp.getState().stop();
        }
        return;
      }
      if (!mod && event.key === "/" && !isTypingTarget(event.target)) {
        event.preventDefault();
        setModal("palette");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newChat, setModal, setSurface]);

  useLoadingScreen(surface, booted || !!fatal || locked, settings.reduceMotion);
  if (!booted && !fatal && !locked) return null;

  if (locked) return <LockScreen />;

  if (fatal) {
    return (
      <div className="relative grid h-screen place-items-center overflow-hidden bg-surface-0 p-6">
        <Aurora />
        <div className="glass relative z-10 max-w-md rounded-2xl p-6 text-center">
          <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl border border-rose-400/25 bg-rose-400/10 text-rose-300">
            <AlertTriangle size={18} />
          </span>
          <h1 className="mt-3 font-display text-[16px] font-semibold text-zinc-100">Could not reach the local server</h1>
          <p className="mt-1.5 text-[12px] leading-relaxed text-zinc-400">{fatal}</p>
          <p className="mt-2 text-[11px] text-zinc-600">
            Make sure <code className="text-zinc-400">npm run dev</code> is still running, then retry.
          </p>
          <button
            onClick={() => {
              bootedOnce = false;
              void bootstrap();
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-[11.5px] font-semibold text-white transition hover:bg-brand-hover active:scale-[0.98]"
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("relative flex h-screen w-full overflow-hidden", settings.reduceMotion && "reduce-motion")}>
      <a
        href="#main-workspace"
        className="sr-only z-[120] rounded-lg bg-bone px-3 py-2 text-[11px] font-semibold text-on-bone focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to workspace
      </a>
      <Sidebar />
      <main id="main-workspace" tabIndex={-1} className="relative z-10 flex min-w-0 flex-1 flex-col outline-none">
        <Aurora />
        {!online || serverDown ? (
          <div className="flex shrink-0 items-center gap-1.5 border-b border-amber/25 bg-amber/[0.08] px-3 py-1.5 text-[10.5px] text-amber">
            <WifiOff size={11} className="shrink-0" />
            <span className="truncate">
              {online
                ? "Local server unreachable — retrying every 15s. Your threads are safe on disk."
                : "Offline — the shell is cached. Replies resume as soon as the network returns."}
            </span>
          </div>
        ) : null}
        <TopBar />
        <div
          key={surface}
          className="surface-in flex min-h-0 min-w-0 flex-1 flex-col"
        >
          {surface === "chat" ? (
            <div className="flex min-h-0 min-w-0 flex-1">
              <div className="chat-column flex min-h-0 min-w-0 flex-1 flex-col">
                <ChatView />
                <Composer />
              </div>
              {canvasOpen ? (
                <Suspense fallback={null}>
                  <CanvasPane />
                </Suspense>
              ) : null}
            </div>
          ) : surface === "playground" ? (
            <Suspense fallback={<SurfaceFallback />}>
              <PlaygroundView />
            </Suspense>
          ) : surface === "builder" ? (
            <Suspense fallback={<SurfaceFallback />}>
              <AppBuilderView />
            </Suspense>
          ) : surface === "forge" ? (
            <Suspense fallback={<SurfaceFallback />}>
              <ForgeView />
            </Suspense>
          ) : (
            <Suspense fallback={<SurfaceFallback />}>
              <TeamView />
            </Suspense>
          )}
        </div>
        {streaming.active && surface === "chat" ? (
          <motion.div
            layout
            className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <motion.div
              className="h-full w-24 rounded-full bg-brand"
              animate={{ x: ["-100%", "calc(100vw + 100%)"] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: [0.4, 0, 0.6, 1] }}
            />
          </motion.div>
        ) : null}
      </main>
      {surface === "chat" && railOpen ? (
        <Suspense fallback={null}>
          <ModelRail />
        </Suspense>
      ) : null}
      <Suspense fallback={null}>
        <ModelPicker />
        <SettingsModal />
        <CommandPalette />
        <Panels />
      </Suspense>
      <Toasts />
    </div>
  );
}

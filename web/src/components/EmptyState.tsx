import { useEffect, useState } from "react";
import { animate } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bug,
  Code2,
  Columns3,
  Hammer,
  KeyRound,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { formatTokens } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";

const SUGGESTIONS = [
  {
    title: "Ship an interface",
    prompt: "Build a polished single-file HTML/CSS/JS dashboard for tracking my reading list. Make it feel premium.",
  },
  {
    title: "Compare with nuance",
    prompt: "Compare SQLite, DuckDB and Postgres for an analytics-heavy side project. Give a clear recommendation.",
  },
  {
    title: "Learn something hard",
    prompt: "Explain how transformer attention actually works, building from intuition to the math. Use a small worked example.",
  },
  {
    title: "Debug the weird one",
    prompt: "I have a React component that re-renders forever only in production. Walk me through the likely causes and how to isolate it.",
  },
];

const EASE = [0.22, 1, 0.36, 1] as const;

function Counter({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const controls = animate(0, value, {
      duration: 1,
      ease: EASE,
      onUpdate: (latest) => setShown(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value]);
  return <span className="tabular-nums">{shown}</span>;
}

export function EmptyState() {
  const models = useApp((s) => s.models);
  const providers = useApp((s) => s.providers);
  const setDraft = useApp((s) => s.setDraft);
  const setModal = useApp((s) => s.setModal);
  const setSurface = useApp((s) => s.setSurface);

  const free = models.filter((m) => m.free);
  const usable = providers.filter((p) => p.usable);
  const marquee = [...free, ...free].slice(0, 40);

  const seed = (prompt: string) => {
    setDraft(prompt);
    setTimeout(() => document.getElementById("composer-input")?.focus(), 40);
  };

  return (
    <div
      className="empty-shell empty-in mx-auto flex w-full max-w-4xl flex-col px-1 pb-8 pt-4 sm:pt-6"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <span className="inline-flex items-center gap-1.5 text-[9.5px] font-semibold tracking-[0.18em] text-mute-2 uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          {free.length} free models · {providers.length} providers
        </span>
        <span className="ml-auto font-mono text-[9.5px] text-mute-2">⌘K for anything</span>
      </div>

      <div className="empty-grid pt-7">
        <div>
          <h1 className="font-display text-[3.3rem] font-medium leading-[0.92] tracking-[-0.055em] text-bone sm:text-[4.5rem]">
            <span className="block">
              One thread.
            </span>
            <span className="block text-mute">
              Every model.
            </span>
          </h1>

          <p
            className="mt-5 max-w-[34rem] text-[13.5px] leading-[1.75] text-mute"
          >
            Gemini, Qwen, DeepSeek, Kimi, Llama and every other free tier in one place. One continuous
            transcript: hit a limit, see exactly when it resets, and hand the full context to the
            strongest model that still has quota.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              onClick={() => document.getElementById("composer-input")?.focus()}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-bone px-3.5 py-2 text-[11.5px] font-semibold text-on-bone transition-colors hover:bg-paper"
            >
              Start a thread <ArrowRight size={12} />
            </button>
            <button
              onClick={() => setSurface("playground")}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-[11.5px] text-bone-dim transition-colors hover:border-overlay/15 hover:text-bone"
            >
              <Columns3 size={12} /> Compare models
            </button>
            <button
              onClick={() => setSurface("builder")}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-[11.5px] text-bone-dim transition-colors hover:border-overlay/15 hover:text-bone"
            >
              <Hammer size={12} /> Build an app
            </button>
          </div>

          <div className="mt-8">
            <div className="flex items-center gap-2 pb-1">
              <span className="text-[9.5px] font-semibold tracking-[0.18em] text-mute-2 uppercase">
                Start from
              </span>
              <span className="h-px flex-1 bg-line" />
            </div>
            <div>
              {SUGGESTIONS.map((item, index) => {
                const Icon = [Code2, Columns3, BookOpen, Bug][index];
                return (
                  <button
                    key={item.title}
                    onClick={() => seed(item.prompt)}
                    className="group flex w-full items-start gap-3 border-b border-line/80 py-3 text-left transition-colors hover:border-overlay/20"
                  >
                    <span className="mt-0.5 font-mono text-[9.5px] tabular-nums text-mute-2">
                      0{index + 1}
                    </span>
                    <Icon size={13} className="mt-0.5 shrink-0 text-mute-2 transition-colors group-hover:text-brand-soft" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-medium text-bone-dim transition-colors group-hover:text-bone">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block line-clamp-2 text-[10.5px] leading-relaxed text-mute-2">
                        {item.prompt}
                      </span>
                    </span>
                    <ArrowUpRight
                      size={12}
                      className="mt-0.5 shrink-0 -translate-x-1 text-mute-2 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:text-bone"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <aside className="flex flex-col gap-3">
          <div className="rounded-2xl border border-line bg-surface-2 p-1.5">
            <div className="px-2.5 pb-1.5 pt-2 text-[9.5px] font-semibold tracking-[0.18em] text-mute-2 uppercase">
              Workspace
            </div>
            {[
              { id: "chat" as const, label: "Chat", desc: "Full transcript, one model at a time", icon: MessageSquare, key: "⌘1" },
              { id: "playground" as const, label: "Playground", desc: "Three models, one prompt", icon: Columns3, key: "⌘2" },
              { id: "builder" as const, label: "App Builder", desc: "Brief to a working HTML app", icon: Hammer, key: "⌘3" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setSurface(item.id)}
                className="group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-overlay/[4%]"
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-4 text-mute-2 transition-colors group-hover:text-brand-soft">
                  <item.icon size={13} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11.5px] font-medium text-bone-dim">{item.label}</span>
                  <span className="block truncate text-[9.5px] text-mute-2">{item.desc}</span>
                </span>
                <span className="rounded border border-line px-1 py-px font-mono text-[8.5px] text-mute-2">
                  {item.key}
                </span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line">
            {[
              { label: "models", value: models.length },
              { label: "free", value: free.length },
              { label: "providers", value: providers.length },
            ].map((stat) => (
              <div key={stat.label} className="bg-surface-2 px-3 py-2.5">
                <div className="font-display text-[17px] font-semibold leading-none tracking-[-0.03em] text-bone">
                  <Counter value={stat.value} />
                </div>
                <div className="mt-1 text-[9px] tracking-[0.1em] text-mute-2 uppercase">{stat.label}</div>
              </div>
            ))}
          </div>

          {!usable.length ? (
            <div className="rounded-xl border border-line bg-surface-2 p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-md border border-amber/25 bg-amber/10 text-amber">
                  <KeyRound size={13} />
                </span>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-medium text-bone-dim">Preview mode</div>
                  <div className="text-[9.5px] text-mute-2">Answers are scripted until a key is added</div>
                </div>
              </div>
              <button
                onClick={() => setModal("settings")}
                className="mt-2.5 w-full rounded-lg border border-line bg-overlay/[4%] py-1.5 text-[10.5px] font-medium text-bone transition-colors hover:bg-overlay/8"
              >
                Connect a free provider
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2.5">
              <div className="text-[9.5px] font-semibold tracking-[0.16em] text-mute-2 uppercase">Live now</div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {usable.slice(0, 5).map((provider) => (
                  <span
                    key={provider.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-4 px-1.5 py-1 text-[9.5px] text-mute"
                  >
                    <ProviderMark provider={provider.id} size="xs" />
                    {provider.name}
                  </span>
                ))}
                {usable.length > 5 ? (
                  <span className="text-[9.5px] text-mute-2">+{usable.length - 5}</span>
                ) : null}
              </div>
            </div>
          )}
        </aside>
      </div>

      <div
        className="relative mt-9 w-full overflow-hidden border-y border-line py-2"
      >
        <div className="marquee gap-2">
          {marquee.map((model, index) => (
            <span
              key={`${model.key}-${index}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-1 text-[9.5px] text-mute-2"
            >
              <ProviderMark provider={model.provider} size="xs" muted />
              {model.name}
              <span className="opacity-50">· {formatTokens(model.contextWindow)}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-[9.5px] text-mute-2/80">
        <Sparkles size={10} />
        quotas pool per provider · context travels with every handoff
      </div>
    </div>
  );
}

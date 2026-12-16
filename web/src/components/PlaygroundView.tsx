import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import {
  ArrowUp,
  Check,
  Copy,
  GitCompareArrows,
  Loader2,
  RefreshCw,
  Square,
  TriangleAlert,
  Columns3,
  Sparkles,
  Crown,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, copyText, formatTokens, truncate } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { ModelMenu } from "./ModelMenu";
import { ProviderMark } from "./ProviderMark";
import { Countdown } from "./Countdown";

const PROMPT_IDEAS = [
  "Explain this thread's decision in three bullets, then name the weakest assumption.",
  "Give the shortest path to a working prototype — concrete steps only.",
  "Rewrite the last answer for a smart non-technical stakeholder.",
  "List the three ways this could fail, ranked by likelihood.",
];

export function PlaygroundView() {
  const playground = useApp((s) => s.playground);
  const models = useApp((s) => s.models);
  const conversation = useApp((s) => s.conversation);
  const context = useApp((s) => s.context);
  const setSurface = useApp((s) => s.setSurface);
  const setPrompt = useApp((s) => s.setPlaygroundPrompt);
  const setColumn = useApp((s) => s.setPlaygroundColumn);
  const run = useApp((s) => s.runPlayground);
  const stop = useApp((s) => s.stopPlayground);
  const retry = useApp((s) => s.retryColumn);
  const useAlternative = useApp((s) => s.usePlaygroundAlternative);
  const keep = useApp((s) => s.keepPlaygroundAnswer);
  const runCouncil = useApp((s) => s.runCouncil);
  const stopCouncil = useApp((s) => s.stopCouncil);
  const keepCouncil = useApp((s) => s.keepCouncil);
  const toast = useApp((s) => s.toast);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(140, el.scrollHeight)}px`;
  }, [playground.prompt]);

  const columns = playground.columns;
  const tokens = playground.context?.tokens ?? context?.tokens ?? 0;
  const turns = conversation?.messages.length ?? 0;
  const finished = columns.filter((key) => playground.results[key]?.status === "done").length;
  const synthesis = playground.synthesis;

  const submit = () => {
    if (playground.running) return;
    void run();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1180px] px-4 pb-6 pt-5 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-[27px] font-medium leading-none tracking-[-0.04em] text-bone">
                Playground
              </h1>
              <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-mute">
                One prompt, three models, run in parallel. Every column reads this thread's full context —
                keep the answer you prefer and it becomes the next turn in the transcript.
              </p>
            </div>
            <div className="flex items-center gap-2 pb-0.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-1 text-[10px] text-mute">
                <Columns3 size={11} className="text-brand-soft" />
                {columns.length} columns
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px]",
                  playground.running
                    ? "border-sky/25 bg-sky/[0.07] text-sky"
                    : finished
                      ? "border-mint/25 bg-mint/[0.07] text-mint"
                      : "border-line bg-surface-3 text-mute-2",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    playground.running ? "bg-sky pulse-dot" : finished ? "bg-mint" : "bg-zinc-600",
                  )}
                />
                {playground.running ? "running" : finished ? `${finished} answered` : "idle"}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-mint/10 text-mint">
              <GitCompareArrows size={12} />
            </span>
            <div className="min-w-0">
              <div className="text-[11.5px] font-medium text-bone-dim">
                {conversation ? "Same thread context" : "No thread context yet"}
              </div>
              <div className="truncate text-[10px] text-mute-2">
                {conversation ? truncate(conversation.title, 64) : "Your first prompt starts a thread and every column shares it"}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-3 text-[10px] text-mute-2">
              {turns ? <span>{turns} turns</span> : null}
              {tokens ? <span>~{formatTokens(tokens)} tok</span> : null}
              {conversation ? (
                <button
                  onClick={() => setSurface("chat")}
                  className="rounded-md border border-line px-2 py-1 text-[10px] text-mute transition-colors hover:border-overlay/15 hover:text-bone-dim"
                >
                  Open thread
                </button>
              ) : null}
            </div>
          </div>

          <div
            className={cn(
              "mt-3 grid gap-3",
              columns.length >= 3 ? "lg:grid-cols-3" : columns.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-1",
            )}
          >
            {columns.map((key, index) => {
              const result = playground.results[key];
              const model = models.find((m) => m.key === key);
              const status = result?.status ?? "idle";
              return (
                <motion.section
                  key={`${index}-${key}`}
                  layout
                  className="flex min-h-[300px] flex-col overflow-hidden rounded-2xl border border-line bg-surface-2"
                >
                  <header className="flex items-center gap-1 border-b border-line px-1.5 py-1.5">
                    <ModelMenu
                      value={key}
                      models={models}
                      onSelect={(next) => setColumn(index, next)}
                      disabled={playground.running}
                    />
                    <div className="ml-auto flex items-center gap-1 pr-1 text-[9px]">
                      {status === "streaming" ? (
                        <span className="inline-flex items-center gap-1 text-sky">
                          <Loader2 size={9} className="animate-spin" /> live
                        </span>
                      ) : status === "done" ? (
                        <span className="inline-flex items-center gap-1 text-mint">
                          <Check size={9} /> {result?.latencyMs ? `${(result.latencyMs / 1000).toFixed(1)}s` : "done"}
                        </span>
                      ) : status === "limited" ? (
                        <span className="inline-flex items-center gap-1 text-amber">
                          <TriangleAlert size={9} /> cooldown
                        </span>
                      ) : status === "error" ? (
                        <span className="inline-flex items-center gap-1 text-rose">
                          <TriangleAlert size={9} /> failed
                        </span>
                      ) : (
                        <span className="text-mute-2">ready</span>
                      )}
                    </div>
                  </header>

                  <div className="scroll-thin flex-1 overflow-y-auto px-3.5 py-3">
                    {status === "limited" ? (
                      <div className="rounded-xl border border-amber/25 bg-amber/[0.05] p-3">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber">
                          <TriangleAlert size={12} /> {model?.name ?? "This model"} is cooling down
                        </div>
                        <p className="mt-1.5 text-[10.5px] leading-relaxed text-amber/70">
                          {result?.error ?? "Free quota reached."}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2 text-[11px] text-bone-dim">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber" />
                          resets in <Countdown until={result?.resetAt ?? Date.now()} />
                        </div>
                        {result?.alternative ? (
                          <button
                            onClick={() => useAlternative(key)}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-overlay/15 bg-overlay/6 px-2.5 py-1.5 text-[10.5px] font-medium text-bone transition-colors hover:bg-overlay/10"
                          >
                            Swap to {result.alternative.name}
                          </button>
                        ) : null}
                      </div>
                    ) : result?.text ? (
                      <Markdown content={result.text} />
                    ) : status === "error" ? (
                      <div className="rounded-xl border border-rose/25 bg-rose/[0.05] p-3 text-[11px] leading-relaxed text-rose/85">
                        {result?.error ?? "This column failed."}
                      </div>
                    ) : status === "streaming" ? (
                      <div className="flex items-center gap-1.5 pt-1 text-[11px] text-mute-2">
                        <span className="typing-dots">
                          <span /><span /><span />
                        </span>
                        thinking with the thread's context…
                      </div>
                    ) : (
                      <div className="flex h-full flex-col justify-between pt-1">
                        <div>
                          <div className="flex items-center gap-2">
                            {model ? <ProviderMark provider={model.provider} size="sm" /> : null}
                            <div>
                              <div className="text-[11.5px] font-medium text-bone-dim">
                                {model?.name ?? "Pick a model"}
                              </div>
                              <div className="text-[9.5px] text-mute-2">
                                {model?.provider} · {model ? formatTokens(model.contextWindow) : "—"} ctx
                                {model?.free ? " · free" : ""}
                              </div>
                            </div>
                          </div>

                          <div className="mt-5 space-y-2.5">
                            {[
                              { label: "quality", value: model?.quality ?? 0, tone: "bg-mint/70" },
                              { label: "speed", value: model?.speed ?? 0, tone: "bg-sky/70" },
                            ].map((meter) => (
                              <div key={meter.label}>
                                <div className="flex items-baseline justify-between">
                                  <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-mute-2">
                                    {meter.label}
                                  </span>
                                  <span className="font-mono text-[9px] tabular-nums text-mute">
                                    {meter.value}
                                  </span>
                                </div>
                                <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-overlay/6">
                                  <div
                                    className={cn("h-full rounded-full", meter.tone)}
                                    style={{ width: `${Math.max(4, Math.min(100, meter.value))}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
                            <div className="bg-surface-2 px-2 py-1.5">
                              <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-mute-2">
                                context
                              </div>
                              <div className="mt-0.5 text-[10.5px] text-bone-dim">
                                {model ? formatTokens(model.contextWindow) : "—"}
                              </div>
                            </div>
                            <div className="bg-surface-2 px-2 py-1.5">
                              <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-mute-2">
                                quota
                              </div>
                              <div className="mt-0.5 text-[10.5px] text-bone-dim">
                                {model?.free ? "free tier" : "paid key"}
                              </div>
                            </div>
                          </div>
                        </div>
                        <p className="mt-5 text-[10px] leading-relaxed text-mute-2">
                          Runs this prompt against the same transcript the chat uses. Nothing is written
                          back until you keep an answer.
                        </p>
                      </div>
                    )}
                  </div>

                  <footer className="flex items-center gap-2 border-t border-line px-2 py-1.5 text-[9px] text-mute-2">
                    {result?.tokens ? <span>~{result.tokens} tok</span> : <span>{model?.free ? "free tier" : "paid key"}</span>}
                    {result?.demo ? (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="text-amber/80">preview text</span>
                      </>
                    ) : null}
                    <div className="ml-auto flex items-center gap-0.5">
                      <button
                        onClick={() => void retry(key)}
                        disabled={playground.running || !result}
                        className="grid h-6 w-6 place-items-center rounded-md text-mute-2 transition-colors hover:bg-overlay/5 hover:text-bone-dim disabled:opacity-30"
                        title="Retry just this column"
                      >
                        <RefreshCw size={11} />
                      </button>
                      <button
                        onClick={async () => {
                          if (!result?.text) return;
                          if (await copyText(result.text)) toast({ title: "Copied answer", tone: "success" });
                        }}
                        disabled={!result?.text}
                        className="grid h-6 w-6 place-items-center rounded-md text-mute-2 transition-colors hover:bg-overlay/5 hover:text-bone-dim disabled:opacity-40"
                        title="Copy answer"
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        onClick={() => void keep(key)}
                        disabled={!result?.text || status !== "done"}
                        className={cn(
                          "rounded-md px-2 py-1 text-[9.5px] font-medium transition-colors",
                          result?.text && status === "done"
                            ? "bg-overlay/7 text-bone hover:bg-overlay/12"
                            : "text-mute-2/60",
                        )}
                        title="Append this answer to the thread"
                      >
                        Keep in thread
                      </button>
                    </div>
                  </footer>
                </motion.section>
              );
            })}
          </div>

          <section className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface-2">
            <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-brand/10 text-brand-soft">
                <Crown size={12} />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-medium text-bone-dim">Council</div>
                <div className="truncate text-[9.5px] text-mute-2">
                  {synthesis.demo
                    ? "local synthesis · no judge model connected"
                    : synthesis.modelName
                      ? `judged by ${synthesis.modelName}`
                      : "one judge merges the strongest points"}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-1.5 text-[9px]">
                {synthesis.running ? (
                  <span className="inline-flex items-center gap-1 text-sky">
                    <Loader2 size={9} className="animate-spin" /> synthesising
                  </span>
                ) : synthesis.text ? (
                  <span className="text-mint">ready</span>
                ) : null}
              </div>
            </header>

            <div className="px-3.5 py-3">
              {synthesis.limit ? (
                <div className="rounded-xl border border-amber/25 bg-amber/[0.05] p-3 text-[10.5px] leading-relaxed text-amber/80">
                  {synthesis.limit.message}. The judge becomes available again in{" "}
                  <Countdown until={synthesis.limit.resetAt} />.
                </div>
              ) : synthesis.error ? (
                <div className="rounded-xl border border-rose/25 bg-rose/[0.05] p-3 text-[11px] leading-relaxed text-rose/85">
                  {synthesis.error}
                </div>
              ) : synthesis.text ? (
                <Markdown content={synthesis.text} />
              ) : synthesis.running ? (
                <div className="flex items-center gap-1.5 py-1 text-[11px] text-mute-2">
                  <span className="typing-dots">
                    <span /><span /><span />
                  </span>
                  reading every finished column…
                </div>
              ) : (
                <p className="text-[10.5px] leading-relaxed text-mute-2">
                  {finished >= 2
                    ? `${finished} columns finished. A judge reads them all and writes one answer that keeps the strongest points and settles the disagreements.`
                    : "Finish at least two columns, then merge them into a single answer."}
                </p>
              )}
            </div>

            <footer className="flex flex-wrap items-center gap-2 border-t border-line px-2 py-1.5 text-[9px] text-mute-2">
              {synthesis.text ? (
                <span className="px-1">{synthesis.text.trim().split(/\s+/).length} words</span>
              ) : (
                <span className="px-1">{finished} of {columns.length} answered</span>
              )}
              <div className="ml-auto flex items-center gap-0.5">
                {synthesis.running ? (
                  <button
                    onClick={stopCouncil}
                    className="inline-flex items-center gap-1 rounded-md border border-overlay/15 bg-overlay/6 px-2 py-1 text-[9.5px] font-medium text-bone transition-colors hover:bg-overlay/10"
                  >
                    <Square size={9} fill="currentColor" /> Stop
                  </button>
                ) : (
                  <button
                    onClick={() => void runCouncil()}
                    disabled={finished < 2}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[9.5px] font-medium transition-colors",
                      finished >= 2
                        ? "bg-bone text-on-bone hover:bg-paper"
                        : "cursor-not-allowed text-mute-2/60",
                    )}
                    title="Merge the finished columns with a judge model"
                  >
                    <Sparkles size={9} /> {synthesis.text ? "Re-synthesise" : "Synthesise"}
                  </button>
                )}
                {synthesis.text && !synthesis.running ? (
                  <button
                    onClick={() => void keepCouncil()}
                    className="inline-flex items-center gap-1 rounded-md bg-overlay/7 px-2 py-1 text-[9.5px] font-medium text-bone transition-colors hover:bg-overlay/12"
                    title="Append the synthesis to the thread"
                  >
                    <Check size={9} /> Keep in thread
                  </button>
                ) : null}
              </div>
            </footer>
          </section>

          {!playground.prompt && !playground.running ? (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <span className="text-[9.5px] font-semibold tracking-[0.16em] text-mute-2 uppercase">Try</span>
              {PROMPT_IDEAS.map((idea) => (
                <button
                  key={idea}
                  onClick={() => {
                    setPrompt(idea);
                    textareaRef.current?.focus();
                  }}
                  className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-left text-[10.5px] text-mute transition-colors hover:border-overlay/15 hover:text-bone-dim"
                >
                  {truncate(idea, 52)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div aria-live="polite" className="sr-only">
        {playground.running
          ? `${finished} of ${columns.length} columns finished.`
          : columns.length
            ? `Comparison idle. ${finished} of ${columns.length} columns have an answer.`
            : "No comparison yet."}
      </div>

      <div className="shrink-0 border-t border-line bg-surface-1/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto w-full max-w-[1180px]">
          <div className="flex items-end gap-2 rounded-xl border border-line bg-surface-3 p-1.5 transition-colors focus-within:border-overlay/20">
            <textarea
              ref={textareaRef}
              value={playground.prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={1}
              placeholder="Ask once — every column answers with the thread's context…"
              className="scroll-thin max-h-[140px] min-h-[36px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[13px] leading-relaxed text-bone placeholder:text-mute-2 focus:outline-none"
            />
            <div className="flex items-center gap-1.5 pb-0.5 pr-0.5">
              <span className="hidden items-center gap-1 rounded-md border border-line px-1.5 py-1 font-mono text-[9px] text-mute-2 sm:flex">
                ⌘↵
              </span>
              {playground.running ? (
                <button
                  onClick={stop}
                  className="grid h-8 w-8 place-items-center rounded-lg border border-overlay/15 bg-overlay/6 text-bone transition-colors hover:bg-overlay/10"
                  title="Stop all columns"
                >
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <motion.button
                  onClick={submit}
                  disabled={!playground.prompt.trim()}
                  whileTap={{ scale: 0.95 }}
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-lg transition-colors",
                    playground.prompt.trim()
                      ? "bg-bone text-on-bone hover:bg-paper"
                      : "cursor-not-allowed border border-line bg-overlay/[3%] text-mute-2",
                  )}
                  title="Run across all columns"
                >
                  <ArrowUp size={15} strokeWidth={2.5} />
                </motion.button>
              )}
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3 text-[9.5px] text-mute-2">
            <span>parallel run · independent limits · shared transcript</span>
            <span className="truncate">
              {conversation ? `Context: ${truncate(conversation.title, 48)}` : "Context: a new thread will be created"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

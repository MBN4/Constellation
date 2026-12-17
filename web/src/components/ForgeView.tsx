import { useEffect, useState } from "react";
import {
  AlertTriangle,
  AppWindow,
  ArrowRight,
  Code2,
  Download,
  ExternalLink,
  FileDown,
  FlaskConical,
  Hammer,
  Loader2,
  Monitor,
  RotateCcw,
  Send,
  Smartphone,
  Moon,
  Square,
  Sun,
  Wand2,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { previewDoc } from "@/lib/preview";
import { cn, formatTokens, relativeTime } from "@/lib/utils";

const PREVIEW_THEMES = [
  { value: "auto", icon: AppWindow, label: "Preview follows the app" },
  { value: "dark", icon: Moon, label: "Force an ink preview" },
  { value: "light", icon: Sun, label: "Force a bone preview" },
] as const;

const EXAMPLES = [
  { label: "Photoshop", detail: "layer-based image editor with a working brush" },
  { label: "Linear", detail: "issue tracker with keyboard-first navigation" },
  { label: "Notion", detail: "block editor with a slash command menu" },
  { label: "Figma", detail: "multiplayer canvas with frames and layers" },
  { label: "n8n", detail: "node graph with draggable connections" },
];

function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function ForgeView() {
  const forge = useApp((s) => s.forge);
  const theme = useApp((s) => s.theme);
  const previewTheme = useApp((s) => s.previewTheme);
  const setPreviewTheme = useApp((s) => s.setPreviewTheme);
  const models = useApp((s) => s.models);
  const setReference = useApp((s) => s.setForgeReference);
  const setExtra = useApp((s) => s.setForgeExtra);
  const setFidelity = useApp((s) => s.setForgeFidelity);
  const setFeedback = useApp((s) => s.setForgeFeedback);
  const analyze = useApp((s) => s.analyzeForge);
  const run = useApp((s) => s.runForge);
  const stop = useApp((s) => s.stopForge);
  const loadVersion = useApp((s) => s.loadForgeVersion);
  const deleteVersion = useApp((s) => s.deleteForgeVersion);
  const saveFolder = useApp((s) => s.saveForgeFolder);
  const toBuilder = useApp((s) => s.forgeToBuilder);

  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const hasOutput = Boolean(forge.html);
  const workspaceMode = theme === "light" ? "light" : "dark";
  const liveCode = forge.running && Boolean(forge.code);
  const model = models.find((m) => m.key === forge.modelName);

  useEffect(() => {
    if (hasOutput) setTab("preview");
  }, [hasOutput]);

  const open = () => {
    if (!forge.html) return;
    const blob = new Blob([forge.html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 20_000);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* Brief rail */}
      <aside className="scroll-thin flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-line p-3 lg:w-[352px] lg:border-b-0 lg:border-r">
        <div>
          <div className="flex items-center gap-1.5">
            <FlaskConical size={13} className="text-brand-soft" />
            <h1 className="font-display text-[15px] font-semibold tracking-[-0.02em] text-bone">Forge</h1>
            <span className="rounded border border-line bg-surface-3 px-1 py-px text-[8.5px] uppercase tracking-[0.14em] text-mute-2">
              original build
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-mute">
            Point it at a product. Forge reads the workflow and builds an original, working app that reproduces it —
            new name, no copied assets, MBN badge on the result.
          </p>
        </div>

        <label className="block">
          <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">
            Reference
          </span>
          <textarea
            value={forge.reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="Paste a product URL, or describe the app: “a layer-based image editor with a brush, eraser and undo”"
            rows={3}
            spellCheck={false}
            className="w-full resize-y rounded-xl border border-line bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-bone outline-none transition placeholder:text-mute-2/60 focus:border-brand/45"
          />
        </label>

        <div className="flex flex-wrap gap-1">
          {EXAMPLES.map((example) => (
            <button
              key={example.label}
              onClick={() => setReference(`${example.label} — ${example.detail}`)}
              className="rounded-md border border-line bg-surface-2 px-1.5 py-1 text-[9.5px] text-mute transition hover:border-overlay/15 hover:text-bone"
            >
              {example.label}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          <button
            onClick={() => void analyze()}
            disabled={forge.analyzing || !forge.reference.trim()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10.5px] text-mute transition hover:border-overlay/15 hover:text-bone disabled:opacity-40"
          >
            {forge.analyzing ? <Loader2 size={11} className="animate-spin" /> : <Wand2 size={11} />}
            {forge.analyzing ? "Reading…" : "Read reference"}
          </button>
          <div className="flex rounded-lg border border-line bg-surface-2 p-0.5">
            {(["faithful", "better"] as const).map((value) => (
              <button
                key={value}
                onClick={() => setFidelity(value)}
                className={cn(
                  "rounded-md px-2 py-1 text-[9.5px] capitalize transition",
                  forge.fidelity === value ? "bg-overlay/10 text-bone" : "text-mute-2 hover:text-bone",
                )}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        {forge.analysis ? (
          <div className="rounded-xl border border-line bg-surface-2 p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-mint" />
              <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-bone-dim">
                {forge.analysis.title}
              </span>
              <span className="rounded border border-line px-1 py-px text-[8.5px] uppercase tracking-wider text-mute-2">
                {forge.analysis.kind}
              </span>
            </div>
            {forge.analysis.description ? (
              <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-mute-2">
                {forge.analysis.description}
              </p>
            ) : null}
            {forge.analysis.headings.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {forge.analysis.headings.slice(0, 5).map((heading) => (
                  <span
                    key={heading}
                    className="max-w-full truncate rounded border border-line bg-surface-3 px-1 py-px text-[9px] text-mute-2"
                  >
                    {heading}
                  </span>
                ))}
              </div>
            ) : null}
            {forge.analysis.palette.length ? (
              <div className="mt-1.5 flex items-center gap-1">
                {forge.analysis.palette.map((color) => (
                  <span
                    key={color}
                    title={color}
                    className="h-3.5 w-3.5 rounded border border-line-2"
                    style={{ background: color }}
                  />
                ))}
                <span className="ml-1 text-[9px] text-mute-2/60">palette hints</span>
              </div>
            ) : null}
          </div>
        ) : null}

        <label className="block">
          <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">
            Extra direction
          </span>
          <textarea
            id="forge-extra"
            value={forge.extra}
            onChange={(event) => setExtra(event.target.value)}
            placeholder="Optional: “keep the dark toolbar, add a command palette, make undo work”"
            rows={3}
            className="w-full resize-y rounded-xl border border-line bg-surface-2 px-3 py-2 text-[11.5px] leading-relaxed text-bone outline-none transition placeholder:text-mute-2/60 focus:border-brand/45"
          />
        </label>

        <button
          onClick={() => void run()}
          disabled={forge.running || !forge.reference.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-bone px-3 py-2 text-[12px] font-semibold text-on-bone transition hover:bg-paper active:scale-[0.99] disabled:opacity-40"
        >
          {forge.running ? <Loader2 size={13} className="animate-spin" /> : <Hammer size={13} />}
          {forge.running ? "Forging…" : hasOutput ? "Forge another version" : "Forge it"}
        </button>

        <button
          onClick={() => void run(true)}
          disabled={forge.running || !forge.reference.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-3 px-3 py-1.5 text-[10.5px] text-mute transition hover:border-overlay/15 hover:text-bone disabled:opacity-40"
          title="Stream a built-in example build instantly — no model call"
        >
          <Zap size={10} /> Instant preview
        </button>

        <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-[9.5px] leading-relaxed text-mute-2">
          <span className="font-medium text-mute">Scope:</span> Forge builds an original implementation of the
          workflow, including capabilities the reference sells as premium — implemented from scratch, never by
          bypassing a licence or account check. No logos or marketing copy are copied. Every generated app carries the
          MBN badge. A small local model can take minutes to write a full page — Instant preview shows the shape
          immediately.
        </div>

        {forge.versions.length ? (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">Forged</span>
              <span className="text-[9px] text-mute-2/60">{forge.versions.length} versions</span>
            </div>
            <div className="space-y-1">
              {forge.versions.map((version) => (
                <div
                  key={version.id}
                  className={cn(
                    "group rounded-lg border px-2 py-1.5 transition",
                    forge.activeVersionId === version.id
                      ? "border-brand/35 bg-brand/[0.05]"
                      : "border-line bg-surface-2 hover:border-overlay/15",
                  )}
                >
                  <button onClick={() => loadVersion(version.id)} className="block w-full text-left">
                    <div className="truncate text-[10.5px] text-bone-dim">{version.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-mute-2/70">
                      <span>{relativeTime(version.createdAt)}</span>
                      <span>·</span>
                      <span>{version.modelName}</span>
                      {version.incomplete ? <span className="text-amber">partial</span> : null}
                    </div>
                  </button>
                  <div className="mt-1 flex gap-1">
                    <button
                      onClick={() => loadVersion(version.id)}
                      className="rounded px-1 py-0.5 text-[9px] text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                    >
                      Load
                    </button>
                    <button
                      onClick={() => deleteVersion(version.id)}
                      className="rounded px-1 py-0.5 text-[9px] text-mute-2/60 opacity-0 transition group-hover:opacity-100 hover:text-rose"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </aside>

      {/* Stage */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2.5 py-2">
          <div className="flex rounded-lg border border-line bg-surface-2 p-0.5">
            {(["preview", "code"] as const).map((value) => (
              <button
                key={value}
                data-active={tab === value}
                onClick={() => setTab(value)}
                className={cn(
                  "rounded-md px-2 py-1 text-[10px] capitalize transition",
                  tab === value ? "bg-overlay/10 text-bone" : "text-mute-2 hover:text-bone",
                )}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="flex rounded-lg border border-line bg-surface-2 p-0.5">
            <button
              onClick={() => setDevice("desktop")}
              data-active={device === "desktop"}
              className={cn(
                "grid h-6 w-7 place-items-center rounded-md transition",
                device === "desktop" ? "bg-overlay/10 text-bone" : "text-mute-2 hover:text-bone",
              )}
              title="Desktop"
            >
              <Monitor size={12} />
            </button>
            <button
              onClick={() => setDevice("mobile")}
              data-active={device === "mobile"}
              className={cn(
                "grid h-6 w-7 place-items-center rounded-md transition",
                device === "mobile" ? "bg-overlay/10 text-bone" : "text-mute-2 hover:text-bone",
              )}
              title="Mobile"
            >
              <Smartphone size={12} />
            </button>
          </div>

          <div className="seg" title="Preview theme">
            {PREVIEW_THEMES.map(({ value, icon: Icon, label }) => (
              <button
                key={value}
                data-active={previewTheme === value}
                onClick={() => setPreviewTheme(value)}
                title={label}
                aria-label={label}
                aria-pressed={previewTheme === value}
              >
                <Icon size={11} />
              </button>
            ))}
          </div>

          <span className="ml-1 hidden items-center gap-1 text-[9.5px] text-mute-2 sm:inline-flex">
            <Code2 size={10} />
            {forge.code ? `${forge.code.split("\n").length} lines` : "no code yet"}
            {forge.code ? <span className="opacity-50">· {formatTokens(forge.code.length / 3.6)} tok</span> : null}
          </span>

          <div className="ml-auto flex items-center gap-1">
            {forge.running ? (
              <button
                onClick={stop}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10px] text-mute transition hover:text-bone"
              >
                <Square size={10} fill="currentColor" /> Stop
              </button>
            ) : null}
            <button
              onClick={open}
              disabled={!hasOutput}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10px] text-mute transition hover:text-bone disabled:opacity-40"
            >
              <ExternalLink size={10} /> Open
            </button>
            <button
              onClick={() =>
                downloadText(
                  forge.html,
                  `${(forge.analysis?.title ?? "forged-app").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.html`,
                )
              }
              disabled={!hasOutput}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10px] text-mute transition hover:text-bone disabled:opacity-40"
            >
              <Download size={10} /> HTML
            </button>
            <button
              onClick={() => void saveFolder()}
              disabled={!hasOutput}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-3 px-2 py-1.5 text-[10px] text-mute transition hover:text-bone disabled:opacity-40"
            >
              <FileDown size={10} /> Save
            </button>
            <button
              onClick={toBuilder}
              disabled={!hasOutput}
              className="inline-flex items-center gap-1 rounded-lg border border-brand/40 bg-brand/10 px-2 py-1.5 text-[10px] text-brand-soft transition hover:bg-brand/15 disabled:opacity-40"
            >
              <ArrowRight size={10} /> To Builder
            </button>
          </div>
        </div>

        {forge.limit ? (
          <div className="flex items-center gap-2 border-b border-amber/25 bg-amber/[0.06] px-3 py-2 text-[11px] text-amber">
            <AlertTriangle size={12} />
            {forge.limit.modelName} is cooling down — {forge.limit.message}
          </div>
        ) : null}
        {forge.incomplete && !forge.running ? (
          <div className="flex items-center gap-2 border-b border-amber/25 bg-amber/[0.06] px-3 py-2 text-[11px] text-amber">
            <AlertTriangle size={12} />
            The model stopped before closing the document. The preview shows what arrived — run it again for a full app.
          </div>
        ) : null}
        {forge.error ? (
          <div className="flex items-center gap-2 border-b border-rose/25 bg-rose/[0.06] px-3 py-2 text-[11px] text-rose">
            <AlertTriangle size={12} /> {forge.error}
          </div>
        ) : null}

        {hasOutput || forge.running ? (
          <div className="border-b border-line bg-surface-1 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-mute-2">
                <Wand2 size={9} /> Refine
              </span>
              <input
                value={forge.feedback}
                onChange={(event) => setFeedback(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !forge.running && forge.feedback.trim() && hasOutput) {
                    event.preventDefault();
                    void run(false, { iterate: true });
                  }
                }}
                disabled={forge.running || !hasOutput}
                maxLength={2000}
                placeholder="What should change? e.g. “make the toolbar sticky and add a command palette”"
                className="h-7 min-w-[180px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-[10.5px] text-bone outline-none transition placeholder:text-mute-2/60 focus:border-brand/45 disabled:opacity-50"
                aria-label="Feedback for the current build"
              />
              <button
                onClick={() => void run(false, { iterate: true })}
                disabled={forge.running || !hasOutput || !forge.feedback.trim()}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-bone px-2.5 text-[10.5px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-40"
                title="Revise the current build with this feedback"
              >
                {forge.running ? <Loader2 size={10} className="animate-spin" /> : <Send size={10} />}
                {forge.running ? "Forging…" : "Revise"}
              </button>
            </div>
            {hasOutput && !forge.running ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {["Keep the layout, tighten spacing", "Add keyboard shortcuts", "Improve the mobile layout", "Add dark mode"].map(
                  (suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => setFeedback(suggestion)}
                      className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[9px] text-mute-2 transition hover:border-overlay/20 hover:text-bone"
                    >
                      {suggestion}
                    </button>
                  ),
                )}
                <span className="ml-auto text-[9px] text-mute-2/60">
                  Revises the current version · each pass is saved in Forged
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="relative min-h-0 flex-1 bg-surface-0 p-2.5">
          {hasOutput || liveCode ? (
            tab === "preview" && hasOutput ? (
              <div className="relative mx-auto h-full w-full" style={{ maxWidth: device === "mobile" ? 430 : undefined }}>
                <iframe
                  title="Forged app preview"
                  srcDoc={previewDoc(forge.html, previewTheme, workspaceMode)}
                  sandbox="allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock"
                  className="h-full w-full rounded-xl border border-line bg-surface-1"
                />
              </div>
            ) : (
              <pre className="scroll-thin h-full overflow-auto rounded-xl border border-line bg-surface-1 p-3 font-mono text-[10.5px] leading-relaxed text-bone-dim">
                {forge.code || forge.html}
                {forge.running ? <span className="caret" /> : null}
              </pre>
            )
          ) : (
            <div className="grid h-full place-items-center">
              <div className="max-w-sm px-6 text-center">
                <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface-2 text-brand-soft">
                  {forge.running ? <Loader2 size={18} className="animate-spin" /> : <FlaskConical size={18} />}
                </div>
                <h2 className="mt-3 font-display text-[16px] font-semibold tracking-[-0.02em] text-bone">
                  {forge.running ? "Reading the reference" : "Nothing forged yet"}
                </h2>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-mute-2">
                  {forge.running
                    ? "Forge is extracting the workflow, then writing the app live. The first paint can take a minute on a local model."
                    : "Give it a link or a sentence. It returns a single-file app you can open, edit in App Builder, or save to disk."}
                </p>
                {!forge.running ? (
                  <button
                    onClick={() => void run()}
                    disabled={!forge.reference.trim()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-[10.5px] text-mute transition hover:text-bone disabled:opacity-40"
                  >
                    <RotateCcw size={10} /> Start from the reference above
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-line px-3 py-1.5 text-[9.5px] text-mute-2/70">
          <span className="inline-flex items-center gap-1">
            <FlaskConical size={9} /> Forge
          </span>
          <span className="opacity-50">·</span>
          <span>{model?.name ?? forge.modelName ?? "auto-routed model"}</span>
          <span className="ml-auto">single file · no external requests · MBN watermark</span>
        </div>
      </section>
    </div>
  );
}

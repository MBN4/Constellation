import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AppWindow,
  ArrowUp,
  Blocks,
  Check,
  Code,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileCode2,
  FolderDown,
  GitCompareArrows,
  History,
  ImagePlus,
  Loader2,
  Monitor,
  Moon,
  Pencil,
  RefreshCw,
  Save,
  Smartphone,
  Sun,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  TriangleAlert,
  Wand2,
  X,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, copyText, relativeTime, truncate } from "@/lib/utils";
import { ModelMenu } from "./ModelMenu";
import { createZip, downloadBlob } from "@/lib/zip";
import { previewDoc, type PreviewTheme } from "@/lib/preview";
import { Countdown } from "./Countdown";

type TemplateShape = "grid" | "list" | "form" | "chart" | "board" | "timer";

const PREVIEW_THEMES: Array<{ value: PreviewTheme; icon: typeof AppWindow; label: string }> = [
  { value: "auto", icon: AppWindow, label: "Preview follows the app" },
  { value: "dark", icon: Moon, label: "Force an ink preview" },
  { value: "light", icon: Sun, label: "Force a bone preview" },
];

const TEMPLATES: Array<{ name: string; brief: string; shape: TemplateShape; hue: string }> = [
  {
    name: "Habit tracker",
    brief: "A calm habit tracker with streaks, a weekly grid and local storage.",
    shape: "grid",
    hue: "bg-mint",
  },
  {
    name: "Invoice",
    brief: "An invoice generator: line items, tax, live totals, print-friendly.",
    shape: "form",
    hue: "bg-brand",
  },
  {
    name: "Focus timer",
    brief: "A pomodoro timer with task labels and a focus-session log.",
    shape: "timer",
    hue: "bg-amber",
  },
  {
    name: "Reading list",
    brief: "A reading-list dashboard with covers, filters and progress.",
    shape: "list",
    hue: "bg-sky",
  },
  {
    name: "Budget",
    brief: "A monthly budget with categories, an editable table and a spend chart.",
    shape: "chart",
    hue: "bg-rose",
  },
  {
    name: "Kanban",
    brief: "A three-column kanban board with drag and drop and local persistence.",
    shape: "board",
    hue: "bg-brand",
  },
];

function TemplatePreview({ shape, hue }: { shape: TemplateShape; hue: string }) {
  return (
    <div className="flex h-12 w-full gap-1 overflow-hidden rounded-md border border-line bg-surface-0 p-1">
      <div className="flex w-3 flex-col gap-0.5">
        <span className={cn("h-1.5 w-full rounded-[2px]", hue)} />
        <span className="h-1 w-full rounded-[2px] bg-overlay/10" />
        <span className="h-1 w-full rounded-[2px] bg-overlay/10" />
        <span className="h-1 w-full rounded-[2px] bg-overlay/10" />
      </div>
      {shape === "grid" ? (
        <div className="grid flex-1 grid-cols-4 gap-0.5">
          {Array.from({ length: 16 }).map((_, index) => (
            <span key={index} className={cn("rounded-[2px]", index % 5 === 0 ? hue : "bg-overlay/10")} />
          ))}
        </div>
      ) : shape === "list" ? (
        <div className="flex flex-1 flex-col gap-1">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex items-center gap-1">
              <span className="h-3 w-2.5 rounded-[2px] bg-overlay/15" />
              <span className="h-1 flex-1 rounded-[2px] bg-overlay/10" />
            </div>
          ))}
        </div>
      ) : shape === "form" ? (
        <div className="flex flex-1 flex-col gap-1">
          <span className="h-1.5 w-1/2 rounded-[2px] bg-overlay/15" />
          <span className="h-1 w-2/3 rounded-[2px] bg-overlay/10" />
          <span className="h-1 w-1/3 rounded-[2px] bg-overlay/10" />
          <span className={cn("mt-auto h-2 w-1/3 rounded-[2px]", hue)} />
        </div>
      ) : shape === "chart" ? (
        <div className="flex flex-1 items-end gap-0.5">
          {[40, 65, 30, 80, 55, 70].map((value, index) => (
            <span key={index} className={cn("flex-1 rounded-t-[2px]", index === 3 ? hue : "bg-overlay/12")} style={{ height: `${value}%` }} />
          ))}
        </div>
      ) : shape === "board" ? (
        <div className="grid flex-1 grid-cols-3 gap-0.5">
          {[0, 1, 2].map((column) => (
            <div key={column} className="flex flex-col gap-0.5 rounded-[2px] bg-overlay/[0.06] p-0.5">
              <span className="h-1 w-full rounded-[1px] bg-overlay/15" />
              <span className={cn("h-2 w-full rounded-[1px]", column === 0 ? hue : "bg-overlay/12")} />
              <span className="h-2 w-full rounded-[1px] bg-overlay/12" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid flex-1 place-items-center">
          <span className={cn("grid h-7 w-7 place-items-center rounded-full border-2", shape === "timer" ? "border-current text-amber" : "")}>
            <span className="h-2 w-0.5 rounded-full bg-current" />
          </span>
        </div>
      )}
    </div>
  );
}

export function AppBuilderView() {
  const builder = useApp((s) => s.builder);
  const theme = useApp((s) => s.theme);
  const previewTheme = useApp((s) => s.previewTheme);
  const setPreviewTheme = useApp((s) => s.setPreviewTheme);
  const models = useApp((s) => s.models);
  const conversation = useApp((s) => s.conversation);
  const settings = useApp((s) => s.settings);
  const selectModel = useApp((s) => s.selectModel);
  const setBrief = useApp((s) => s.setBuildBrief);
  const run = useApp((s) => s.runBuild);
  const stop = useApp((s) => s.stopBuild);
  const saveToThread = useApp((s) => s.saveBuildToThread);
  const setReferenceImage = useApp((s) => s.setBuildReferenceImage);
  const saveFolder = useApp((s) => s.saveBuildFolder);
  const setModal = useApp((s) => s.setModal);
  const loadVersion = useApp((s) => s.loadBuildVersion);
  const deleteVersion = useApp((s) => s.deleteBuildVersion);
  const applyBuildEdit = useApp((s) => s.applyBuildEdit);
  const toast = useApp((s) => s.toast);

  const [view, setView] = useState<"preview" | "code">("preview");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [showHistory, setShowHistory] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [showConsole, setShowConsole] = useState(false);
  const [logs, setLogs] = useState<Array<{ id: string; level: string; text: string; at: number }>>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const streamRef = useRef<HTMLPreElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const modelKey = conversation?.modelKey ?? settings.defaultModelKey ?? models[0]?.key ?? "";
  const workspaceMode = theme === "light" ? "light" : "dark";
  const codeLines = useMemo(() => (builder.code ? builder.code.split("\n").length : 0), [builder.code]);

  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [builder.code]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { source?: string; level?: string; text?: string } | null;
      if (!data || data.source !== "constellation-preview") return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      setLogs((previous) => [
        ...previous.slice(-79),
        {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          level: typeof data.level === "string" ? data.level : "log",
          text: String(data.text ?? "").slice(0, 1200),
          at: Date.now(),
        },
      ]);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    setLogs([]);
  }, [builder.activeVersionId]);

  useEffect(() => {
    if (!editing) setDraft(builder.code);
  }, [builder.code, editing]);

  const errorCount = useMemo(() => logs.filter((entry) => entry.level === "error").length, [logs]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(180, el.scrollHeight)}px`;
  }, [builder.brief]);

  const submit = () => {
    if (builder.running) return;
    void run();
  };

  const openBuild = () => {
    if (!builder.html) return;
    const blob = new Blob([builder.html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const download = () => {
    if (!builder.html) return;
    const blob = new Blob([builder.html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(builder.brief.split(/\s+/).slice(0, 4).join("-") || "app").toLowerCase()}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const downloadZip = () => {
    if (!builder.html) return;
    const slug = (builder.brief.split(/\s+/).slice(0, 4).join("-") || "app").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    const files = [
      { name: "index.html", content: builder.html },
      {
        name: "README.md",
        content: [
          `# ${slug}`,
          "",
          builder.brief,
          "",
          "Built with Constellation App Builder. Open index.html in any browser — no build step, no dependencies.",
          "",
        ].join("\n"),
      },
      { name: "brief.txt", content: builder.brief },
    ];
    downloadBlob(createZip(files), `${slug}.zip`);
  };

  const onPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const image = [...event.clipboardData.items].find((item) => item.type.startsWith("image/"));
    if (!image) return;
    const file = image.getAsFile();
    if (!file) return;
    event.preventDefault();
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? "");
      if (url) {
        setReferenceImage(url);
        toast({ title: "Screenshot attached", detail: "Used as a visual reference when the model supports images.", tone: "success" });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 sm:px-5">
        <div className="min-w-0">
          <h1 className="font-display text-[20px] font-medium leading-none tracking-[-0.035em] text-bone">App Builder</h1>
          <p className="text-[10.5px] text-mute-2">
            Brief in, working single-file app out — built from this thread's context.
          </p>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <div className="seg">
            <button data-active={view === "preview"} onClick={() => setView("preview")}>
              <span className="inline-flex items-center gap-1"><Eye size={10} /> Preview</span>
            </button>
            <button data-active={view === "code"} onClick={() => setView("code")}>
              <span className="inline-flex items-center gap-1"><Code size={10} /> Code</span>
            </button>
          </div>

          {view === "preview" && builder.html ? (
            <>
              <div className="seg">
                <button data-active={device === "desktop"} onClick={() => setDevice("desktop")} title="Desktop">
                  <Monitor size={11} />
                </button>
                <button data-active={device === "mobile"} onClick={() => setDevice("mobile")} title="Mobile">
                  <Smartphone size={11} />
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
            </>
          ) : null}

          <button
            onClick={() => {
              if (!builder.code) return;
              void copyText(builder.code).then((ok) => {
                if (ok) toast({ title: "Code copied", tone: "success" });
              });
            }}
            disabled={!builder.code}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-3 text-mute transition-colors hover:border-overlay/15 hover:text-bone disabled:opacity-40"
            title="Copy HTML"
          >
            <Copy size={12} />
          </button>
          <button
            onClick={download}
            disabled={!builder.html}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-3 text-mute transition-colors hover:border-overlay/15 hover:text-bone disabled:opacity-40"
            title="Download .html"
          >
            <Download size={12} />
          </button>
          <button
            onClick={openBuild}
            disabled={!builder.html}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-3 text-mute transition-colors hover:border-overlay/15 hover:text-bone disabled:opacity-40"
            title="Open in a new tab"
          >
            <ExternalLink size={12} />
          </button>
          <button
            onClick={downloadZip}
            disabled={!builder.html}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-3 text-mute transition-colors hover:border-overlay/15 hover:text-bone disabled:opacity-40"
            title="Download .zip (index.html + README)"
          >
            <FileArchive size={12} />
          </button>
          <button
            onClick={() => void saveFolder()}
            disabled={!builder.html}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-3 text-mute transition-colors hover:border-overlay/15 hover:text-bone disabled:opacity-40"
            title="Write the folder to disk"
          >
            <FolderDown size={12} />
          </button>
          <button
            onClick={() => setModal("diff")}
            disabled={builder.versions.length < 2}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line bg-surface-3 text-mute transition-colors hover:border-overlay/15 hover:text-bone disabled:opacity-40"
            title="Compare build versions (⌘⇧D)"
          >
            <GitCompareArrows size={12} />
          </button>
          <button
            onClick={() => void saveToThread()}
            disabled={!builder.html}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[10.5px] font-medium transition-colors",
              builder.html
                ? "bg-bone text-on-bone hover:bg-paper"
                : "cursor-not-allowed border border-line bg-overlay/[3%] text-mute-2",
            )}
          >
            <Check size={11} /> Save to thread
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col border-t border-line bg-surface-1 lg:w-[330px] lg:border-r lg:border-t-0">
          <div className="scroll-thin flex-1 overflow-y-auto p-3.5">
            <div className="flex items-center gap-1.5 text-[9.5px] font-semibold tracking-[0.16em] text-mute-2 uppercase">
              <Wand2 size={11} className="text-brand-soft" /> Brief
            </div>
            <textarea
              ref={textareaRef}
              value={builder.brief}
              onChange={(event) => setBrief(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  submit();
                }
              }}
              onPaste={onPaste}
              rows={4}
              placeholder="Describe the app: what it does, who it's for, and the one interaction that has to feel great."
              className="scroll-thin mt-2 w-full resize-none rounded-xl border border-line bg-surface-3 px-3 py-2.5 text-[12px] leading-relaxed text-bone placeholder:text-mute-2 transition-colors focus:border-overlay/20 focus:outline-none"
            />

            {builder.referenceImage ? (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-surface-2 p-1.5">
                <img src={builder.referenceImage} alt="Pasted reference" className="h-9 w-12 rounded border border-line object-cover" />
                <span className="min-w-0 flex-1 text-[9.5px] leading-snug text-mute-2">
                  Reference screenshot · sent only to vision models
                </span>
                <button
                  onClick={() => setReferenceImage(null)}
                  className="grid h-5 w-5 place-items-center rounded text-mute-2 transition hover:bg-overlay/5 hover:text-rose"
                  title="Remove reference"
                >
                  <X size={10} />
                </button>
              </div>
            ) : null}

            {!builder.brief && !builder.code ? (
              <div className="mt-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[9px] uppercase tracking-[0.14em] text-mute-2">Start from a template</span>
                  <span className="inline-flex items-center gap-1 text-[9px] text-mute-2/60">
                    <ImagePlus size={9} /> paste a screenshot anywhere in the brief
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TEMPLATES.map((template) => (
                    <button
                      key={template.name}
                      onClick={() => {
                        setBrief(template.brief);
                        textareaRef.current?.focus();
                      }}
                      className="rounded-lg border border-line bg-surface-2 p-1.5 text-left transition-colors hover:border-overlay/20 hover:bg-overlay/[0.03]"
                    >
                      <TemplatePreview shape={template.shape} hue={template.hue} />
                      <span className="mt-1 block truncate text-[10px] font-medium text-bone-dim">{template.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-3 rounded-xl border border-line bg-surface-2 p-2">
              <div className="flex items-center justify-between px-1 pb-1">
                <span className="text-[9px] tracking-[0.14em] text-mute-2 uppercase">Builder model</span>
                <span className="text-[9px] text-mute-2">{models.filter((m) => m.free).length} free</span>
              </div>
              <ModelMenu value={modelKey} models={models} onSelect={(key) => void selectModel(key)} width={290} />
            </div>

            <div className="mt-3 flex items-center gap-2">
              {builder.running ? (
                <button
                  onClick={stop}
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-overlay/15 bg-overlay/6 text-[11px] font-medium text-bone transition-colors hover:bg-overlay/10"
                >
                  <Square size={10} fill="currentColor" /> Stop
                </button>
              ) : (
                <motion.button
                  onClick={submit}
                  disabled={!builder.brief.trim()}
                  whileTap={{ scale: 0.985 }}
                  className={cn(
                    "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold transition-colors",
                    builder.brief.trim()
                      ? "bg-bone text-on-bone hover:bg-paper"
                      : "cursor-not-allowed border border-line bg-overlay/[3%] text-mute-2",
                  )}
                >
                  {builder.running ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                  {builder.running ? "Building…" : builder.html ? "Rebuild" : "Build app"}
                </motion.button>
              )}
              <span className="font-mono text-[9px] text-mute-2">⌘↵</span>
            </div>

            {builder.limit ? (
              <div className="mt-3 rounded-xl border border-amber/25 bg-amber/[0.05] p-2.5">
                <div className="text-[10.5px] font-medium text-amber">
                  {builder.limit.modelName} is cooling down
                </div>
                <div className="mt-1 text-[9.5px] leading-relaxed text-amber/70">{builder.limit.message}</div>
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-bone-dim">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber" /> resets in{" "}
                  <Countdown until={builder.limit.resetAt} />
                </div>
              </div>
            ) : null}

            {builder.error ? (
              <div className="mt-3 rounded-xl border border-rose/25 bg-rose/[0.05] p-2.5 text-[10.5px] leading-relaxed text-rose/85">
                {builder.error}
              </div>
            ) : null}

            <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-[9.5px] text-mute-2">
              <span className={cn("h-1.5 w-1.5 rounded-full", conversation ? "bg-mint" : "bg-amber")} />
              {conversation
                ? `Reading “${truncate(conversation.title, 34)}” · ${conversation.messages.length} turns`
                : "No thread yet — a new one starts with the build"}
              {builder.modelName ? ` · ${builder.modelName}` : ""}
            </div>
          </div>

          <div className="border-t border-line">
            <button
              onClick={() => setShowHistory((v) => !v)}
              className="flex w-full items-center gap-2 px-3.5 py-2 text-[10px] text-mute transition-colors hover:text-bone-dim"
            >
              <History size={11} />
              Build history
              <span className="ml-auto rounded border border-line px-1 py-px font-mono text-[9px] text-mute-2">
                {builder.versions.length}
              </span>
            </button>
            <AnimatePresence initial={false}>
              {showHistory ? (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden"
                >
                  <div className="scroll-thin max-h-[190px] overflow-y-auto px-2 pb-2">
                    {builder.versions.length === 0 ? (
                      <div className="px-2 py-3 text-[10px] text-mute-2">Builds you generate are kept here.</div>
                    ) : (
                      builder.versions.map((version) => (
                        <div
                          key={version.id}
                          className={cn(
                            "group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 transition-colors",
                            builder.activeVersionId === version.id ? "bg-overlay/[5.5%]" : "hover:bg-overlay/[3%]",
                          )}
                          onClick={() => loadVersion(version.id)}
                        >
                          <Blocks size={11} className="shrink-0 text-mute-2" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10.5px] text-bone-dim">{truncate(version.brief, 42)}</div>
                            <div className="text-[9px] text-mute-2">
                              {version.modelName} · {relativeTime(version.createdAt)}
                            </div>
                          </div>
                          <button
                            onClick={(event) => {
                              event.stopPropagation();
                              deleteVersion(version.id);
                            }}
                            className="grid h-5 w-5 place-items-center rounded text-mute-2 opacity-0 transition group-hover:opacity-100 hover:bg-overlay/5 hover:text-rose"
                            title="Delete build"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </aside>

        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col bg-surface-0",
            !builder.html && "max-lg:hidden",
          )}
        >
          <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
            <div className="flex gap-1.5">
              <span className="h-2 w-2 rounded-full bg-surface-5" />
              <span className="h-2 w-2 rounded-full bg-surface-5" />
              <span className="h-2 w-2 rounded-full bg-surface-5" />
            </div>
            <div className="mx-auto flex max-w-[320px] flex-1 items-center justify-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-[3px] text-[9px] text-mute-2">
              <span className={cn("h-1 w-1 rounded-full", builder.html ? "bg-mint" : "bg-zinc-600")} />
              {builder.html ? "preview.local/index.html" : "preview.local — waiting for a build"}
            </div>
            <div className="flex items-center gap-2 text-[9px] text-mute-2">
              {builder.html ? (
                <button
                  onClick={() => setShowConsole((value) => !value)}
                  aria-pressed={showConsole}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] transition",
                    showConsole
                      ? "border-overlay/20 bg-overlay/8 text-bone-dim"
                      : "border-line text-mute-2 hover:text-bone",
                  )}
                  title="Toggle preview console"
                >
                  <Terminal size={9} /> Console
                  {logs.length ? (
                    <span className={cn("tabular-nums", errorCount ? "text-rose" : "text-mute-2")}>
                      {logs.length}
                    </span>
                  ) : null}
                </button>
              ) : null}
              {builder.running ? (
                <span className="inline-flex items-center gap-1 text-sky">
                  <Loader2 size={9} className="animate-spin" /> streaming
                </span>
              ) : builder.html ? (
                <span className="inline-flex items-center gap-1 text-mint">
                  <Check size={9} /> ready · {codeLines} lines
                </span>
              ) : (
                <span>empty canvas</span>
              )}
            </div>
          </div>

          <div className="scroll-thin min-h-0 flex-1 overflow-auto p-3 sm:p-4">
            {view === "code" ? (
              <div className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface-0">
                <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-mute-2">
                    index.html
                  </span>
                  <span className="font-mono text-[9px] text-mute-2">
                    {codeLines} lines{builder.modelName ? ` · ${builder.modelName}` : ""}
                  </span>
                  <div className="ml-auto flex items-center gap-1.5">
                    {editing ? (
                      <>
                        <button
                          onClick={() => {
                            setEditing(false);
                            setDraft(builder.code);
                          }}
                          className="rounded-md px-2 py-1 text-[10px] text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => {
                            const next = draft.trim();
                            if (!next) return;
                            applyBuildEdit(next, "manual edit");
                            setEditing(false);
                            toast({
                              title: "Build updated",
                              detail: "Your edit is live in the preview and saved as a new version.",
                              tone: "success",
                            });
                          }}
                          disabled={!draft.trim() || draft === builder.code}
                          className="inline-flex items-center gap-1 rounded-md bg-bone px-2 py-1 text-[10px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-40"
                        >
                          <Save size={9} /> Save edit
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => {
                          setDraft(builder.code);
                          setEditing(true);
                        }}
                        disabled={!builder.code || builder.running}
                        className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[10px] text-mute transition hover:border-overlay/20 hover:text-bone disabled:opacity-40"
                        title="Hand-edit the HTML and render it instantly"
                      >
                        <Pencil size={9} /> Edit source
                      </button>
                    )}
                  </div>
                </div>
                {editing ? (
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    spellCheck={false}
                    aria-label="Edit index.html source"
                    className="scroll-thin min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-[10.5px] leading-relaxed text-bone-dim outline-none"
                  />
                ) : (
                  <pre className="scroll-thin min-h-0 flex-1 overflow-auto p-3 font-mono text-[10.5px] leading-relaxed text-bone-dim">
                    <code>{builder.code || "// Nothing built yet. Write a brief and press Build."}</code>
                  </pre>
                )}
              </div>
            ) : builder.html ? (
              <div className="mx-auto flex h-full flex-col gap-2">
                {builder.incomplete ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber/25 bg-amber/[0.06] px-3 py-2">
                    <TriangleAlert size={12} className="shrink-0 text-amber" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-amber">
                        This build came back incomplete
                      </div>
                      <div className="text-[10px] leading-relaxed text-amber/70">
                        The page has no visible markup, so the preview stays blank. Rebuild, or pick a
                        stronger model in the builder rail.
                      </div>
                    </div>
                    <button
                      onClick={submit}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber/30 px-2 py-1 text-[10px] font-medium text-amber transition-colors hover:bg-amber/10"
                    >
                      <RefreshCw size={10} /> Rebuild
                    </button>
                  </div>
                ) : null}
                <div
                  className={cn(
                    "flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line transition-all duration-300",
                    builder.incomplete
                      ? "bg-surface-0"
                      : "bg-surface-1 shadow-[0_30px_80px_-50px_rgba(0,0,0,0.9)]",
                    device === "mobile" ? "mx-auto w-[390px] max-w-full" : "w-full",
                  )}
                >
                  {builder.incomplete ? (
                    <div className="grid h-full place-items-center p-6">
                      <div className="max-w-sm text-center">
                        <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface-4 text-amber">
                          <FileCode2 size={17} />
                        </div>
                        <div className="mt-3 font-display text-[18px] font-medium tracking-[-0.03em] text-bone">No preview to show</div>
                        <p className="mt-1 text-[11px] leading-relaxed text-mute">
                          The model stopped before writing any page markup. The raw source is still in
                          Code — open it, or rebuild with a stronger model.
                        </p>
                        <div className="mt-3 flex items-center justify-center gap-2">
                          <button
                            onClick={() => setView("code")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-overlay/[4%] px-2.5 py-1.5 text-[10.5px] font-medium text-bone-dim transition-colors hover:bg-overlay/8"
                          >
                            <Code size={10} /> Open code
                          </button>
                          <button
                            onClick={submit}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-bone px-2.5 py-1.5 text-[10.5px] font-semibold text-on-bone transition-colors hover:bg-paper"
                          >
                            <RefreshCw size={10} /> Rebuild
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <iframe
                        ref={iframeRef}
                        title="App preview"
                        srcDoc={previewDoc(builder.html, previewTheme, workspaceMode, { bridge: true })}
                        sandbox="allow-scripts allow-forms allow-modals allow-popups"
                        className="min-h-0 w-full flex-1 bg-transparent"
                      />
                      {showConsole ? (
                        <div className="shrink-0 border-t border-line bg-surface-0">
                          <div className="flex items-center gap-1.5 border-b border-line px-2.5 py-1">
                            <Terminal size={9} className="text-mute-2" />
                            <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-mute-2">
                              Preview console
                            </span>
                            {errorCount ? (
                              <span className="rounded bg-rose/10 px-1 text-[8.5px] text-rose">
                                {errorCount} error{errorCount === 1 ? "" : "s"}
                              </span>
                            ) : null}
                            <button
                              onClick={() => setLogs([])}
                              className="ml-auto rounded px-1.5 py-0.5 text-[9px] text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                            >
                              Clear
                            </button>
                          </div>
                          <div className="scroll-thin max-h-32 min-h-[56px] overflow-auto px-2.5 py-1.5 font-mono text-[9.5px] leading-relaxed">
                            {logs.length ? (
                              logs.map((entry) => (
                                <div key={entry.id} className="flex gap-2 border-b border-line/40 py-0.5 last:border-b-0">
                                  <span className="w-[52px] shrink-0 text-right text-mute-2/70">
                                    {new Date(entry.at).toLocaleTimeString([], {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      second: "2-digit",
                                    })}
                                  </span>
                                  <span
                                    className={cn(
                                      "w-[34px] shrink-0 uppercase",
                                      entry.level === "error"
                                        ? "text-rose"
                                        : entry.level === "warn"
                                          ? "text-amber"
                                          : "text-mute-2",
                                    )}
                                  >
                                    {entry.level}
                                  </span>
                                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-bone-dim/85">
                                    {entry.text || "(empty)"}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <div className="py-1 text-mute-2">
                                Console output and page errors from the preview appear here.
                              </div>
                            )}
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            ) : builder.running || builder.code ? (
              <div className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface-0">
                <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                  {builder.running ? (
                    <Loader2 size={10} className="animate-spin text-sky" />
                  ) : (
                    <FileCode2 size={10} className="text-amber" />
                  )}
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-mute-2">
                    {builder.running ? "writing index.html" : "stopped — no preview"}
                  </span>
                  <span className="ml-auto font-mono text-[9px] tabular-nums text-mute-2">
                    {codeLines} lines · {builder.code.length.toLocaleString()} chars
                  </span>
                </div>
                <pre
                  ref={streamRef}
                  className="scroll-thin min-h-0 flex-1 overflow-auto px-3 py-2.5 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words text-bone-dim/80"
                >
                  <code>{builder.code || "// waiting for the first token…"}</code>
                  {builder.running ? (
                    <span className="ml-0.5 inline-block h-[11px] w-[6px] translate-y-[1px] animate-pulse bg-sky align-middle" />
                  ) : null}
                </pre>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="max-w-md px-4 text-center">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-line bg-surface-3 text-brand-soft">
                    <Blocks size={20} />
                  </div>
                  <div className="mt-4 font-display text-[18px] font-medium tracking-[-0.03em] text-bone">
                    Nothing on the canvas yet
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-mute">
                    Describe an app on the left. The builder reads this thread's context, writes one
                    self-contained HTML file, and renders it right here.
                  </p>
                  <div className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line px-2.5 py-1.5 text-[10px] text-mute-2">
                    <ArrowUp size={10} /> try one of the starter briefs
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Braces,
  Check,
  Clock3,
  Columns3,
  CornerDownLeft,
  Download,
  FlaskConical,
  GitBranch,
  GitCompare,
  Hammer,
  Layers,
  MessageSquare,
  PanelLeft,
  PanelRight,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  Sparkles,
  Sun,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { api } from "@/lib/api";
import type { SearchConversation } from "@/lib/types";
import { cn, familyLabel, formatTokens } from "@/lib/utils";
import { ProviderMark } from "./ProviderMark";

interface Command {
  id: string;
  label: string;
  detail?: string;
  hint?: string;
  group: "actions" | "models" | "threads" | "messages" | "library";
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const open = useApp((s) => s.modal === "palette");
  const setModal = useApp((s) => s.setModal);
  const models = useApp((s) => s.models);
  const providers = useApp((s) => s.providers);
  const conversations = useApp((s) => s.conversations);
  const recommendations = useApp((s) => s.recommendations);
  const settings = useApp((s) => s.settings);
  const newChat = useApp((s) => s.newChat);
  const selectModel = useApp((s) => s.selectModel);
  const loadConversation = useApp((s) => s.loadConversation);
  const compactThread = useApp((s) => s.compactThread);
  const setAutoRoute = useApp((s) => s.setAutoRoute);
  const refreshMeta = useApp((s) => s.refreshMeta);
  const setSurface = useApp((s) => s.setSurface);
  const toast = useApp((s) => s.toast);
  const snippets = useApp((s) => s.snippets);
  const builds = useApp((s) => s.builder.versions);
  const forgeVersions = useApp((s) => s.forge.versions);
  const focusMessage = useApp((s) => s.focusMessage);
  const paletteSeed = useApp((s) => s.paletteSeed);
  const setPaletteSeed = useApp((s) => s.setPaletteSeed);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchConversation[]>([]);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery(paletteSeed);
      setIndex(0);
      setPaletteSeed("");
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open, paletteSeed, setPaletteSeed]);

  // Message search is debounced and only runs for real queries.
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .searchThreads(q)
        .then((result) => {
          if (!cancelled) setHits(result.conversations);
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const usable = useMemo(() => new Set(providers.filter((p) => p.usable).map((p) => p.id as string)), [providers]);

  const commands = useMemo<Command[]>(() => {
    const q = query.trim().toLowerCase();
    const recs = recommendations[0];
    const actions: Command[] = [
      {
        id: "surface-playground",
        label: "Go to Playground",
        detail: "Compare three models on one prompt",
        hint: "⌘2",
        group: "actions",
        icon: <Columns3 size={13} />,
        run: () => setSurface("playground"),
      },
      {
        id: "surface-builder",
        label: "Go to App Builder",
        detail: "Turn a brief into a working app",
        hint: "⌘3",
        group: "actions",
        icon: <Hammer size={13} />,
        run: () => setSurface("builder"),
      },
      {
        id: "surface-forge",
        label: "Go to Forge",
        detail: "Read a product and build an original app from it",
        hint: "⌘4",
        group: "actions",
        icon: <FlaskConical size={13} />,
        run: () => setSurface("forge"),
      },
      {
        id: "surface-team",
        label: "Go to Agent team",
        detail: "Role-based agents with local file and shell tools",
        hint: "⌘5",
        group: "actions",
        icon: <Users size={13} />,
        run: () => setSurface("team"),
      },
      {
        id: "new",
        label: "New thread",
        detail: "Start a clean conversation",
        hint: "⌘⇧O",
        group: "actions",
        icon: <Plus size={13} />,
        run: () => {
          newChat();
          setSurface("chat");
        },
      },
      {
        id: "settings",
        label: "Open settings",
        detail: "Providers, keys, routing",
        group: "actions",
        icon: <Settings2 size={13} />,
        run: () => setModal("settings"),
      },
      {
        id: "models",
        label: "Browse all models",
        detail: `${models.length} models · ${models.filter((m) => m.free).length} free`,
        group: "actions",
        icon: <Layers size={13} />,
        run: () => setModal("models"),
      },
      {
        id: "sidebar",
        label: "Toggle sidebar",
        detail: "Collapse to an icon rail or expand to full width",
        hint: "⌘B",
        group: "actions",
        icon: <PanelLeft size={13} />,
        run: () => {
          useApp.getState().toggleSidebarCollapsed();
        },
      },
      {
        id: "autoroute",
        label: `${settings.autoRoute ? "Disable" : "Enable"} auto-failover`,
        detail: "Hand off on rate limits automatically",
        group: "actions",
        icon: <Zap size={13} />,
        run: () => void setAutoRoute(!settings.autoRoute),
      },
      {
        id: "compact",
        label: "Compact thread memory",
        detail: "Summarise older turns into a continuity brief",
        group: "actions",
        icon: <Sparkles size={13} />,
        run: () => void compactThread(),
      },
      {
        id: "refresh",
        label: "Refresh model catalogues",
        detail: "Pull live lists from connected providers",
        group: "actions",
        icon: <RefreshCw size={13} />,
        run: () => {
          void api.refreshModels().then(() => refreshMeta()).then(() => toast({ title: "Catalogues refreshed", tone: "success" }));
        },
      },
      {
        id: "canvas",
        label: "Toggle canvas",
        detail: "Read the latest answer beside the thread",
        hint: "⌘⇧C",
        group: "actions",
        icon: <PanelRight size={13} />,
        run: () => useApp.getState().toggleCanvas(),
      },
      {
        id: "context",
        label: "Inspect context",
        detail: "Per-turn token cost, pins, compaction",
        hint: "⌘⇧K",
        group: "actions",
        icon: <Pin size={13} />,
        run: () => setModal("context"),
      },
      {
        id: "limits",
        label: "Quota timeline",
        detail: "Every cooldown and exact reset time",
        hint: "⌘⇧L",
        group: "actions",
        icon: <Clock3 size={13} />,
        run: () => setModal("limits"),
      },
      {
        id: "snippets",
        label: "Snippet library",
        detail: "Reusable prompts with {{variables}}",
        hint: "⌘⇧S",
        group: "actions",
        icon: <Braces size={13} />,
        run: () => setModal("snippets"),
      },
      {
        id: "branches",
        label: "Compare branches",
        detail: "Two futures from the same thread",
        hint: "⌘⇧B",
        group: "actions",
        icon: <GitCompare size={13} />,
        run: () => setModal("branch"),
      },
      {
        id: "diff",
        label: "Diff build versions",
        detail: "What changed between the last two builds",
        hint: "⌘⇧D",
        group: "actions",
        icon: <GitBranch size={13} />,
        run: () => setModal("diff"),
      },
      {
        id: "theme",
        label: "Toggle light theme",
        detail: "Ink and bone are the same design",
        group: "actions",
        icon: <Sun size={13} />,
        run: () => useApp.getState().toggleTheme(),
      },
      {
        id: "share",
        label: "Copy share link",
        detail: "Tokenised read-only snapshot of this thread",
        group: "actions",
        icon: <Share2 size={13} />,
        run: () => void useApp.getState().shareThread(),
      },
      {
        id: "save-folder",
        label: "Save build to disk",
        detail: "Write exports/<name>/index.html",
        group: "actions",
        icon: <Download size={13} />,
        run: () => void useApp.getState().saveBuildFolder(),
      },
    ];

    if (recs) {
      actions.splice(1, 0, {
        id: "best",
        label: `Switch to ${recs.model.name}`,
        detail: recs.reasons.join(" · "),
        group: "actions",
        icon: <ProviderMark provider={recs.model.provider} size="xs" />,
        run: () => void selectModel(recs.model.key),
      });
    }

    const convoNow = useApp.getState().conversation;
    const lastUser = convoNow ? [...convoNow.messages].reverse().find((m) => m.role === "user") : undefined;
    const lastAnswer = convoNow ? [...convoNow.messages].reverse().find((m) => m.role === "assistant" && m.content.trim()) : undefined;
    if (lastUser) {
      actions.push({
        id: "compare-last",
        label: "Compare the last prompt",
        detail: "Run the same prompt in Playground",
        group: "actions",
        icon: <Columns3 size={13} />,
        run: () => {
          useApp.getState().setPlaygroundPrompt(lastUser.content);
          setSurface("playground");
        },
      });
    }
    if (lastAnswer) {
      actions.push({
        id: "build-last",
        label: "Build from the last answer",
        detail: "Seed App Builder with this turn",
        group: "actions",
        icon: <Hammer size={13} />,
        run: () => {
          useApp.getState().sendToBuilder(
            lastUser ? `Build an app that answers this need:\n\n${lastUser.content}` : lastAnswer.content.slice(0, 600),
          );
        },
      });
    }

    const modelCommands: Command[] = models
      .filter((model) => {
        if (!q) return true;
        return `${model.name} ${model.id} ${model.provider} ${model.family}`.toLowerCase().includes(q);
      })
      .slice(0, q ? 8 : 4)
      .map((model) => ({
        id: `model:${model.key}`,
        label: model.name,
        detail: `${model.provider} · ${familyLabel(model.family)} · ${formatTokens(model.contextWindow)} ctx${model.limit ? " · cooling down" : usable.has(model.provider) ? "" : " · needs key"}`,
        group: "models" as const,
        icon: <ProviderMark provider={model.provider} size="xs" muted={!usable.has(model.provider)} />,
        run: () => {
          if (!usable.has(model.provider)) {
            setModal("settings");
            return;
          }
          void selectModel(model.key);
        },
      }));

    const threadCommands: Command[] = conversations
      .filter((c) => !q || c.title.toLowerCase().includes(q) || c.preview.toLowerCase().includes(q))
      .slice(0, q ? 5 : 3)
      .map((convo) => ({
        id: `thread:${convo.id}`,
        label: convo.title,
        detail: `${convo.messageCount} messages · ${convo.modelKey.split(":")[0]}`,
        group: "threads" as const,
        icon: <CornerDownLeft size={12} />,
        run: () => {
          void loadConversation(convo.id);
          setSurface("chat");
        },
      }));

    const hitCommands: Command[] =
      q.length < 2
        ? []
        : hits.flatMap((convo) =>
            convo.hits.slice(0, 3).map((hit) => ({
              id: `hit:${convo.id}:${hit.messageId}`,
              label: convo.title,
              detail: `${hit.role === "user" ? "You" : "Answer"} · ${hit.excerpt}`,
              group: "messages" as const,
              icon: <MessageSquare size={12} />,
              run: () => {
                void loadConversation(convo.id).then(() => focusMessage(hit.messageId));
              },
            })),
          );

    const libraryCommands: Command[] = [];
    if (q) {
      snippets
        .filter((snippet) => `${snippet.title} ${snippet.body}`.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((snippet) =>
          libraryCommands.push({
            id: `snippet:${snippet.id}`,
            label: snippet.title,
            detail: `Snippet · ${snippet.body.replace(/\s+/g, " ").slice(0, 84)}`,
            group: "library",
            icon: <Braces size={12} />,
            run: () => {
              useApp.getState().insertSnippet(snippet.id);
              setSurface("chat");
            },
          }),
        );
      builds
        .filter((build) => `${build.brief} ${build.code}`.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((build) =>
          libraryCommands.push({
            id: `build:${build.id}`,
            label: build.brief.split("\n")[0] || "Untitled build",
            detail: `Build · ${build.modelName} · ${new Date(build.createdAt).toLocaleDateString()}`,
            group: "library",
            icon: <Hammer size={12} />,
            run: () => {
              useApp.getState().loadBuildVersion(build.id);
              setSurface("builder");
            },
          }),
        );
      forgeVersions
        .filter((version) => version.reference.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((version) =>
          libraryCommands.push({
            id: `forge:${version.id}`,
            label: version.reference.split("\n")[0] || "Forged app",
            detail: `Forge · ${version.modelName} · ${new Date(version.createdAt).toLocaleDateString()}`,
            group: "library",
            icon: <FlaskConical size={12} />,
            run: () => {
              useApp.getState().loadForgeVersion(version.id);
              setSurface("forge");
            },
          }),
        );
    }

    const matchedActions = actions.filter((action) => !q || `${action.label} ${action.detail ?? ""}`.toLowerCase().includes(q));
    return [...matchedActions, ...hitCommands, ...threadCommands, ...libraryCommands, ...modelCommands];
  }, [
    query, hits, models, conversations, recommendations, settings.autoRoute, usable, snippets, builds, forgeVersions,
    newChat, setModal, selectModel, loadConversation, compactThread, setAutoRoute, refreshMeta, toast, setSurface,
    focusMessage,
  ]);

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, commands.length - 1)));
  }, [commands.length]);

  useEffect(() => {
    const element = listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    element?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const run = (command: Command) => {
    setModal(null);
    command.run();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      setModal(null);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((i) => Math.min(commands.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const command = commands[index];
      if (command) run(command);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[85] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-md"
          onClick={() => setModal(null)}
        >
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={onKeyDown}
            className="glass-deep w-full max-w-[600px] overflow-hidden rounded-2xl"
          >
            <div className="flex items-center gap-2 border-b border-line-2 px-3.5 py-3">
              <Search size={14} className="shrink-0 text-violet-300" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search messages, threads, snippets…"
                className="w-full bg-transparent text-[13px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
              />
              <button onClick={() => setModal(null)} className="text-zinc-600 hover:text-zinc-300">
                <X size={14} />
              </button>
            </div>

            <div ref={listRef} className="scroll-thin max-h-[52vh] overflow-y-auto p-1.5">
              {commands.length === 0 ? (
                <div className="px-3 py-10 text-center text-[11.5px] text-zinc-600">Nothing matches.</div>
              ) : (
                commands.map((command, i) => {
                  const showHeader =
                    i === 0 || commands[i - 1]?.group !== command.group;
                  return (
                    <div key={command.id}>
                      {showHeader ? (
                        <div className="px-2.5 pb-1 pt-2 text-[8.5px] uppercase tracking-[0.18em] text-zinc-600">
                          {command.group === "actions"
                            ? "Actions"
                            : command.group === "models"
                              ? "Models"
                              : command.group === "threads"
                                ? "Threads"
                                : command.group === "messages"
                                  ? "Messages"
                                  : "Library"}
                        </div>
                      ) : null}
                      <button
                        data-index={i}
                        onMouseEnter={() => setIndex(i)}
                        onClick={() => run(command)}
                        className={cn(
                          "relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                          i === index ? "bg-surface-5" : "hover:bg-overlay/[3%]",
                        )}
                      >
                        {i === index ? (
                          <motion.span
                            layoutId="palette-active"
                            className="absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 rounded-full bg-brand"
                            transition={{ type: "spring", stiffness: 500, damping: 40 }}
                          />
                        ) : null}
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-line bg-surface-4 text-zinc-400">
                          {command.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11.5px] text-zinc-200">{command.label}</span>
                          {command.detail ? (
                            <span className="block truncate text-[9.5px] text-zinc-600">{command.detail}</span>
                          ) : null}
                        </span>
                        {command.hint ? (
                          <span className="shrink-0 rounded border border-line px-1 py-px text-[8.5px] text-zinc-600">
                            {command.hint}
                          </span>
                        ) : (
                          <ArrowRight size={11} className={cn("shrink-0", i === index ? "text-violet-300" : "text-transparent")} />
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-line-2 px-3.5 py-2 text-[9px] text-zinc-600">
              <span className="inline-flex items-center gap-1"><Check size={9} /> enter</span>
              <span className="inline-flex items-center gap-1"><Trash2 size={9} /> esc</span>
              <span className="ml-auto">{commands.length} results</span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  ChevronRight,
  CircleDot,
  Clock,
  FolderTree,
  GitBranch,
  Github,
  History,
  Link2,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";
import type { AgentRole, GithubStatus, TeamAgent, TeamAuditEntry, TeamRun, TeamSnapshot } from "@/lib/types";
import { cn, relativeTime } from "@/lib/utils";

const ROLE_LABEL: Record<AgentRole, string> = {
  researcher: "Researcher",
  builder: "Builder",
  reviewer: "Reviewer",
  ops: "Ops",
  custom: "Custom",
};

const COLOR: Record<TeamAgent["color"], string> = {
  cobalt: "bg-brand",
  mint: "bg-mint",
  amber: "bg-amber",
  rose: "bg-rose",
  sky: "bg-sky",
};

const COLOR_TEXT: Record<TeamAgent["color"], string> = {
  cobalt: "text-brand-soft",
  mint: "text-mint",
  amber: "text-amber",
  rose: "text-rose",
  sky: "text-sky",
};

function Permission({
  on,
  disabled,
  label,
  detail,
  warn,
  onToggle,
}: {
  on: boolean;
  disabled?: boolean;
  label: string;
  detail: string;
  warn?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={on}
      className={cn(
        "flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition disabled:opacity-50",
        on
          ? warn
            ? "border-amber/35 bg-amber/[0.06]"
            : "border-mint/30 bg-mint/[0.05]"
          : "border-line bg-surface-2 hover:border-overlay/15",
      )}
    >
      <span
        className={cn(
          "mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded border",
          on ? (warn ? "border-amber bg-amber text-on-bone" : "border-mint bg-mint text-on-bone") : "border-line-2",
        )}
      >
        {on ? <Check size={9} strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-medium text-bone-dim">{label}</span>
        <span className="mt-0.5 block text-[9px] leading-relaxed text-mute-2">{detail}</span>
      </span>
    </button>
  );
}

function StepRow({ run, step }: { run: TeamRun; step: TeamRun["steps"][number] }) {
  if (step.kind === "thought") {
    return (
      <div className="flex gap-2 px-1 py-1.5">
        <Bot size={11} className="mt-0.5 shrink-0 text-mute-2" />
        <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-bone-dim/85">{step.text}</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-line bg-surface-2">
      <div className="flex items-center gap-1.5 border-b border-line px-2 py-1.5">
        <Terminal size={10} className="shrink-0 text-brand-soft" />
        <span className="font-mono text-[11.5px] font-medium text-bone-dim">{step.name}</span>
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1 rounded px-1 py-px text-[10px] uppercase tracking-wider",
            step.ok === true
              ? "bg-mint/10 text-mint"
              : step.ok === false
                ? "bg-rose/10 text-rose"
                : "bg-overlay/6 text-mute-2",
          )}
        >
          {step.ok === true ? "ok" : step.ok === false ? "refused" : "running"}
        </span>
      </div>
      {step.args && step.args !== "{}" ? (
        <pre className="scroll-thin max-h-24 overflow-auto border-b border-line px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-mute-2">
          {step.args}
        </pre>
      ) : null}
      {step.output ? (
        <pre className="scroll-thin max-h-48 overflow-auto px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-bone-dim/80">
          {step.output}
        </pre>
      ) : null}
    </div>
  );
}

export function TeamView() {
  const team = useApp((s) => s.team);
  const models = useApp((s) => s.models);
  const setTask = useApp((s) => s.setTeamTask);
  const setActive = useApp((s) => s.setActiveAgent);
  const addAgent = useApp((s) => s.addAgent);
  const updateAgent = useApp((s) => s.updateAgent);
  const removeAgent = useApp((s) => s.removeAgent);
  const setAllowWrites = useApp((s) => s.setTeamAllowWrites);
  const setAllowCommands = useApp((s) => s.setTeamAllowCommands);
  const runTeam = useApp((s) => s.runTeam);
  const stopTeam = useApp((s) => s.stopTeam);
  const loadWorkspace = useApp((s) => s.loadWorkspace);
  const clearRuns = useApp((s) => s.clearTeamRuns);

  const [editing, setEditing] = useState<string | null>(null);
  const [showWorkspace, setShowWorkspace] = useState(true);
  const [opsTab, setOpsTab] = useState<"snapshots" | "audit" | "schedules" | "github">("snapshots");
  const schedules = useApp((s) => s.schedules);
  const addSchedule = useApp((s) => s.addSchedule);
  const toggleSchedule = useApp((s) => s.toggleSchedule);
  const removeSchedule = useApp((s) => s.removeSchedule);
  const [scheduleTask, setScheduleTask] = useState("");
  const [scheduleAgent, setScheduleAgent] = useState("");
  const [scheduleEvery, setScheduleEvery] = useState(60);
  const [scheduleWrites, setScheduleWrites] = useState(false);
  const [scheduleCommands, setScheduleCommands] = useState(false);
  const [snapshots, setSnapshots] = useState<TeamSnapshot[]>([]);
  const [audit, setAudit] = useState<{ total: number; entries: TeamAuditEntry[] } | null>(null);
  const [opsLoading, setOpsLoading] = useState(false);
  const [opsBusy, setOpsBusy] = useState<string | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [opsError, setOpsError] = useState<string | null>(null);
  const toast = useApp((s) => s.toast);

  const loadSnapshots = useCallback(async () => {
    try {
      const data = await api.teamSnapshots();
      setSnapshots(data.snapshots);
      setOpsError(null);
    } catch (error) {
      setOpsError((error as Error).message);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    try {
      const data = await api.teamAudit(60);
      setAudit(data);
      setOpsError(null);
    } catch (error) {
      setOpsError((error as Error).message);
    }
  }, []);

  useEffect(() => {
    setOpsLoading(true);
    void Promise.all([loadSnapshots(), loadAudit()]).finally(() => setOpsLoading(false));
  }, [loadSnapshots, loadAudit]);

  useEffect(() => {
    if (team.runs.length) void loadAudit();
  }, [team.runs.length, loadAudit]);

  const createSnapshot = async () => {
    setOpsBusy("create");
    try {
      const data = await api.createTeamSnapshot(snapshotLabel.trim() || "Manual snapshot");
      setSnapshotLabel("");
      await loadSnapshots();
      toast({
        title: "Workspace snapshot saved",
        detail: `${data.snapshot.files} files captured for rollback.`,
        tone: "success",
      });
    } catch (error) {
      setOpsError((error as Error).message);
    } finally {
      setOpsBusy(null);
    }
  };

  const restoreSnapshot = async (snapshot: TeamSnapshot) => {
    if (
      !window.confirm(
        `Restore the workspace to “${snapshot.label}”? Files added since then will be removed and matching files overwritten.`,
      )
    )
      return;
    setOpsBusy(snapshot.id);
    try {
      const data = await api.restoreTeamSnapshot(snapshot.id);
      await Promise.all([loadSnapshots(), loadWorkspace()]);
      toast({
        title: "Workspace restored",
        detail: `${data.written} written · ${data.removed} removed`,
        tone: "success",
      });
    } catch (error) {
      setOpsError((error as Error).message);
    } finally {
      setOpsBusy(null);
    }
  };

  const removeSnapshot = async (snapshot: TeamSnapshot) => {
    setOpsBusy(snapshot.id);
    try {
      await api.deleteTeamSnapshot(snapshot.id);
      await loadSnapshots();
    } catch (error) {
      setOpsError((error as Error).message);
    } finally {
      setOpsBusy(null);
    }
  };

  const agent = team.agents.find((item) => item.id === team.activeAgentId) ?? team.agents[0];
  const activeRun = team.runs.find((item) => item.id === team.activeRunId) ?? team.runs[0];
  const selectedModel = models.find((m) => m.key === agent?.modelKey);
  const freeModels = useMemo(
    () => models.filter((m) => m.free && m.status !== "limited").slice(0, 24),
    [models],
  );
  const canRun = Boolean(agent) && Boolean(team.task.trim()) && !team.running;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* Roster */}
      <aside className="scroll-thin flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-line p-4 lg:w-[302px] lg:border-b-0 lg:border-r">
        <div>
          <div className="flex items-center gap-1.5">
            <Users size={13} className="text-brand-soft" />
            <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-bone">Agent team</h1>
            <span className="rounded border border-line bg-surface-3 px-1 py-px text-[10px] uppercase tracking-[0.14em] text-mute-2">
              local
            </span>
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-mute-2">
            Give each agent a role. They work inside one folder on this machine, with tools you switch on per task.
          </p>
        </div>

        <div className="space-y-1.5">
          {team.agents.map((item) => {
            const active = item.id === agent?.id;
            return (
              <div
                key={item.id}
                className={cn(
                  "rounded-xl border transition",
                  active ? "border-brand/35 bg-brand/[0.04]" : "border-line bg-surface-2 hover:border-overlay/15",
                )}
              >
                <button
                  onClick={() => setActive(item.id)}
                  className="flex w-full items-center gap-2 px-2.5 py-2 text-left"
                >
                  <span
                    className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-overlay/10 bg-overlay/[0.04]", COLOR_TEXT[item.color])}
                  >
                    <span className={cn("h-2 w-2 rounded-full", COLOR[item.color])} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-bone">{item.name}</span>
                      <span className="rounded border border-line bg-surface-3 px-1 py-px text-[8px] uppercase tracking-wider text-mute-2">
                        {ROLE_LABEL[item.role]}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[9px] text-mute-2">
                      {models.find((m) => m.key === item.modelKey)?.name ?? "auto-routed model"}
                    </span>
                  </span>
                  <ChevronRight
                    size={11}
                    className={cn("shrink-0 text-mute-2 transition", editing === item.id && "rotate-90")}
                  />
                </button>

                <div className="flex items-center gap-1 border-t border-line px-2 py-1">
                  <button
                    onClick={() => setEditing(editing === item.id ? null : item.id)}
                    className="rounded px-1.5 py-0.5 text-[9px] text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                  >
                    {editing === item.id ? "Close" : "Configure"}
                  </button>
                  {team.agents.length > 1 ? (
                    <button
                      onClick={() => removeAgent(item.id)}
                      className="ml-auto rounded p-1 text-mute-2/50 transition hover:bg-overlay/5 hover:text-rose"
                      title="Remove agent"
                    >
                      <Trash2 size={9.5} />
                    </button>
                  ) : null}
                </div>

                {editing === item.id ? (
                  <div className="space-y-1.5 border-t border-line px-2 py-2">
                    <input
                      value={item.name}
                      onChange={(event) => updateAgent(item.id, { name: event.target.value })}
                      placeholder="Name"
                      className="h-7 w-full rounded-md border border-line bg-surface-1 px-2 text-[12px] text-bone outline-none focus:border-brand/40"
                    />
                    <select
                      value={item.role}
                      onChange={(event) => updateAgent(item.id, { role: event.target.value as AgentRole })}
                      className="h-7 w-full rounded-md border border-line bg-surface-1 px-1.5 text-[12px] text-bone-dim outline-none focus:border-brand/40"
                    >
                      {(Object.keys(ROLE_LABEL) as AgentRole[]).map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABEL[role]}
                        </option>
                      ))}
                    </select>
                    <select
                      value={item.modelKey ?? ""}
                      onChange={(event) => updateAgent(item.id, { modelKey: event.target.value || null })}
                      className="h-7 w-full rounded-md border border-line bg-surface-1 px-1.5 text-[12px] text-bone-dim outline-none focus:border-brand/40"
                    >
                      <option value="">Auto · best free model</option>
                      {freeModels.map((model) => (
                        <option key={model.key} value={model.key}>
                          {model.name}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={item.instructions}
                      onChange={(event) => updateAgent(item.id, { instructions: event.target.value })}
                      rows={3}
                      placeholder="How this agent should work"
                      className="w-full resize-y rounded-md border border-line bg-surface-1 px-2 py-1.5 text-[11.5px] leading-relaxed text-bone-dim outline-none focus:border-brand/40"
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <button
          onClick={() => addAgent()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-2 px-2 py-1.5 text-[11.5px] text-mute-2 transition hover:border-overlay/25 hover:text-bone"
        >
          <UserPlus size={11} /> Add agent
        </button>

        {team.runs.length ? (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mute-2">Recent runs</span>
              <button onClick={clearRuns} className="text-[9px] text-mute-2/60 transition hover:text-rose">
                clear
              </button>
            </div>
            <div className="space-y-1">
              {team.runs.slice(0, 8).map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setActive(item.agentId);
                    useApp.setState({ team: { ...useApp.getState().team, activeRunId: item.id } });
                  }}
                  className={cn(
                    "block w-full rounded-lg border px-2 py-1.5 text-left transition",
                    team.activeRunId === item.id
                      ? "border-brand/30 bg-brand/[0.04]"
                      : "border-line bg-surface-2 hover:border-overlay/15",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        item.status === "done"
                          ? "bg-mint"
                          : item.status === "running"
                            ? "bg-amber"
                            : item.status === "error"
                              ? "bg-rose"
                              : "bg-mute-2",
                      )}
                    />
                    <span className="truncate text-[11.5px] text-bone-dim">{item.task}</span>
                  </div>
                  <div className="mt-0.5 text-[9px] text-mute-2/60">
                    {item.agentName} · {relativeTime(item.at)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </aside>

      {/* Run surface */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-3 py-3">
            <div className="rounded-xl border border-line bg-surface-1 p-2.5">
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 rounded-full", agent ? COLOR[agent.color] : "bg-mute-2")} />
                <span className="text-[13px] font-medium text-bone">{agent?.name ?? "No agent"}</span>
                <span className="rounded border border-line bg-surface-3 px-1 py-px text-[10px] uppercase tracking-wider text-mute-2">
                  {agent ? ROLE_LABEL[agent.role] : "—"}
                </span>
                <span className="ml-auto text-[10.5px] text-mute-2">
                  {selectedModel?.name ?? "auto-routed"} · workspace-scoped
                </span>
              </div>

              <textarea
                id="team-task"
                value={team.task}
                onChange={(event) => setTask(event.target.value)}
                onKeyDown={(event) => {
                  if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && canRun) {
                    event.preventDefault();
                    void runTeam();
                  }
                }}
                rows={3}
                placeholder="One concrete outcome. e.g. “Create a landing page for the launch, then run a quick check that the HTML is valid.”"
                className="mt-2 w-full resize-y rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-[13px] leading-relaxed text-bone outline-none transition placeholder:text-mute-2/60 focus:border-brand/45"
              />

              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                <Permission
                  on={team.allowWrites}
                  disabled={team.running}
                  label="Allow file writes"
                  detail="Create and edit text files inside the workspace."
                  onToggle={() => setAllowWrites(!team.allowWrites)}
                />
                <Permission
                  on={team.allowCommands}
                  disabled={team.running}
                  label="Allow shell commands"
                  detail="Run commands in the workspace. Destructive patterns are blocked, but this is not a sandbox."
                  warn
                  onToggle={() => setAllowCommands(!team.allowCommands)}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void runTeam()}
                  disabled={!canRun}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-bone px-3 py-1.5 text-[12.5px] font-semibold text-on-bone transition hover:bg-paper disabled:opacity-40"
                >
                  {team.running ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />}
                  {team.running ? "Working…" : `Assign to ${agent?.name ?? "agent"}`}
                </button>
                {team.running ? (
                  <button
                    onClick={stopTeam}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-[12px] text-mute transition hover:text-bone"
                  >
                    <Square size={10} fill="currentColor" /> Stop
                  </button>
                ) : null}
                <span className="text-[9px] text-mute-2/70">
                  <kbd className="rounded border border-line-2 bg-surface-3 px-1 py-px">⌘↵</kbd> assign · actions are logged
                </span>
                <button
                  onClick={() => {
                    setShowWorkspace((value) => !value);
                    if (!showWorkspace) void loadWorkspace();
                  }}
                  className="ml-auto inline-flex items-center gap-1 text-[10.5px] text-mute-2 transition hover:text-bone"
                >
                  <FolderTree size={10} /> {showWorkspace ? "Hide" : "Show"} workspace
                </button>
              </div>
            </div>

            <div aria-live="polite" className="sr-only">
              {team.running
                ? `${agent?.name ?? "Agent"} is working on the task.`
                : activeRun
                  ? `Run ${activeRun.status}${activeRun.summary ? `: ${activeRun.summary}` : ""}`
                  : "No run yet."}
            </div>

            {showWorkspace ? (
              <div className="mt-2 rounded-xl border border-line bg-surface-2">
                <div className="flex items-center gap-1.5 border-b border-line px-2.5 py-1.5">
                  <FolderTree size={10} className="text-mute-2" />
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mute-2">Workspace</span>
                  <span className="truncate font-mono text-[9px] text-mute-2/60">{team.workspace?.root ?? "~/Documents/Constellation Workspace"}</span>
                  <button
                    onClick={() => void loadWorkspace()}
                    className="ml-auto grid h-5 w-5 place-items-center rounded text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                    title="Refresh workspace"
                  >
                    <RefreshCw size={9.5} />
                  </button>
                </div>
                <div className="scroll-thin max-h-36 overflow-auto px-2.5 py-1.5">
                  {team.workspace?.files.length ? (
                    <pre className="font-mono text-[10.5px] leading-relaxed text-mute">
                      {team.workspace.files.join("\n")}
                    </pre>
                  ) : (
                    <button
                      onClick={() => void loadWorkspace()}
                      className="py-3 text-[11.5px] text-mute-2 transition hover:text-bone"
                    >
                      Load the workspace listing
                    </button>
                  )}
                </div>
              </div>
            ) : null}

            <div className="mt-3">
              {activeRun ? (
                <>
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-mute-2">
                      {activeRun.agentName} · run
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded border px-1.5 py-px text-[9px] capitalize",
                        activeRun.status === "done"
                          ? "border-mint/25 bg-mint/[0.06] text-mint"
                          : activeRun.status === "error"
                            ? "border-rose/25 bg-rose/[0.06] text-rose"
                            : activeRun.status === "running"
                              ? "border-amber/25 bg-amber/[0.06] text-amber"
                              : "border-line bg-surface-3 text-mute-2",
                      )}
                    >
                      <CircleDot size={8} /> {activeRun.status}
                    </span>
                    <span className="text-[9px] text-mute-2/60">
                      {activeRun.modelName ?? "auto"} · {relativeTime(activeRun.at)}
                    </span>
                  </div>

                  <div className="rounded-xl border border-line bg-surface-1 p-2.5">
                    <p className="mb-2 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-[12.5px] text-bone-dim">
                      {activeRun.task}
                    </p>
                    <div className="space-y-1.5">
                      {activeRun.steps.length ? (
                        activeRun.steps.map((step) => <StepRow key={step.id} run={activeRun} step={step} />)
                      ) : (
                        <div className="flex items-center gap-2 px-1 py-2 text-[12px] text-mute-2">
                          <Loader2 size={11} className="animate-spin" /> Waiting for the first move…
                        </div>
                      )}
                    </div>

                    {activeRun.summary ? (
                      <div className="mt-2 rounded-lg border border-mint/20 bg-mint/[0.04] px-2.5 py-2">
                        <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-mint">
                          <Check size={9} /> Result
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-bone-dim">
                          {activeRun.summary}
                        </p>
                      </div>
                    ) : null}
                    {activeRun.error ? (
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose/25 bg-rose/[0.05] px-2.5 py-2 text-[12px] text-rose">
                        <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                        {activeRun.error}
                      </div>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-line-2 px-4 py-10 text-center">
                  <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface-2 text-mute-2">
                    <Users size={16} />
                  </div>
                  <p className="mt-3 text-[13px] font-medium text-bone-dim">No run yet</p>
                  <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-mute-2">
                    Pick an agent, describe one outcome, and switch on only the permissions the task needs. Every tool
                    call appears here as it happens.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-3 rounded-xl border border-line bg-surface-1">
              <div className="flex flex-wrap items-center gap-1 border-b border-line px-2.5 py-1.5">
                <button
                  onClick={() => setOpsTab("snapshots")}
                  aria-pressed={opsTab === "snapshots"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] transition",
                    opsTab === "snapshots" ? "bg-surface-3 text-bone" : "text-mute-2 hover:text-bone",
                  )}
                >
                  <Camera size={10} /> Snapshots
                  <span className="rounded bg-overlay/6 px-1 text-[10px] tabular-nums">{snapshots.length}</span>
                </button>
                <button
                  onClick={() => setOpsTab("audit")}
                  aria-pressed={opsTab === "audit"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] transition",
                    opsTab === "audit" ? "bg-surface-3 text-bone" : "text-mute-2 hover:text-bone",
                  )}
                >
                  <History size={10} /> Audit log
                  <span className="rounded bg-overlay/6 px-1 text-[10px] tabular-nums">
                    {audit?.total ?? 0}
                  </span>
                </button>
                <button
                  onClick={() => setOpsTab("schedules")}
                  aria-pressed={opsTab === "schedules"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] transition",
                    opsTab === "schedules" ? "bg-surface-3 text-bone" : "text-mute-2 hover:text-bone",
                  )}
                >
                  <Clock size={10} /> Schedules
                  <span className="rounded bg-overlay/6 px-1 text-[10px] tabular-nums">{schedules.length}</span>
                </button>
                <button
                  onClick={() => setOpsTab("github")}
                  aria-pressed={opsTab === "github"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] transition",
                    opsTab === "github" ? "bg-surface-3 text-bone" : "text-mute-2 hover:text-bone",
                  )}
                >
                  <Github size={10} /> GitHub
                </button>
                <button
                  onClick={() => {
                    setOpsLoading(true);
                    void Promise.all([loadSnapshots(), loadAudit()]).finally(() => setOpsLoading(false));
                  }}
                  className="ml-auto grid h-5 w-5 place-items-center rounded text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
                  title="Refresh history"
                >
                  {opsLoading ? <Loader2 size={9.5} className="animate-spin" /> : <RefreshCw size={9.5} />}
                </button>
              </div>

              {opsError ? (
                <div className="border-b border-line px-2.5 py-1.5 text-[11.5px] text-rose">{opsError}</div>
              ) : null}

              {opsTab === "snapshots" ? (
                <div className="p-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      value={snapshotLabel}
                      onChange={(event) => setSnapshotLabel(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && opsBusy !== "create") void createSnapshot();
                      }}
                      maxLength={80}
                      placeholder="Label, e.g. before refactor"
                      className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 text-[12px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
                    />
                    <button
                      onClick={() => void createSnapshot()}
                      disabled={opsBusy === "create"}
                      className="inline-flex h-7 items-center gap-1.5 rounded-md bg-bone px-2.5 text-[12px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-50"
                    >
                      {opsBusy === "create" ? <Loader2 size={10} className="animate-spin" /> : <Camera size={10} />}
                      Snapshot now
                    </button>
                  </div>
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-mute-2">
                    Captures every text file in the workspace (skipping node_modules, .git and binaries) so you can
                    roll back a run. Stored locally under data/team-snapshots.
                  </p>
                  <div className="mt-2 space-y-1">
                    {snapshots.length ? (
                      snapshots.map((snapshot) => (
                        <div
                          key={snapshot.id}
                          className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2 py-1.5"
                        >
                          <Camera size={10} className="shrink-0 text-mute-2" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12px] font-medium text-bone-dim">{snapshot.label}</div>
                            <div className="text-[9px] text-mute-2">
                              {snapshot.files} files · {Math.max(1, Math.round(snapshot.bytes / 1024))} KB ·{" "}
                              {relativeTime(snapshot.createdAt)}
                            </div>
                          </div>
                          <button
                            onClick={() => void restoreSnapshot(snapshot)}
                            disabled={opsBusy === snapshot.id}
                            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[10.5px] text-mute transition hover:border-brand/35 hover:text-bone disabled:opacity-50"
                            title="Restore the workspace to this snapshot"
                          >
                            {opsBusy === snapshot.id ? (
                              <Loader2 size={9} className="animate-spin" />
                            ) : (
                              <RotateCcw size={9} />
                            )}
                            Restore
                          </button>
                          <button
                            onClick={() => void removeSnapshot(snapshot)}
                            disabled={opsBusy === snapshot.id}
                            className="rounded p-1 text-mute-2/50 transition hover:bg-overlay/5 hover:text-rose disabled:opacity-50"
                            title="Delete snapshot"
                          >
                            <Trash2 size={9.5} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-lg border border-dashed border-line-2 py-4 text-center text-[11.5px] text-mute-2">
                        {opsLoading ? "Loading snapshots…" : "No snapshots yet. Take one before letting agents write."}
                      </div>
                    )}
                  </div>
                </div>
              ) : opsTab === "audit" ? (
                <div className="scroll-thin max-h-[300px] overflow-auto p-1.5">
                  {audit?.entries.length ? (
                    audit.entries.map((entry) => {
                      const toolsUsed = entry.steps?.filter((step) => step.name) ?? [];
                      return (
                        <details key={entry.id} className="group rounded-lg px-1.5 py-1 open:bg-surface-2">
                          <summary className="flex cursor-pointer list-none items-center gap-2 text-[11.5px]">
                            <ScrollText size={10} className="shrink-0 text-mute-2" />
                            <span className="w-[70px] shrink-0 truncate text-bone-dim">{entry.agent ?? "agent"}</span>
                            <span className="min-w-0 flex-1 truncate text-mute">
                              {entry.summary ?? entry.error ?? entry.task ?? "run"}
                            </span>
                            {entry.error ? (
                              <span className="shrink-0 rounded bg-rose/10 px-1 text-[10px] text-rose">error</span>
                            ) : entry.demo ? (
                              <span className="shrink-0 rounded bg-overlay/6 px-1 text-[10px] text-mute-2">demo</span>
                            ) : null}
                            <span className="w-[62px] shrink-0 text-right font-mono text-[9px] tabular-nums text-mute-2">
                              {new Date(entry.at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              })}
                            </span>
                          </summary>
                          <div className="mt-1 space-y-1 border-t border-line pt-1 pl-4 text-[10.5px] leading-relaxed text-mute">
                            {entry.role ? <div>Role: {entry.role}</div> : null}
                            {entry.task ? <div className="text-bone-dim">Task: {entry.task}</div> : null}
                            {entry.error ? <div className="text-rose">{entry.error}</div> : null}
                            {toolsUsed.length ? (
                              <div className="space-y-0.5">
                                {toolsUsed.map((step, index) => (
                                  <div key={index} className="font-mono text-[9px] text-mute-2">
                                    {step.ok === false ? "✕" : "✓"} {step.name}
                                    {step.args && step.args !== "{}" ? ` ${step.args.slice(0, 140)}` : ""}
                                  </div>
                                ))}
                              </div>
                            ) : null}
                            {entry.allowWrites !== undefined || entry.allowCommands !== undefined ? (
                              <div>
                                Permissions: writes {entry.allowWrites ? "on" : "off"} · commands{" "}
                                {entry.allowCommands ? "on" : "off"}
                              </div>
                            ) : null}
                          </div>
                        </details>
                      );
                    })
                  ) : (
                    <div className="py-5 text-center text-[11.5px] text-mute-2">
                      {opsLoading ? "Loading audit log…" : "No agent actions logged yet."}
                    </div>
                  )}
                </div>
              ) : opsTab === "schedules" ? (
                <div className="p-2.5">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      <select
                        value={scheduleAgent || agent?.id || ""}
                        onChange={(event) => setScheduleAgent(event.target.value)}
                        aria-label="Schedule agent"
                        className="h-7 rounded-md border border-line bg-surface-2 px-1.5 text-[12px] text-bone-dim outline-none focus:border-brand/40"
                      >
                        {team.agents.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} · {ROLE_LABEL[item.role]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={scheduleEvery}
                        onChange={(event) => setScheduleEvery(Number(event.target.value))}
                        aria-label="Schedule interval"
                        className="h-7 rounded-md border border-line bg-surface-2 px-1.5 text-[12px] text-bone-dim outline-none focus:border-brand/40"
                      >
                        {[
                          { value: 15, label: "Every 15 min" },
                          { value: 60, label: "Every hour" },
                          { value: 360, label: "Every 6 hours" },
                          { value: 1440, label: "Every day" },
                        ].map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1 text-[10.5px] text-mute-2">
                        <input
                          type="checkbox"
                          checked={scheduleWrites}
                          onChange={(event) => setScheduleWrites(event.target.checked)}
                          className="accent-[#8d99ff]"
                        />
                        writes
                      </label>
                      <label className="inline-flex items-center gap-1 text-[10.5px] text-mute-2">
                        <input
                          type="checkbox"
                          checked={scheduleCommands}
                          onChange={(event) => setScheduleCommands(event.target.checked)}
                          className="accent-[#8d99ff]"
                        />
                        commands
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        value={scheduleTask}
                        onChange={(event) => setScheduleTask(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && scheduleTask.trim()) {
                            addSchedule({
                              agentId: scheduleAgent || agent?.id || team.agents[0]?.id || "",
                              task: scheduleTask,
                              everyMinutes: scheduleEvery,
                              allowWrites: scheduleWrites,
                              allowCommands: scheduleCommands,
                            });
                            setScheduleTask("");
                          }
                        }}
                        maxLength={600}
                        placeholder="Recurring task, e.g. “tidy notes/ and write a summary”"
                        className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 text-[12px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
                      />
                      <button
                        onClick={() => {
                          if (!scheduleTask.trim()) return;
                          addSchedule({
                            agentId: scheduleAgent || agent?.id || team.agents[0]?.id || "",
                            task: scheduleTask,
                            everyMinutes: scheduleEvery,
                            allowWrites: scheduleWrites,
                            allowCommands: scheduleCommands,
                          });
                          setScheduleTask("");
                        }}
                        disabled={!scheduleTask.trim() || team.agents.length === 0}
                        className="inline-flex h-7 items-center gap-1.5 rounded-md bg-bone px-2.5 text-[12px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-50"
                      >
                        <Clock size={10} /> Schedule
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-mute-2">
                    Runs in the background while Helix is open in a browser tab; each run appears in Recent
                    runs, the audit log and the snapshot history. Commands stay deny-listed but are not a sandbox.
                  </p>
                  <div className="mt-2 space-y-1">
                    {schedules.length ? (
                      schedules.map((item) => {
                        const owner = team.agents.find((entry) => entry.id === item.agentId);
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2 py-1.5",
                              !item.enabled && "opacity-60",
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                item.lastStatus === "error"
                                  ? "bg-rose"
                                  : item.lastStatus === "running"
                                    ? "bg-amber"
                                    : item.enabled
                                      ? "bg-mint"
                                      : "bg-zinc-600",
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12px] text-bone-dim">{item.task}</div>
                              <div className="truncate text-[9px] text-mute-2">
                                {owner?.name ?? "missing agent"} · every{" "}
                                {item.everyMinutes < 60 ? `${item.everyMinutes}m` : `${item.everyMinutes / 60}h`} ·{" "}
                                {item.enabled ? `next ${relativeTime(item.nextRunAt)}` : "paused"}
                                {item.lastRunAt ? ` · last ${item.lastStatus ?? "done"} ${relativeTime(item.lastRunAt)}` : ""}
                              </div>
                            </div>
                            <button
                              onClick={() => toggleSchedule(item.id)}
                              className="rounded-md border border-line px-2 py-1 text-[10.5px] text-mute transition hover:border-overlay/20 hover:text-bone"
                            >
                              {item.enabled ? "Pause" : "Enable"}
                            </button>
                            <button
                              onClick={() => removeSchedule(item.id)}
                              className="rounded p-1 text-mute-2/50 transition hover:bg-overlay/5 hover:text-rose"
                              title="Delete schedule"
                            >
                              <Trash2 size={9.5} />
                            </button>
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-lg border border-dashed border-line-2 py-4 text-center text-[11.5px] text-mute-2">
                        No schedules yet. Add a recurring task above.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <TeamGithubPanel />
              )}
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-[10.5px] leading-relaxed text-mute-2">
              <ShieldAlert size={11} className="mt-0.5 shrink-0 text-amber" />
              <span>
                Agents run on your machine with the permissions above. Files stay inside{" "}
                <code className="rounded bg-overlay/5 px-1 font-mono text-[9px]">~/Documents/Constellation Workspace</code>;
                commands are blocked by a small deny-list, not a sandbox. Review the steps before trusting a write.
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-line px-3 py-1.5 text-[10.5px] text-mute-2/70">
          <Lock size={9} />
          <span>local tools · approval-gated</span>
          <span className="ml-auto">{team.agents.length} agents · {team.runs.length} runs</span>
        </div>
      </section>
    </div>
  );
}

function TeamGithubPanel() {
  const toast = useApp((s) => s.toast);
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remoteUrl, setRemoteUrl] = useState("");
  const [branchName, setBranchName] = useState("");
  const [message, setMessage] = useState("");
  const [push, setPush] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.githubStatus();
      setStatus(data);
      setRemoteUrl((current) => current || data.remote || "");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = (next: GithubStatus) => {
    setStatus(next);
    if (next.remote) setRemoteUrl(next.remote);
  };

  const run = async (kind: string, action: () => Promise<GithubStatus>, success: string, detail?: string) => {
    setBusy(kind);
    setError(null);
    try {
      const next = await action();
      apply(next);
      toast({ title: success, detail, tone: "success" });
      return true;
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      toast({ title: "GitHub action failed", detail: message, tone: "error" });
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (loading && !status) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-[11.5px] text-mute-2">
        <Loader2 size={11} className="animate-spin" /> Checking workspace git state…
      </div>
    );
  }

  if (error && !status) {
    return <div className="p-2.5 text-[11.5px] text-rose">{error}</div>;
  }

  if (!status) return null;

  if (!status.available) {
    return (
      <div className="p-2.5 text-[11.5px] leading-relaxed text-mute-2">
        Git is not installed on this machine. Install Git, then refresh this tab to version and push the workspace.
      </div>
    );
  }

  if (!status.repo) {
    return (
      <div className="p-2.5">
        <div className="rounded-lg border border-dashed border-line-2 px-3 py-4 text-center">
          <Github size={16} className="mx-auto text-mute-2" />
          <p className="mt-2 text-[12.5px] font-medium text-bone-dim">Workspace is not a git repository yet</p>
          <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-mute-2">
            Initialise git inside{" "}
            <code className="rounded bg-overlay/5 px-1 font-mono text-[9px]">{status.workspace}</code>, then connect
            a GitHub remote, commit agent changes and push a branch.
          </p>
          <button
            onClick={() => void run("init", () => api.githubInit(), "Repository initialised", "Branch main is ready. Connect a GitHub remote next.")}
            disabled={busy === "init"}
            className="mt-3 inline-flex h-7 items-center gap-1.5 rounded-md bg-bone px-2.5 text-[12px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-50"
          >
            {busy === "init" ? <Loader2 size={10} className="animate-spin" /> : <GitBranch size={10} />}
            Initialise repository
          </button>
        </div>
        {error ? <div className="mt-2 text-[11.5px] text-rose">{error}</div> : null}
      </div>
    );
  }

  const githubLink =
    status.remote && status.remote.startsWith("https://github.com/")
      ? status.remote.replace(/\.git$/, "")
      : null;

  return (
    <div className="p-2.5">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2">
        <GitBranch size={11} className="text-mute-2" />
        <span className="font-mono text-[12px] text-bone-dim">{status.branch ?? "HEAD"}</span>
        {githubLink ? (
          <a
            href={githubLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-w-0 items-center gap-1 truncate text-[10.5px] text-brand-soft hover:underline"
          >
            <Link2 size={9} className="shrink-0" />
            <span className="truncate">{status.remote?.replace(/^https:\/\/github\.com\//, "")}</span>
          </a>
        ) : status.remote ? (
          <span className="truncate font-mono text-[9px] text-mute-2">{status.remote}</span>
        ) : (
          <span className="text-[10.5px] text-amber">no origin remote</span>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-[10.5px] text-mute-2">
          {status.dirty.length ? (
            <span className="text-amber">{status.dirty.length} changed</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-mint/80">
              <Check size={9} /> clean
            </span>
          )}
          <button
            onClick={() => void load()}
            disabled={loading}
            className="ml-1 grid h-5 w-5 place-items-center rounded text-mute-2 transition hover:bg-overlay/5 hover:text-bone"
            title="Refresh git status"
          >
            {loading ? <Loader2 size={9} className="animate-spin" /> : <RefreshCw size={9} />}
          </button>
        </span>
      </div>

      {status.dirty.length ? (
        <div className="scroll-thin mt-1.5 max-h-24 overflow-auto rounded-lg border border-line bg-surface-1 p-1.5">
          {status.dirty.slice(0, 20).map((entry) => (
            <div key={`${entry.code}-${entry.path}`} className="flex items-center gap-2 px-1 py-0.5 text-[10.5px]">
              <span className="w-4 shrink-0 font-mono text-amber">{entry.code}</span>
              <span className="truncate font-mono text-mute">{entry.path}</span>
            </div>
          ))}
          {status.dirty.length > 20 ? (
            <div className="px-1 pt-0.5 text-[9px] text-mute-2">+{status.dirty.length - 20} more</div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        <div className="flex gap-1">
          <input
            value={remoteUrl}
            onChange={(event) => setRemoteUrl(event.target.value)}
            placeholder="https://github.com/owner/repo.git"
            aria-label="GitHub remote URL"
            className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 text-[11.5px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
          />
          <button
            onClick={() =>
              void run(
                "remote",
                () => api.githubRemote(remoteUrl.trim()),
                status.remote ? "Origin updated" : "Origin connected",
                remoteUrl.trim(),
              )
            }
            disabled={!remoteUrl.trim() || busy === "remote"}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-line bg-surface-3 px-2 text-[11.5px] text-bone-dim transition hover:text-bone disabled:opacity-40"
          >
            {busy === "remote" ? <Loader2 size={9} className="animate-spin" /> : <Link2 size={9} />}
            {status.remote ? "Update" : "Connect"}
          </button>
        </div>
        <div className="flex gap-1">
          <input
            value={branchName}
            onChange={(event) => setBranchName(event.target.value)}
            placeholder="New branch, e.g. agent/cleanup"
            aria-label="New branch name"
            maxLength={80}
            className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 text-[11.5px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
          />
          <button
            onClick={async () => {
              const ok = await run(
                "branch",
                () => api.githubBranch(branchName.trim()),
                "Switched branch",
                branchName.trim(),
              );
              if (ok) setBranchName("");
            }}
            disabled={!branchName.trim() || busy === "branch"}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-line bg-surface-3 px-2 text-[11.5px] text-bone-dim transition hover:text-bone disabled:opacity-40"
          >
            {busy === "branch" ? <Loader2 size={9} className="animate-spin" /> : <GitBranch size={9} />}
            Branch
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <input
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && message.trim() && busy === null) {
              event.preventDefault();
              void run(
                "commit",
                () => api.githubCommit(message.trim(), push),
                push ? "Committed and pushed" : "Committed locally",
                message.trim(),
              ).then((ok) => {
                if (ok) setMessage("");
              });
            }
          }}
          maxLength={500}
          placeholder="Commit message, e.g. “Agent: tidy notes”"
          aria-label="Commit message"
          className="h-7 min-w-[160px] flex-1 rounded-md border border-line bg-surface-2 px-2 text-[12px] text-bone outline-none placeholder:text-mute-2/60 focus:border-brand/40"
        />
        <label className="inline-flex items-center gap-1 text-[10.5px] text-mute-2">
          <input
            type="checkbox"
            checked={push}
            onChange={(event) => setPush(event.target.checked)}
            className="accent-[#8d99ff]"
          />
          push
        </label>
        <button
          onClick={() =>
            void run(
              "commit",
              () => api.githubCommit(message.trim(), push),
              push ? "Committed and pushed" : "Committed locally",
              message.trim(),
            ).then((ok) => {
              if (ok) setMessage("");
            })
          }
          disabled={!message.trim() || busy === "commit"}
          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-bone px-2.5 text-[12px] font-medium text-on-bone transition hover:bg-paper disabled:opacity-40"
        >
          {busy === "commit" ? <Loader2 size={10} className="animate-spin" /> : <Upload size={10} />}
          {push ? "Commit & push" : "Commit"}
        </button>
      </div>
      {error ? <div className="mt-1.5 text-[11.5px] text-rose">{error}</div> : null}

      <div className="mt-2">
        <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-[0.14em] text-mute-2">
          <span>Recent commits</span>
          <span>{status.dirty.length ? "uncommitted changes present" : "working tree clean"}</span>
        </div>
        <div className="space-y-0.5">
          {status.commits.length ? (
            status.commits.map((commit) => (
              <div key={commit.hash} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-[11.5px]">
                <span className="shrink-0 font-mono text-[9px] text-brand-soft">{commit.hash}</span>
                <span className="min-w-0 flex-1 truncate text-bone-dim">{commit.subject}</span>
                <span className="shrink-0 text-[9px] text-mute-2">
                  {commit.author} · {commit.date}
                </span>
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-dashed border-line-2 py-3 text-center text-[11.5px] text-mute-2">
              No commits yet. Write a message and commit the workspace.
            </div>
          )}
        </div>
      </div>
      <p className="mt-2 text-[9px] leading-relaxed text-mute-2/80">
        Uses the local git CLI in the workspace. Pushing needs credentials configured for GitHub (SSH or gh auth).
        Only GitHub remotes are accepted.
      </p>
    </div>
  );
}

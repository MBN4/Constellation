import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Request, Response } from "express";
import { registry } from "./registry.js";
import { store } from "./store.js";
import { config } from "./env.js";
import { adapterFor, PROVIDERS, ProviderError } from "./providers/index.js";
import type { ChatTurn, ToolCall, ToolSpec } from "./providers/base.js";
import {
  checkModel,
  latestLimit,
  noteFailure,
  noteLimit,
  noteRequest,
  noteSuccess,
  noteTokens,
} from "./limits.js";
import { isAbort, setupSse } from "./sse.js";

const run = promisify(execFile);

/** Every team task runs inside one folder so a stray path cannot reach the rest of the disk. */
export const WORKSPACE = path.join(os.homedir(), "Documents", "Constellation Workspace");
const MAX_STEPS = 8;
const MAX_FILE = 160_000;
const MAX_OUTPUT = 8_000;

const ROLE_BLURB: Record<string, string> = {
  researcher: "You gather facts first. Read files, inspect the workspace, and report findings with exact paths.",
  builder: "You make things. Write files, run the commands needed to verify them, and keep changes small.",
  reviewer: "You check work. Read what exists, run the tests or linters, and name concrete defects.",
  ops: "You keep the machine tidy. Inspect processes, files and logs, and change only what the task needs.",
  custom: "You do exactly what the operator asked, one tool at a time.",
};

function tools(): ToolSpec[] {
  return [
    {
      name: "list_files",
      description: "List files and folders inside the workspace. Paths are relative to the workspace root.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Relative folder, defaults to '.'" } },
      },
    },
    {
      name: "read_file",
      description: "Read a UTF-8 text file inside the workspace.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Relative file path" } },
        required: ["path"],
      },
    },
    {
      name: "write_file",
      description: "Create or overwrite a text file inside the workspace. Requires write permission.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative file path" },
          content: { type: "string", description: "Full file contents" },
        },
        required: ["path", "content"],
      },
    },
    {
      name: "run_command",
      description: "Run a shell command in the workspace. Requires command permission. Use for tests, builds, and listing.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"],
      },
    },
    {
      name: "finish",
      description: "End the task and report what changed.",
      parameters: {
        type: "object",
        properties: { summary: { type: "string" } },
        required: ["summary"],
      },
    },
  ];
}

interface AgentConfig {
  name?: string;
  role?: string;
  instructions?: string;
}

interface TeamBody {
  agent?: AgentConfig;
  task?: string;
  modelKey?: string;
  allowWrites?: boolean;
  allowCommands?: boolean;
}

function safePath(relative: string): string {
  const target = path.resolve(WORKSPACE, relative || ".");
  if (target !== WORKSPACE && !target.startsWith(WORKSPACE + path.sep)) {
    throw new Error("Path escapes the workspace.");
  }
  return target;
}

function ensureWorkspace(): void {
  fs.mkdirSync(WORKSPACE, { recursive: true });
  const readme = path.join(WORKSPACE, "README.md");
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(
      readme,
      [
        "# Constellation Workspace",
        "",
        "The agent team reads and writes only inside this folder.",
        "Assign a task in the Team surface; every write and command is logged to data/team-log.jsonl.",
        "",
      ].join("\n"),
      "utf8",
    );
  }
}

function listFiles(relative: string, depth = 0): string[] {
  const dir = safePath(relative);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries.slice(0, 200)) {
    if (entry.name.startsWith(".git") || entry.name === "node_modules") continue;
    const prefix = "  ".repeat(depth);
    if (entry.isDirectory()) {
      out.push(`${prefix}${entry.name}/`);
      if (depth < 2) out.push(...listFiles(path.relative(WORKSPACE, path.join(dir, entry.name)), depth + 1));
    } else {
      const size = fs.statSync(path.join(dir, entry.name)).size;
      out.push(`${prefix}${entry.name} · ${size < 1024 ? `${size} B` : `${Math.round(size / 1024)} KB`}`);
    }
  }
  return out;
}

const DENY = [/\brm\s+-rf\s+\/(?!\/)/i, /\bsudo\b/, /\bmkfs\b/, /\bdd\s+if=/i, /\bshutdown\b/, /\breboot\b/, /curl[^|]*\|\s*(ba)?sh/i, /wget[^|]*\|\s*(ba)?sh/i];

async function executeTool(
  call: ToolCall,
  opts: { allowWrites: boolean; allowCommands: boolean },
): Promise<{ ok: boolean; output: string }> {
  let args: Record<string, unknown> = {};
  try {
    args = call.arguments ? (JSON.parse(call.arguments) as Record<string, unknown>) : {};
  } catch {
    return { ok: false, output: "Arguments were not valid JSON." };
  }

  try {
    switch (call.name) {
      case "list_files": {
        ensureWorkspace();
        return { ok: true, output: listFiles(String(args.path ?? ".")).join("\n") || "(empty folder)" };
      }
      case "read_file": {
        const file = safePath(String(args.path ?? ""));
        const stat = fs.statSync(file);
        if (!stat.isFile()) return { ok: false, output: "Not a file." };
        if (stat.size > MAX_FILE) return { ok: false, output: `File is larger than ${MAX_FILE} bytes.` };
        return { ok: true, output: fs.readFileSync(file, "utf8").slice(0, MAX_OUTPUT) };
      }
      case "write_file": {
        if (!opts.allowWrites) return { ok: false, output: "Write permission is off. Ask the operator to enable it." };
        const content = String(args.content ?? "");
        if (content.length > MAX_FILE) return { ok: false, output: `Refusing to write more than ${MAX_FILE} characters.` };
        const file = safePath(String(args.path ?? ""));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content, "utf8");
        return { ok: true, output: `Wrote ${path.relative(WORKSPACE, file)} (${content.length} chars).` };
      }
      case "run_command": {
        if (!opts.allowCommands) return { ok: false, output: "Command permission is off. Ask the operator to enable it." };
        const command = String(args.command ?? "").trim();
        if (!command) return { ok: false, output: "Empty command." };
        if (DENY.some((pattern) => pattern.test(command))) {
          return { ok: false, output: "That command is blocked by the local safety list." };
        }
        ensureWorkspace();
        const { stdout, stderr } = await run("/bin/bash", ["-lc", command], {
          cwd: WORKSPACE,
          timeout: 25_000,
          maxBuffer: 400_000,
          env: { ...process.env, PWD: WORKSPACE },
        });
        return { ok: true, output: `${stdout}${stderr}`.trim().slice(0, MAX_OUTPUT) || "(no output)" };
      }
      case "finish": {
        return { ok: true, output: String(args.summary ?? "Task finished.") };
      }
      default:
        return { ok: false, output: `Unknown tool: ${call.name}` };
    }
  } catch (error) {
    return { ok: false, output: (error as Error).message };
  }
}

function fallbackCall(text: string): ToolCall | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1)) as {
      tool?: string;
      name?: string;
      arguments?: Record<string, unknown>;
      input?: Record<string, unknown>;
      action?: string;
    };
    const name = parsed.tool ?? parsed.name ?? parsed.action;
    if (!name) return null;
    const args = parsed.arguments ?? parsed.input ?? {};
    return { id: `fallback-${Date.now()}`, name, arguments: JSON.stringify(args) };
  } catch {
    return null;
  }
}

function appendLog(entry: Record<string, unknown>): void {
  try {
    fs.mkdirSync(config.dataDir, { recursive: true });
    fs.appendFileSync(path.join(config.dataDir, "team-log.jsonl"), `${JSON.stringify(entry)}\n`, "utf8");
  } catch {
    /* logging is best-effort */
  }
}

export function listWorkspace(): { root: string; files: string[] } {
  ensureWorkspace();
  try {
    return { root: WORKSPACE, files: listFiles(".") };
  } catch {
    return { root: WORKSPACE, files: [] };
  }
}

export async function handleTeamRun(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as TeamBody;
  const task = String(body.task ?? "").trim().slice(0, 8_000);
  if (!task) {
    res.status(400).json({ error: "task is required" });
    return;
  }

  const agent = {
    name: String(body.agent?.name ?? "Atlas").slice(0, 48),
    role: String(body.agent?.role ?? "custom").slice(0, 24),
    instructions: String(body.agent?.instructions ?? "").slice(0, 1_200),
  };
  const allowWrites = Boolean(body.allowWrites);
  const allowCommands = Boolean(body.allowCommands);

  const requested = body.modelKey ? registry.get(body.modelKey) : undefined;
  const usable = registry
    .models()
    .filter((m) => registry.isUsable(m.provider) && !latestLimit(m))
    .sort((a, b) => b.quality - a.quality);
  const model = requested && registry.isUsable(requested.provider) ? requested : usable[0];

  const { emit, close, aborted } = setupSse(res);
  ensureWorkspace();

  const system = `You are ${agent.name}, the ${agent.role} on a small agent team running on the operator's own computer.

Workspace root: ${WORKSPACE}
Every path you pass to a tool is RELATIVE to that root. Never try to leave it.

Permissions for this task:
- write files: ${allowWrites ? "ON" : "OFF"}
- run shell commands: ${allowCommands ? "ON" : "OFF"}

${ROLE_BLURB[agent.role] ?? ROLE_BLURB.custom}
${agent.instructions ? `Operator instructions: ${agent.instructions}` : ""}

How to work:
- Do the task with tools; do not just describe what you would do.
- Inspect before you change anything (list_files, read_file).
- Keep edits small and finish with the finish tool, summarising exactly what changed.
- If a tool is refused, stop and tell the operator which permission is missing.
- Never invent file contents or claim a command ran when it did not.`;

  const turns: ChatTurn[] = [
    { role: "system", content: system },
    { role: "user", content: `Task: ${task}` },
  ];
  const steps: Array<Record<string, unknown>> = [];
  let summary = "";
  let failure: string | null = null;

  try {
    if (!model) {
      // Preview run: prove the pipeline with real, confined tools.
      emit({ type: "meta", modelName: "Team preview", providerName: "local", demo: true });
      const preview: Array<{ name: string; arguments: Record<string, unknown> }> = [
        { name: "list_files", arguments: { path: "." } },
        { name: "finish", arguments: { summary: `Brief received: “${task.slice(0, 160)}”. Add a provider key or keep Ollama running to let ${agent.name} act on it.` } },
      ];
      for (const [index, call] of preview.entries()) {
        const toolCall: ToolCall = { id: `preview-${index}`, name: call.name, arguments: JSON.stringify(call.arguments) };
        emit({ type: "step", index, text: `${agent.name} decided to call ${call.name}.` });
        emit({ type: "tool-call", id: toolCall.id, name: call.name, arguments: toolCall.arguments });
        const result = await executeTool(toolCall, { allowWrites, allowCommands });
        emit({
          type: "tool-result",
          id: toolCall.id,
          name: call.name,
          ok: result.ok,
          output: result.output.slice(0, 2_000),
        });
        steps.push({ index, tool: call.name, ok: result.ok });
        if (call.name === "finish") summary = result.output;
        await new Promise((resolve) => setTimeout(resolve, 260));
      }
      emit({ type: "done", summary, steps, demo: true });
      appendLog({ at: Date.now(), agent: agent.name, role: agent.role, task, summary, demo: true, steps });
      return;
    }

    const pre = checkModel(model);
    if (pre.blocking && pre.limit) {
      emit({
        type: "limit",
        modelKey: model.key,
        modelName: model.name,
        resetAt: pre.limit.resetAt,
        message: pre.limit.message,
      });
      return;
    }

    emit({
      type: "meta",
      modelKey: model.key,
      modelName: model.name,
      providerName: PROVIDERS[model.provider].name,
      free: model.free,
    });

    noteRequest(model);
    const started = Date.now();
    let tokenTotal = 0;

    for (let index = 0; index < MAX_STEPS; index += 1) {
      if (aborted.aborted) break;
      const calls: ToolCall[] = [];
      let text = "";
      const result = await adapterFor(model.provider).chat({
        provider: model.provider,
        modelId: model.id,
        apiKey: store.getKey(model.provider)?.value ?? "",
        baseUrl: PROVIDERS[model.provider].baseUrl,
        messages: turns,
        signal: aborted,
        maxTokens: Math.min(model.maxOutput || 4_096, 3_000),
        temperature: 0.3,
        tools: tools(),
        onDelta: (piece) => {
          text += piece;
        },
        onReasoning: () => {},
        onToolCall: (call) => calls.push(call),
        onUsage: (usage) => {
          tokenTotal += (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0);
        },
        onHeaders: () => {},
      });

      const allCalls = calls.length ? calls : [...(result.toolCalls ?? [])];
      const clean = text.trim();
      if (clean) {
        emit({ type: "step", index, text: clean.slice(0, 1_200) });
        steps.push({ index, text: clean.slice(0, 1_200) });
      }

      if (!allCalls.length) {
        const fallback = fallbackCall(clean);
        if (fallback) allCalls.push(fallback);
      }

      if (!allCalls.length) {
        summary = clean || summary;
        break;
      }

      turns.push({
        role: "assistant",
        content: clean,
        toolCalls: allCalls,
      });

      let finished = false;
      for (const call of allCalls.slice(0, 4)) {
        if (aborted.aborted || finished) break;
        emit({
          type: "tool-call",
          id: call.id,
          name: call.name,
          arguments: call.arguments.slice(0, 2_000),
        });
        const outcome = await executeTool(call, { allowWrites, allowCommands });
        emit({
          type: "tool-result",
          id: call.id,
          name: call.name,
          ok: outcome.ok,
          output: outcome.output.slice(0, 3_000),
        });
        steps.push({ index, tool: call.name, ok: outcome.ok });
        turns.push({
          role: "tool",
          name: call.name,
          toolCallId: call.id,
          content: outcome.output.slice(0, 6_000),
        });
        if (call.name === "finish") {
          summary = outcome.output;
          finished = true;
        }
      }
      if (finished) break;
    }

    noteSuccess(model.provider, Date.now() - started);
    if (tokenTotal) noteTokens(model, tokenTotal);
    emit({
      type: "done",
      summary: summary || "Task ended without a written summary.",
      steps,
      modelName: model.name,
      tokens: tokenTotal,
      latencyMs: Date.now() - started,
    });
    appendLog({
      at: Date.now(),
      agent: agent.name,
      role: agent.role,
      task,
      summary,
      model: model.key,
      allowWrites,
      allowCommands,
      steps,
    });
  } catch (error) {
    if (!isAbort(error)) {
      const detail = (error as Error).message || "Team run failed";
      failure = detail;
      if (model) noteFailure(model.provider, detail);
      if (
        error instanceof ProviderError &&
        error.isLimit &&
        model
      ) {
        const entry = noteLimit(model, {
          message: error.message,
          retryAfterMs: error.retryAfterMs,
          resetAt: error.resetAt,
          window: error.window,
          source: "body",
        });
        emit({ type: "limit", modelKey: model.key, modelName: model.name, resetAt: entry.resetAt, message: entry.message });
      } else {
        emit({ type: "error", message: detail });
      }
    }
  } finally {
    close();
    if (!res.writableEnded) res.end();
    if (failure) {
      appendLog({ at: Date.now(), agent: agent.name, task, error: failure });
    }
  }
}

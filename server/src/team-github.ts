import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Request, Response } from "express";
import { WORKSPACE } from "./team.js";

const exec = promisify(execFile);

interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  missing?: boolean;
}

interface GithubCommit {
  hash: string;
  date: string;
  author: string;
  subject: string;
}

interface GithubStatus {
  available: boolean;
  repo: boolean;
  branch: string | null;
  remote: string | null;
  dirty: Array<{ code: string; path: string }>;
  commits: GithubCommit[];
  workspace: string;
}

const GITHUB_REMOTE = /^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?:\.git)?|git@github\.com:[\w.-]+\/[\w.-]+(?:\.git)?)$/;
const BRANCH_NAME = /^[A-Za-z0-9._/-]{1,80}$/;

async function git(args: string[], timeout = 15_000): Promise<GitResult> {
  try {
    const { stdout, stderr } = await exec("git", ["-C", WORKSPACE, ...args], {
      timeout,
      maxBuffer: 1_000_000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
    });
    return { ok: true, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: string | number };
    if (err.code === "ENOENT") return { ok: false, stdout: "", stderr: "git is not installed", missing: true };
    return {
      ok: false,
      stdout: String(err.stdout ?? ""),
      stderr: String(err.stderr ?? err.message ?? "git failed"),
    };
  }
}

async function collectStatus(): Promise<GithubStatus> {
  const inside = await git(["rev-parse", "--is-inside-work-tree"]);
  if (inside.missing) {
    return { available: false, repo: false, branch: null, remote: null, dirty: [], commits: [], workspace: WORKSPACE };
  }
  if (!inside.ok || inside.stdout.trim() !== "true") {
    return { available: true, repo: false, branch: null, remote: null, dirty: [], commits: [], workspace: WORKSPACE };
  }

  const [branchResult, remoteResult, statusResult, logResult] = await Promise.all([
    git(["branch", "--show-current"]),
    git(["remote", "get-url", "origin"]),
    git(["status", "--porcelain"]),
    git(["log", "-12", "--date=short", "--pretty=format:%h%x1f%ad%x1f%an%x1f%s"]),
  ]);

  const dirty = statusResult.ok
    ? statusResult.stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(0, 100)
        .map((line) => ({ code: line.slice(0, 2).trim() || "?", path: line.slice(3).trim() }))
    : [];
  const commits: GithubCommit[] = logResult.ok
    ? logResult.stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [hash = "", date = "", author = "", subject = ""] = line.split("\x1f");
          return { hash, date, author, subject };
        })
    : [];

  return {
    available: true,
    repo: true,
    branch: branchResult.ok ? branchResult.stdout.trim() || "HEAD" : null,
    remote: remoteResult.ok ? remoteResult.stdout.trim() || null : null,
    dirty,
    commits,
    workspace: WORKSPACE,
  };
}

function failure(res: Response, message: string, status = 400): void {
  res.status(status).json({ error: message.trim().slice(0, 600) || "Git command failed" });
}

export async function handleGithubStatus(_req: Request, res: Response): Promise<void> {
  res.json(await collectStatus());
}

export async function handleGithubInit(_req: Request, res: Response): Promise<void> {
  const inside = await git(["rev-parse", "--is-inside-work-tree"]);
  if (inside.missing) {
    failure(res, "Git is not installed on this machine.", 503);
    return;
  }
  if (inside.ok && inside.stdout.trim() === "true") {
    failure(res, "The workspace is already a git repository.");
    return;
  }
  let init = await git(["init", "-b", "main"]);
  if (!init.ok) {
    init = await git(["init"]);
    if (init.ok) await git(["checkout", "-b", "main"]);
  }
  if (!init.ok) {
    failure(res, init.stderr);
    return;
  }
  res.json({ ...(await collectStatus()), initialized: true });
}

export async function handleGithubRemote(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as { url?: string };
  const url = String(body.url ?? "").trim();
  if (!GITHUB_REMOTE.test(url)) {
    failure(res, "Use a GitHub repository URL like https://github.com/owner/repo.git or git@github.com:owner/repo.git");
    return;
  }
  const status = await collectStatus();
  if (status.available === false) {
    failure(res, "Git is not installed on this machine.", 503);
    return;
  }
  if (!status.repo) {
    failure(res, "Initialise a git repository in the workspace first.");
    return;
  }
  const exists = status.remote !== null;
  const result = await git(["remote", exists ? "set-url" : "add", "origin", url]);
  if (!result.ok) {
    failure(res, result.stderr);
    return;
  }
  res.json(await collectStatus());
}

export async function handleGithubBranch(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as { name?: string };
  const name = String(body.name ?? "").trim();
  if (
    !BRANCH_NAME.test(name) ||
    name.startsWith("-") ||
    name.includes("..") ||
    name.startsWith("/") ||
    name.endsWith("/")
  ) {
    failure(res, "Use a branch name with letters, numbers, dots, dashes, underscores or slashes.");
    return;
  }
  const status = await collectStatus();
  if (!status.repo) {
    failure(res, "Initialise a git repository in the workspace first.");
    return;
  }
  const exists = await git(["rev-parse", "--verify", "--quiet", `refs/heads/${name}`]);
  const result = exists.ok
    ? await git(["checkout", name])
    : await git(["checkout", "-b", name]);
  if (!result.ok) {
    failure(res, result.stderr);
    return;
  }
  res.json(await collectStatus());
}

export async function handleGithubCommit(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as { message?: string; push?: boolean };
  const message = String(body.message ?? "").trim().slice(0, 500);
  if (!message) {
    failure(res, "Write a commit message first.");
    return;
  }
  const status = await collectStatus();
  if (!status.repo) {
    failure(res, "Initialise a git repository in the workspace first.");
    return;
  }
  const add = await git(["add", "-A"]);
  if (!add.ok) {
    failure(res, add.stderr);
    return;
  }
  const staged = await git(["diff", "--cached", "--name-only"]);
  if (staged.ok && !staged.stdout.trim()) {
    failure(res, "Nothing changed since the last commit.");
    return;
  }
  const commit = await git(
    [
      "-c",
      "user.name=Constellation Agents",
      "-c",
      "user.email=agents@constellation.local",
      "commit",
      "-m",
      message,
    ],
    20_000,
  );
  if (!commit.ok) {
    failure(res, commit.stderr || commit.stdout);
    return;
  }
  const hashMatch = /^\[[^\]]+\s+([0-9a-f]+)\]/m.exec(commit.stdout);
  let pushed = false;
  if (body.push) {
    const fresh = await collectStatus();
    if (!fresh.remote) {
      failure(res, "Committed locally, but no origin remote is configured to push to.");
      return;
    }
    const branch = fresh.branch && fresh.branch !== "HEAD" ? fresh.branch : null;
    if (!branch) {
      failure(res, "Committed locally, but HEAD is detached — switch to a branch before pushing.");
      return;
    }
    const push = await git(["push", "-u", "origin", branch], 45_000);
    if (!push.ok) {
      failure(res, `Committed ${hashMatch?.[1] ?? "locally"}, but push failed: ${push.stderr || push.stdout}`);
      return;
    }
    pushed = true;
  }
  res.json({ ...(await collectStatus()), committed: true, pushed, hash: hashMatch?.[1] ?? null });
}

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";
import { config } from "./env.js";
import { WORKSPACE } from "./team.js";

const SNAPSHOTS_DIR = path.join(config.dataDir, "team-snapshots");
const SKIP_DIRS = new Set([".git", "node_modules", ".next", "dist"]);
const MAX_FILE_BYTES = 512_000;
const MAX_TOTAL_BYTES = 4_000_000;

interface SnapshotMeta {
  id: string;
  label: string;
  createdAt: number;
  files: number;
  bytes: number;
}

interface SnapshotFile extends SnapshotMeta {
  contents: Record<string, string>;
}

function ensureDir(): void {
  fs.mkdirSync(WORKSPACE, { recursive: true });
  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
}

function walk(dir: string, relative = "", out: Record<string, string> = {}, budget = { bytes: 0 }): Record<string, string> {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name === ".DS_Store" || entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walk(full, rel, out, budget);
      continue;
    }
    if (!entry.isFile()) continue;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.size > MAX_FILE_BYTES || budget.bytes + stat.size > MAX_TOTAL_BYTES) continue;
    const buffer = fs.readFileSync(full);
    if (buffer.includes(0)) continue; // skip binaries
    out[rel] = buffer.toString("utf8");
    budget.bytes += buffer.length;
  }
  return out;
}

function readSnapshot(id: string): SnapshotFile | null {
  if (!/^[a-z0-9-]{6,48}$/i.test(id)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(SNAPSHOTS_DIR, `${id}.json`), "utf8")) as SnapshotFile;
    if (!raw || typeof raw.id !== "string" || typeof raw.contents !== "object") return null;
    return raw;
  } catch {
    return null;
  }
}

function metaOf(snapshot: SnapshotFile): SnapshotMeta {
  return {
    id: snapshot.id,
    label: snapshot.label,
    createdAt: snapshot.createdAt,
    files: snapshot.files,
    bytes: snapshot.bytes,
  };
}

export function listSnapshots(): SnapshotMeta[] {
  ensureDir();
  const out: SnapshotMeta[] = [];
  for (const name of fs.readdirSync(SNAPSHOTS_DIR)) {
    if (!name.endsWith(".json")) continue;
    const snapshot = readSnapshot(name.slice(0, -5));
    if (snapshot) out.push(metaOf(snapshot));
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export async function handleListSnapshots(_req: Request, res: Response): Promise<void> {
  res.json({ snapshots: listSnapshots(), workspace: WORKSPACE });
}

export async function handleCreateSnapshot(req: Request, res: Response): Promise<void> {
  ensureDir();
  const label = String((req.body as { label?: string })?.label ?? "").trim().slice(0, 80) || "Manual snapshot";
  const contents = walk(WORKSPACE);
  const files = Object.keys(contents);
  const bytes = Buffer.byteLength(JSON.stringify(contents));
  const snapshot: SnapshotFile = {
    id: crypto.randomBytes(5).toString("hex"),
    label,
    createdAt: Date.now(),
    files: files.length,
    bytes,
    contents,
  };
  fs.writeFileSync(path.join(SNAPSHOTS_DIR, `${snapshot.id}.json`), JSON.stringify(snapshot), "utf8");
  res.json({ snapshot: metaOf(snapshot) });
}

export async function handleRestoreSnapshot(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  const snapshot = readSnapshot(id);
  if (!snapshot) {
    res.status(404).json({ error: "Snapshot not found" });
    return;
  }
  ensureDir();
  const current = walk(WORKSPACE);
  let written = 0;
  let removed = 0;

  for (const [rel, content] of Object.entries(snapshot.contents)) {
    const target = path.resolve(WORKSPACE, rel);
    if (target !== WORKSPACE && !target.startsWith(WORKSPACE + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
    written += 1;
  }

  const keep = new Set(Object.keys(snapshot.contents));
  for (const rel of Object.keys(current)) {
    if (keep.has(rel)) continue;
    const target = path.resolve(WORKSPACE, rel);
    if (target !== WORKSPACE && !target.startsWith(WORKSPACE + path.sep)) continue;
    try {
      fs.unlinkSync(target);
      removed += 1;
    } catch {
      /* best effort */
    }
  }

  res.json({ restored: true, written, removed, snapshot: metaOf(snapshot) });
}

export async function handleDeleteSnapshot(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  if (!/^[a-z0-9-]{6,48}$/i.test(id)) {
    res.status(400).json({ error: "Unknown snapshot" });
    return;
  }
  try {
    fs.unlinkSync(path.join(SNAPSHOTS_DIR, `${id}.json`));
    res.json({ deleted: true });
  } catch {
    res.status(404).json({ error: "Snapshot not found" });
  }
}

export async function handleAuditLog(req: Request, res: Response): Promise<void> {
  const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 100));
  const file = path.join(config.dataDir, "team-log.jsonl");
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  } catch {
    lines = [];
  }
  const entries: Array<Record<string, unknown>> = [];
  for (let index = lines.length - 1; index >= 0 && entries.length < limit; index -= 1) {
    try {
      const parsed = JSON.parse(lines[index]!) as Record<string, unknown>;
      entries.push({ ...parsed, id: `audit-${index}` });
    } catch {
      /* skip malformed line */
    }
  }
  res.json({ total: lines.length, entries });
}

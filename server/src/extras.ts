import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Conversation } from "./types.js";
import { config } from "./env.js";

const EXPORTS_DIR = path.resolve(process.cwd(), "exports");
const SHARES_DIR = path.join(config.dataDir, "shares");

export function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "build";
}

/** Clone a thread (optionally up to one message) so two futures can be compared. */
export function forkConversation(
  parent: Conversation,
  messageId?: string,
): { conversation: Conversation; forkPoint: number } {
  let end = parent.messages.length;
  if (messageId) {
    const index = parent.messages.findIndex((m) => m.id === messageId);
    if (index >= 0) end = index + 1;
  }
  const now = Date.now();
  const conversation: Conversation = {
    ...structuredClone(parent),
    id: crypto.randomUUID(),
    title: `${parent.title.replace(/\s·\s(branch|fork).*$/, "")} · branch`,
    createdAt: now,
    updatedAt: now,
    messages: structuredClone(parent.messages.slice(0, end)),
    parentId: parent.id,
    forkedAt: now,
    pinned: false,
  };
  return { conversation, forkPoint: end };
}

/** Write one self-contained build so it can be opened outside the app. */
export function exportBuild(name: string, html: string, brief?: string): { dir: string; file: string } {
  const stamp = new Date().toISOString().slice(0, 10);
  const dir = path.join(EXPORTS_DIR, `${slugify(name)}-${stamp}`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "index.html");
  fs.writeFileSync(file, html, "utf8");
  const readme = [
    `# ${name}`,
    "",
    brief ? `> ${brief}` : "",
    "",
    "Single-file app exported from Constellation. Open `index.html` in a browser,",
    "or serve the folder with `npx serve .`.",
    "",
    "No build step, no dependencies, no telemetry.",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "README.md"), readme, "utf8");
  return { dir, file };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sharePage(convo: Conversation, expiresAt: number | null): string {
  const modelLabel = (key?: string) => (key ? key.split(":").slice(1).join(":") || key : "");
  const turns = convo.messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => {
      const who = m.role === "user" ? "You" : modelLabel(m.modelKey) || "Model";
      return `<article class="turn ${m.role}">
  <header><span>${escapeHtml(who)}</span><time>${new Date(m.createdAt).toLocaleString()}</time></header>
  <pre>${escapeHtml(m.content)}</pre>
</article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(convo.title)} · Constellation</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f3f1ea; color: #16171d; font: 16px/1.65 "Geist", ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 56px 24px 96px; }
  .eyebrow { font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #8d8e99; }
  h1 { font-size: clamp(28px, 5vw, 40px); line-height: 1.1; letter-spacing: -.04em; margin: 10px 0 6px; font-weight: 600; }
  .meta { color: #6d6e79; font-size: 13px; border-bottom: 1px solid #e3e0d6; padding-bottom: 20px; }
  .turn { margin: 26px 0; }
  .turn header { display: flex; justify-content: space-between; font-size: 12px; color: #6d6e79; margin-bottom: 6px; }
  .turn.assistant header span { color: #4a59e8; }
  .turn pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
  .turn.user pre { background: #ffffff; border: 1px solid #e3e0d6; border-radius: 12px; padding: 12px 14px; }
  footer { margin-top: 48px; border-top: 1px solid #e3e0d6; padding-top: 16px; font-size: 12px; color: #8d8e99; }
</style></head>
<body><main>
  <div class="eyebrow">Constellation · shared thread</div>
  <h1>${escapeHtml(convo.title)}</h1>
  <div class="meta">${convo.messages.length} messages · read-only snapshot · ${new Date().toLocaleString()}${
    expiresAt ? ` · link expires ${new Date(expiresAt).toLocaleString()}` : ""
  }</div>
  ${turns}
  <footer>Exported from Constellation — one thread, every model. Runs locally.</footer>
</main></body></html>`;
}

export function shareConversation(
  convo: Conversation,
  opts: { ttlMs?: number | null } = {},
): { token: string; path: string; page: string; expiresAt: number | null } {
  fs.mkdirSync(SHARES_DIR, { recursive: true });
  const token = crypto.randomBytes(9).toString("base64url");
  const expiresAt = opts.ttlMs && opts.ttlMs > 0 ? Date.now() + opts.ttlMs : null;
  const file = path.join(SHARES_DIR, `${token}.html`);
  fs.writeFileSync(file, sharePage(convo, expiresAt), "utf8");
  fs.writeFileSync(
    path.join(SHARES_DIR, `${token}.json`),
    JSON.stringify({ createdAt: Date.now(), expiresAt }, null, 2),
    "utf8",
  );
  return { token, path: file, page: `/share/${token}`, expiresAt };
}

function shareMeta(token: string): { expiresAt: number | null } | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(SHARES_DIR, `${token}.json`), "utf8")) as {
      expiresAt?: number | null;
    };
    return { expiresAt: typeof raw.expiresAt === "number" ? raw.expiresAt : null };
  } catch {
    return null;
  }
}

export function revokeShare(token: string): boolean {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(token)) return false;
  let removed = false;
  for (const suffix of [".html", ".json"]) {
    try {
      fs.unlinkSync(path.join(SHARES_DIR, `${token}${suffix}`));
      removed = true;
    } catch {
      /* missing file is fine */
    }
  }
  return removed;
}

export function readShare(token: string): string | null {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(token)) return null;
  const meta = shareMeta(token);
  if (meta?.expiresAt && meta.expiresAt <= Date.now()) {
    revokeShare(token);
    return null;
  }
  const file = path.join(SHARES_DIR, `${token}.html`);
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

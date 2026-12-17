import crypto from "node:crypto";
import type { Request, Response } from "express";
import { store } from "./store.js";
import { registry } from "./registry.js";
import type { ChatMessage, Conversation } from "./types.js";

const MAX_IMPORT = 250;
const MAX_MESSAGES = 2000;
const MAX_MESSAGE_CHARS = 120_000;

/** Whole-library JSON backup: conversations and non-secret settings. Keys never leave the machine. */
export function handleExportData(_req: Request, res: Response): void {
  const conversations = store.listConversations();
  res.setHeader("Content-Disposition", `attachment; filename="constellation-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({
    format: "constellation.backup.v1",
    exportedAt: Date.now(),
    settings: store.settings,
    conversations,
  });
}

function cleanMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMessage[] = [];
  for (const item of raw.slice(0, MAX_MESSAGES)) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const role = entry.role === "assistant" ? "assistant" : entry.role === "user" ? "user" : null;
    if (!role) continue;
    const content = typeof entry.content === "string" ? entry.content.slice(0, MAX_MESSAGE_CHARS) : "";
    if (!content.trim()) continue;
    const message: ChatMessage = {
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 80) : crypto.randomUUID(),
      role,
      content,
      createdAt: typeof entry.createdAt === "number" ? entry.createdAt : Date.now(),
    };
    if (typeof entry.modelKey === "string") message.modelKey = entry.modelKey.slice(0, 160);
    if (entry.pinned === true) message.pinned = true;
    if (typeof entry.reasoning === "string") message.reasoning = entry.reasoning.slice(0, 40_000);
    if (typeof entry.error === "string") message.error = entry.error.slice(0, 600);
    out.push(message);
  }
  return out;
}

/** Parse a Markdown transcript using "## You" / "## Assistant" headings (Constellation's own export). */
export function parseMarkdownTranscript(markdown: string): { title: string; messages: ChatMessage[] } {
  const messages: ChatMessage[] = [];
  let title = "";
  let current: ChatMessage | null = null;
  const now = Date.now();
  let offset = 0;
  for (const line of markdown.split(/\r?\n/)) {
    if (!title && line.startsWith("# ")) {
      title = line.slice(2).trim().slice(0, 120);
      continue;
    }
    const heading = /^##\s+(You|User|Assistant)\b/i.exec(line);
    if (heading) {
      if (current && current.content.trim()) messages.push(current);
      const role = heading[1].toLowerCase() === "assistant" ? "assistant" : "user";
      current = {
        id: crypto.randomUUID(),
        role,
        content: "",
        createdAt: now + offset,
      };
      offset += 1;
      continue;
    }
    if (current) current.content += `${current.content ? "\n" : ""}${line}`;
  }
  if (current && current.content.trim()) messages.push(current);
  for (const message of messages) message.content = message.content.trim();
  return { title: title || "Imported thread", messages };
}

function normaliseConversation(raw: Record<string, unknown>, fallbackModelKey: string): Conversation | null {
  const messages = cleanMessages(raw.messages);
  if (!messages.length) return null;
  const now = Date.now();
  const fallbackModel = registry.get(fallbackModelKey) ?? registry.pickDefault();
  const modelKey =
    typeof raw.modelKey === "string" && registry.get(raw.modelKey) ? raw.modelKey : (fallbackModel?.key ?? "auto");
  const seen = new Set<string>();
  for (const message of messages) {
    if (seen.has(message.id)) message.id = crypto.randomUUID();
    seen.add(message.id);
  }
  return {
    id: crypto.randomUUID(),
    title:
      (typeof raw.title === "string" && raw.title.trim().slice(0, 120)) ||
      messages.find((message) => message.role === "user")?.content.slice(0, 60) ||
      "Imported thread",
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : now,
    messages,
    modelKey,
    autoRoute: typeof raw.autoRoute === "boolean" ? raw.autoRoute : store.settings.autoRoute,
    ...(typeof raw.brief === "string" ? { brief: raw.brief.slice(0, 20_000) } : {}),
    ...(typeof raw.compactedUpTo === "number" ? { compactedUpTo: raw.compactedUpTo } : {}),
    ...(raw.pinned === true ? { pinned: true } : {}),
  };
}

/** Import conversations from a JSON backup, a bare array, a single conversation, or Markdown transcripts. */
export function handleImportData(req: Request, res: Response): void {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const fallbackModelKey =
    typeof body.modelKey === "string" && body.modelKey
      ? body.modelKey
      : (store.settings.defaultModelKey ?? "auto");
  const imported: Conversation[] = [];
  let skipped = 0;

  if (typeof body.markdown === "string" && body.markdown.trim()) {
    const parsed = parseMarkdownTranscript(body.markdown);
    const convo = normaliseConversation(
      { title: parsed.title, messages: parsed.messages, createdAt: Date.now(), updatedAt: Date.now() },
      fallbackModelKey,
    );
    if (convo) imported.push(convo);
  } else {
    const list = Array.isArray(body.conversations)
      ? body.conversations
      : body.conversation && typeof body.conversation === "object"
        ? [body.conversation]
        : body.title !== undefined && body.messages
          ? [body]
          : null;
    if (!list) {
      res.status(400).json({ error: "Nothing to import. Provide a Constellation backup JSON or a Markdown transcript." });
      return;
    }
    for (const item of list.slice(0, MAX_IMPORT)) {
      if (!item || typeof item !== "object") {
        skipped += 1;
        continue;
      }
      const convo = normaliseConversation(item as Record<string, unknown>, fallbackModelKey);
      if (convo) imported.push(convo);
      else skipped += 1;
    }
  }

  if (!imported.length) {
    res.status(400).json({ error: "No messages found to import." });
    return;
  }
  for (const convo of imported) store.addConversation(convo);
  res.json({
    imported: imported.length,
    skipped: skipped + Math.max(0, Array.isArray(body.conversations) ? body.conversations.length - MAX_IMPORT : 0),
    conversations: imported.map((convo) => ({
      id: convo.id,
      title: convo.title,
      updatedAt: convo.updatedAt,
      modelKey: convo.modelKey,
      messageCount: convo.messages.length,
      preview: convo.messages.find((message) => message.role === "user")?.content.slice(0, 120) ?? "",
      brief: Boolean(convo.brief),
      parentId: null,
    })),
  });
}

import type { Request, Response } from "express";
import { store } from "./store.js";
import type { ChatMessage } from "./types.js";

interface SearchHit {
  messageId: string;
  role: ChatMessage["role"];
  excerpt: string;
  at: number;
  modelKey?: string;
}

interface ConversationHit {
  id: string;
  title: string;
  modelKey: string;
  updatedAt: number;
  titleMatch: boolean;
  hits: SearchHit[];
}

const MAX_CONVERSATIONS = 40;
const MAX_HITS_PER_THREAD = 4;
const EXCERPT_RADIUS = 90;

function excerptAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - EXCERPT_RADIUS);
  const end = Math.min(text.length, index + length + EXCERPT_RADIUS);
  const slice = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${slice}${end < text.length ? "…" : ""}`;
}

/**
 * Full-text search over every stored thread. Deliberately simple and local:
 * case-insensitive substring matching with a small context window, newest
 * threads first. No index to invalidate, no network, no token cost.
 */
export function handleSearch(req: Request, res: Response): void {
  const query = String(req.query.q ?? "").trim();
  const needle = query.toLowerCase();
  const limit = Math.min(MAX_CONVERSATIONS, Math.max(1, Number(req.query.limit) || 20));

  if (needle.length < 2) {
    res.json({ query, total: 0, conversations: [] });
    return;
  }

  const results: ConversationHit[] = [];

  for (const conversation of store.listConversations()) {
    const titleMatch = conversation.title.toLowerCase().includes(needle);
    const hits: SearchHit[] = [];

    for (let index = conversation.messages.length - 1; index >= 0; index -= 1) {
      const message = conversation.messages[index];
      if (!message) continue;
      const text = message.content ?? "";
      const at = text.toLowerCase().indexOf(needle);
      if (at === -1) continue;
      hits.push({
        messageId: message.id,
        role: message.role,
        excerpt: excerptAround(text, at, needle.length),
        at: message.createdAt,
        modelKey: message.modelKey,
      });
      if (hits.length >= MAX_HITS_PER_THREAD) break;
    }

    if (titleMatch || hits.length > 0) {
      results.push({
        id: conversation.id,
        title: conversation.title,
        modelKey: conversation.modelKey,
        updatedAt: conversation.updatedAt,
        titleMatch,
        hits,
      });
    }
  }

  results.sort((a, b) => {
    if (a.titleMatch !== b.titleMatch) return a.titleMatch ? -1 : 1;
    if (a.hits.length !== b.hits.length) return b.hits.length - a.hits.length;
    return b.updatedAt - a.updatedAt;
  });

  res.json({
    query,
    total: results.length,
    conversations: results.slice(0, limit),
  });
}

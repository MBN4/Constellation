import type { Request, Response } from "express";
import { store } from "./store.js";
import { revokeShare, shareConversation } from "./extras.js";

const TTL_MS = new Set([60 * 60_000, 24 * 60 * 60_000, 7 * 24 * 60 * 60_000]);

/** Create a share link with an optional expiry (1h, 1d, 7d or never). */
export async function handleCreateShare(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as { conversationId?: string; ttlMs?: number | null };
  const convo = store.getConversation(String(body.conversationId ?? ""));
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  let ttlMs: number | null = null;
  if (body.ttlMs !== undefined && body.ttlMs !== null) {
    const requested = Number(body.ttlMs);
    if (!TTL_MS.has(requested)) {
      res.status(400).json({ error: "Choose an expiry of 1 hour, 1 day, 7 days or never" });
      return;
    }
    ttlMs = requested;
  }
  const result = shareConversation(convo, { ttlMs });
  const origin = `${req.protocol}://${req.get("host")}`;
  res.json({ token: result.token, page: result.page, url: `${origin}${result.page}`, expiresAt: result.expiresAt });
}

export async function handleRevokeShare(req: Request, res: Response): Promise<void> {
  const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
  const removed = revokeShare(String(token ?? ""));
  res.json({ revoked: removed });
}

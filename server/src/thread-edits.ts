import crypto from "node:crypto";
import type { Request, Response } from "express";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { contextUsage } from "./context.js";

/**
 * Drop a user message and everything after it so the client can resend an
 * edited version on the same thread. The edit is applied by the normal chat
 * endpoint, keeping model selection, limits and handoff behavior identical.
 */
export async function handleRewind(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  const messageId = String((req.body as { messageId?: string })?.messageId ?? "");
  const convo = store.getConversation(id);
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const index = convo.messages.findIndex((message) => message.id === messageId);
  if (index < 0) {
    res.status(404).json({ error: "Message not found" });
    return;
  }
  if (convo.messages[index]?.role !== "user") {
    res.status(400).json({ error: "Only user messages can be edited" });
    return;
  }

  const messages = convo.messages.slice(0, index);
  const compactedUpTo =
    convo.compactedUpTo !== undefined && convo.compactedUpTo > index ? index : convo.compactedUpTo;
  const updated = store.updateConversation(id, {
    messages,
    updatedAt: Date.now(),
    compactedUpTo,
  });
  if (!updated) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const model = registry.get(updated.modelKey) ?? registry.pickDefault();
  res.json({
    conversation: updated,
    context: model ? contextUsage(updated, model) : null,
    removed: convo.messages.length - messages.length,
  });
}

/**
 * Merge two threads into a new conversation: shared turns (same role + text) are
 * kept once, divergent turns from both branches are kept in chronological order.
 * The originals are left untouched.
 */
export async function handleMergeThreads(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id ?? "");
  const otherId = String((req.body as { otherId?: string })?.otherId ?? "");
  const first = store.getConversation(id);
  const second = store.getConversation(otherId);
  if (!first || !second) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (first.id === second.id) {
    res.status(400).json({ error: "Pick a different thread to merge" });
    return;
  }
  const seenText = new Set<string>();
  const seenIds = new Set<string>();
  const combined: typeof first.messages = [];
  const all = [
    ...first.messages.map((message, index) => ({ message, order: index, side: 0 })),
    ...second.messages.map((message, index) => ({ message, order: index, side: 1 })),
  ].sort((a, b) => a.message.createdAt - b.message.createdAt || a.side - b.side || a.order - b.order);

  for (const { message } of all) {
    const textKey = `${message.role}:${message.content.trim()}`;
    if (seenIds.has(message.id) || seenText.has(textKey)) continue;
    seenIds.add(message.id);
    seenText.add(textKey);
    combined.push({ ...message, id: crypto.randomUUID() });
    if (combined.length >= 2000) break;
  }
  const now = Date.now();
  const title = `${first.title} + ${second.title}`.slice(0, 110);
  const model = registry.get(first.modelKey) ?? registry.get(second.modelKey) ?? registry.pickDefault();
  const merged = {
    id: crypto.randomUUID(),
    title,
    createdAt: now,
    updatedAt: now,
    messages: combined,
    modelKey: model?.key ?? first.modelKey,
    autoRoute: first.autoRoute,
  };
  store.addConversation(merged);
  res.json({
    conversation: merged,
    sourceCounts: { current: first.messages.length, other: second.messages.length },
    kept: combined.length,
  });
}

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

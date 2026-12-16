import type { Response } from "express";
import type { StreamEvent } from "./types.js";

export type Emit = (event: StreamEvent) => void;

/**
 * Shared SSE plumbing for chat, playground and builder streams.
 * Comment frames keep proxies and browsers from closing a slow first token.
 */
export function setupSse(res: Response): {
  emit: Emit;
  close: () => void;
  aborted: AbortSignal;
  markFinished: () => void;
} {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const controller = new AbortController();
  let finished = false;
  const heartbeat = setInterval(() => {
    if (!finished && !res.writableEnded) {
      try {
        res.write(": ping\n\n");
      } catch {
        finished = true;
      }
    }
  }, 15_000);
  heartbeat.unref?.();

  const emit: Emit = (event) => {
    if (finished || res.writableEnded) return;
    try {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    } catch {
      finished = true;
    }
  };

  res.on("close", () => {
    clearInterval(heartbeat);
    if (!finished) controller.abort();
  });

  return {
    emit,
    close: () => {
      finished = true;
      clearInterval(heartbeat);
    },
    aborted: controller.signal,
    markFinished: () => {
      finished = true;
    },
  };
}

export function isAbort(error: unknown): boolean {
  return (error as Error)?.name === "AbortError" || (error as Error)?.name === "TimeoutError";
}

/** Stream a canned string so preview mode still feels alive. */
export async function typeOut(
  text: string,
  emit: (piece: string) => void,
  signal: AbortSignal,
  delayMs = 9,
): Promise<void> {
  const chunks = text.split(/(\s+)/);
  for (const chunk of chunks) {
    if (signal.aborted) return;
    emit(chunk);
    if (chunk.trim()) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

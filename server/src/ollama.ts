import type { Request, Response } from "express";
import { config } from "./env.js";
import { setupSse } from "./sse.js";

interface OllamaTag {
  name?: string;
  model?: string;
  size?: number;
  digest?: string;
  modified_at?: string;
  details?: {
    family?: string;
    parameter_size?: string;
    quantization_level?: string;
    format?: string;
    families?: string[] | null;
  };
}

interface LocalModel {
  name: string;
  size: number;
  family: string;
  parameters: string;
  quantization: string;
  contextLength: number | null;
  modifiedAt: string | null;
}

interface Cache {
  at: number;
  reachable: boolean;
  models: LocalModel[];
}

const CACHE_MS = 30_000;
let cache: Cache | null = null;

function baseUrl(): string {
  return config.ollamaBaseUrl.replace(/\/+$/, "");
}

async function contextLength(name: string, signal: AbortSignal): Promise<number | null> {
  try {
    const res = await fetch(`${baseUrl()}/api/show`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: name, name }),
      signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { model_info?: Record<string, unknown> };
    for (const [key, value] of Object.entries(body.model_info ?? {})) {
      if (key.endsWith(".context_length") && typeof value === "number" && value > 0) return value;
    }
    return null;
  } catch {
    return null;
  }
}

async function readModels(): Promise<Cache> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;

  let tags: OllamaTag[] = [];
  try {
    const res = await fetch(`${baseUrl()}/api/tags`, { signal: AbortSignal.timeout(4_000) });
    if (!res.ok) throw new Error(`Ollama returned ${res.status}`);
    const body = (await res.json()) as { models?: OllamaTag[] };
    tags = body.models ?? [];
  } catch {
    cache = { at: Date.now(), reachable: false, models: [] };
    return cache;
  }

  const models = await Promise.all(
    tags.map(async (tag): Promise<LocalModel> => {
      const name = tag.name ?? tag.model ?? "unknown";
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2_500);
      const context = await contextLength(name, controller.signal);
      clearTimeout(timer);
      return {
        name,
        size: tag.size ?? 0,
        family: tag.details?.family ?? tag.details?.families?.[0] ?? "unknown",
        parameters: tag.details?.parameter_size ?? "—",
        quantization: tag.details?.quantization_level ?? "—",
        contextLength: context,
        modifiedAt: tag.modified_at ?? null,
      };
    }),
  );

  models.sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: Date.now(), reachable: true, models };
  return cache;
}

export async function handleOllamaModels(_req: Request, res: Response): Promise<void> {
  const result = await readModels();
  res.json({ baseUrl: baseUrl(), reachable: result.reachable, models: result.models });
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,120}$/;

export async function handleOllamaPull(req: Request, res: Response): Promise<void> {
  const name = String(req.body?.name ?? "").trim();
  if (!NAME.test(name)) {
    res.status(400).json({ error: "Enter a model name like qwen2.5:3b" });
    return;
  }

  const { emit: rawEmit, close, aborted, markFinished } = setupSse(res);
  const emit = rawEmit as unknown as (event: Record<string, unknown>) => void;
  try {
    const upstream = await fetch(`${baseUrl()}/api/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: name, name, stream: true }),
      signal: aborted,
    });
    if (!upstream.ok || !upstream.body) {
      emit({ type: "error", message: `Ollama could not start the pull (${upstream.status})` });
      close();
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let lastEmit = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        let frame: { status?: string; completed?: number; total?: number; digest?: string; error?: string };
        try {
          frame = JSON.parse(line) as typeof frame;
        } catch {
          continue;
        }
        if (frame.error) {
          emit({ type: "error", message: frame.error });
          continue;
        }
        const now = Date.now();
        const finished = frame.status === "success";
        if (!finished && now - lastEmit < 180) continue;
        lastEmit = now;
        emit({
          type: "progress",
          status: frame.status ?? "pulling",
          completed: frame.completed ?? 0,
          total: frame.total ?? 0,
          digest: frame.digest ?? "",
        });
      }
    }

    cache = null;
    emit({ type: "done" });
    markFinished();
    close();
    res.end();
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      close();
      return;
    }
    emit({ type: "error", message: (error as Error).message });
    close();
    res.end();
  }
}

export async function handleOllamaDelete(req: Request, res: Response): Promise<void> {
  const name = String(req.body?.name ?? "").trim();
  if (!NAME.test(name)) {
    res.status(400).json({ error: "Unknown model" });
    return;
  }
  try {
    const upstream = await fetch(`${baseUrl()}/api/delete`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: name, name }),
      signal: AbortSignal.timeout(10_000),
    });
    cache = null;
    if (!upstream.ok) {
      res.status(502).json({ error: `Ollama refused the delete (${upstream.status})` });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    res.status(502).json({ error: (error as Error).message });
  }
}

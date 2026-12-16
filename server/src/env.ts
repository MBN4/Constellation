import fs from "node:fs";
import path from "node:path";

/** Minimal .env loader — no dependency, never overrides real env vars. */
export function loadEnv(file = path.resolve(process.cwd(), ".env")): void {
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

export const config = {
  get port(): number {
    return Number(process.env.PORT ?? 8787);
  },
  /** Loopback by default so keys and conversations never leak onto the LAN. */
  get host(): string {
    return process.env.HOST ?? "127.0.0.1";
  },
  get ollamaBaseUrl(): string {
    return process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434";
  },
  get dataDir(): string {
    return path.resolve(process.cwd(), process.env.DATA_DIR ?? "data");
  },
  get isProd(): boolean {
    return process.env.NODE_ENV === "production";
  },
};

export function envKey(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

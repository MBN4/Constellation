export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return `${n}`;
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return "now";
  const s = Math.ceil(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${sec.toString().padStart(2, "0")}s`;
  return `${sec}s`;
}

export function resetClock(ts: number, now = Date.now()): string {
  const diff = ts - now;
  if (diff <= 0) return "resetting…";
  const date = new Date(ts);
  const today = new Date(now);
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

export function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d ago`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function qualityTone(q: number): string {
  if (q >= 88) return "text-emerald-300";
  if (q >= 78) return "text-cyan-300";
  if (q >= 68) return "text-violet-300";
  return "text-zinc-400";
}

export function providerInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

const PROVIDER_COLORS: Record<string, string> = {
  openrouter: "#8d99ff",
  gemini: "#60a5fa",
  groq: "#fb923c",
  cerebras: "#f472b6",
  mistral: "#fbbf24",
  github: "#94a3b8",
  sambanova: "#f97316",
  nvidia: "#76b900",
  ollama: "#34d399",
  openai: "#22d3ee",
  anthropic: "#fb7185",
  xai: "#e879f9",
};

export function providerAccent(provider: string): string {
  return PROVIDER_COLORS[provider] ?? "#a78bfa";
}

export function truncate(text: string, n: number): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}

export function familyLabel(family: string): string {
  const map: Record<string, string> = {
    gpt: "GPT", gemini: "Gemini", gemma: "Gemma", claude: "Claude", grok: "Grok",
    qwen: "Qwen", deepseek: "DeepSeek", kimi: "Kimi", llama: "Llama", glm: "GLM",
    mistral: "Mistral", nemotron: "Nemotron", hermes: "Hermes", other: "Open",
  };
  return map[family] ?? family;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || Boolean(el.isContentEditable);
}

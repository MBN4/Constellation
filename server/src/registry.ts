import fs from "node:fs";
import path from "node:path";
import { config } from "./env.js";
import { store } from "./store.js";
import { adapterFor, PROVIDERS } from "./providers/index.js";
import type { DiscoveredModel } from "./providers/index.js";
import type { ModelDef, ModelFamily, ProviderId } from "./types.js";

const CACHE_FILE = path.join(config.dataDir, "registry-cache.json");
const TTL_MS = 30 * 60_000;

interface CacheEntry {
  fetchedAt: number;
  models: DiscoveredModel[];
}
type Cache = Partial<Record<ProviderId, CacheEntry>>;

interface Seed {
  provider: ProviderId;
  id: string;
  name?: string;
  context: number;
  maxOutput?: number;
  input?: ModelDef["input"];
  tools?: boolean;
  reasoning?: boolean;
  family: ModelFamily;
  quality: number;
  speed: number;
  free?: boolean;
  freeNote?: string;
}

/**
 * Curated seeds do three jobs: metadata for models discovered at runtime,
 * a meaningful catalogue before any key is added, and a fallback when a
 * provider's model endpoint is unavailable. Live discovery always wins on ids.
 */
const SEEDS: Seed[] = [
  // ── OpenRouter free catalogue (verified ids; discovery keeps this fresh) ──
  { provider: "openrouter", id: "meta/muse-ember-1.1:free", context: 1_048_576, tools: true, input: ["text", "image", "audio", "file", "video"], family: "other", quality: 92, speed: 66, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "z-ai/glm-5.3:free", context: 1_048_576, tools: true, family: "glm", quality: 88, speed: 64, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "nvidia/nemotron-3-ultra-550b-a55b:free", context: 1_000_000, tools: true, family: "nemotron", quality: 86, speed: 60, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "nvidia/nemotron-3.5-super-vl:free", context: 1_000_000, tools: true, input: ["text", "image", "video"], family: "nemotron", quality: 84, speed: 72, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "google/gemma-4-31b-it:free", context: 262_144, tools: true, input: ["text", "image", "video"], family: "gemma", quality: 80, speed: 74, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "google/gemma-4-26b-a4b-it:free", context: 262_144, tools: true, input: ["text", "image", "video"], family: "gemma", quality: 76, speed: 82, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "nvidia/nemotron-3.5-lightning:free", context: 1_000_000, tools: true, family: "nemotron", quality: 74, speed: 94, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", context: 256_000, tools: true, input: ["text", "image", "audio", "video"], reasoning: true, family: "nemotron", quality: 71, speed: 88, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "recursive/flint-v1.1:free", context: 262_144, tools: true, family: "other", quality: 72, speed: 76, free: true, freeNote: "Free · shared daily quota" },
  { provider: "openrouter", id: "~recursive/flint-latest:free", context: 262_144, tools: true, family: "other", quality: 73, speed: 76, free: true, freeNote: "Free · latest alias" },
  { provider: "openrouter", id: "~z-ai/glm-latest:free", context: 1_048_576, tools: true, family: "glm", quality: 88, speed: 64, free: true, freeNote: "Free · latest alias" },
  { provider: "openrouter", id: "scaledown/toolcall:free", context: 1_000_000, tools: true, family: "other", quality: 58, speed: 84, free: true, freeNote: "Free · tool-call specialist" },
  { provider: "openrouter", id: "liquid/lfm-3-1.7b:free", context: 262_144, tools: true, family: "other", quality: 52, speed: 96, free: true, freeNote: "Free · tiny & quick" },

  // ── Google AI Studio (free tier) ──
  { provider: "gemini", id: "gemini-flash-latest", context: 1_048_576, maxOutput: 65_536, input: ["text", "image", "audio", "video"], tools: true, family: "gemini", quality: 86, speed: 86, free: true, freeNote: "Free tier · ~10 RPM" },
  { provider: "gemini", id: "gemini-pro-latest", context: 1_048_576, maxOutput: 65_536, input: ["text", "image", "audio", "video"], tools: true, reasoning: true, family: "gemini", quality: 93, speed: 64, free: true, freeNote: "Free tier · ~5 RPM" },
  { provider: "gemini", id: "gemini-2.5-flash", context: 1_048_576, maxOutput: 65_536, input: ["text", "image", "audio", "video"], tools: true, family: "gemini", quality: 82, speed: 88, free: true, freeNote: "Free tier · ~10 RPM" },
  { provider: "gemini", id: "gemini-2.5-pro", context: 1_048_576, maxOutput: 65_536, input: ["text", "image", "audio", "video"], tools: true, reasoning: true, family: "gemini", quality: 91, speed: 62, free: true, freeNote: "Free tier · ~5 RPM" },
  { provider: "gemini", id: "gemma-3-27b-it", context: 131_072, input: ["text", "image"], family: "gemma", quality: 73, speed: 72, free: true, freeNote: "Free tier" },

  // ── Groq (free tier, extremely fast) ──
  { provider: "groq", id: "llama-3.3-70b-versatile", context: 131_072, tools: true, family: "llama", quality: 77, speed: 98, free: true, freeNote: "Free tier · ~30 RPM" },
  { provider: "groq", id: "openai/gpt-oss-120b", context: 131_072, tools: true, reasoning: true, family: "gpt", quality: 84, speed: 98, free: true, freeNote: "Free tier · ~30 RPM" },
  { provider: "groq", id: "openai/gpt-oss-20b", context: 131_072, tools: true, family: "gpt", quality: 74, speed: 99, free: true, freeNote: "Free tier · ~30 RPM" },
  { provider: "groq", id: "qwen/qwen3.8-27b", context: 131_072, tools: true, family: "qwen", quality: 79, speed: 98, free: true, freeNote: "Free tier · ~30 RPM" },

  // ── Cerebras (free trial tier) ──
  { provider: "cerebras", id: "gpt-oss-120b", context: 65_536, tools: true, family: "gpt", quality: 84, speed: 99, free: true, freeNote: "Free trial · 65K context" },
  { provider: "cerebras", id: "qwen-3.8-27b", context: 65_536, tools: true, family: "qwen", quality: 79, speed: 99, free: true, freeNote: "Free trial · 65K context" },
  { provider: "cerebras", id: "inkling-2-small", context: 65_536, tools: true, family: "other", quality: 80, speed: 99, free: true, freeNote: "Free trial · preview" },

  // ── Mistral (free experiment tier) ──
  { provider: "mistral", id: "mistral-small-latest", context: 131_072, tools: true, family: "mistral", quality: 75, speed: 90, free: true, freeNote: "Free experiment tier" },
  { provider: "mistral", id: "open-mistral-nemo", context: 131_072, family: "mistral", quality: 66, speed: 90, free: true, freeNote: "Free experiment tier" },
  { provider: "mistral", id: "magistral-small-latest", context: 131_072, reasoning: true, family: "mistral", quality: 76, speed: 84, free: true, freeNote: "Free experiment tier" },

  // ── GitHub Models (free playground tier) ──
  { provider: "github", id: "openai/gpt-4.1", context: 1_047_576, tools: true, family: "gpt", quality: 88, speed: 78, free: true, freeNote: "Free tier · ~15 RPM" },
  { provider: "github", id: "openai/gpt-4o", context: 131_072, tools: true, input: ["text", "image"], family: "gpt", quality: 85, speed: 80, free: true, freeNote: "Free tier · ~15 RPM" },
  { provider: "github", id: "meta/Llama-4-Scout-17B-16E-Instruct", context: 131_072, tools: true, input: ["text", "image"], family: "llama", quality: 73, speed: 84, free: true, freeNote: "Free tier · ~15 RPM" },
  { provider: "github", id: "mistral-ai/Mistral-Small-3.1", context: 131_072, tools: true, input: ["text", "image"], family: "mistral", quality: 71, speed: 86, free: true, freeNote: "Free tier" },

  // ── SambaNova Cloud (free tier: 20 RPM / 20 RPD) ──
  { provider: "sambanova", id: "GLM-5.3", context: 1_048_576, tools: true, reasoning: true, family: "glm", quality: 88, speed: 62, free: false, freeNote: "Developer tier · paid" },
  { provider: "sambanova", id: "MiniMax-M3.1-Flash", context: 1_048_576, input: ["text", "image", "video"], tools: true, family: "other", quality: 82, speed: 72, free: false, freeNote: "Developer tier · paid" },
  { provider: "sambanova", id: "gpt-oss-120b", context: 131_072, tools: true, reasoning: true, family: "gpt", quality: 82, speed: 90, free: true, freeNote: "Free tier · 20 RPM / 20 RPD" },
  { provider: "sambanova", id: "gemma-4-31B-it", context: 131_072, input: ["text", "image"], tools: true, family: "gemma", quality: 78, speed: 78, free: true, freeNote: "Free tier · 20 RPM / 20 RPD" },

  // ── NVIDIA NIM (free trial credits) ──
  { provider: "nvidia", id: "deepseek-ai/deepseek-v4-pro", context: 1_048_576, tools: true, reasoning: true, family: "deepseek", quality: 94, speed: 58, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "moonshotai/kimi-k3", context: 1_048_576, input: ["text", "image"], tools: true, reasoning: true, family: "kimi", quality: 93, speed: 60, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "deepseek-ai/deepseek-v4.1-flash", context: 1_048_576, input: ["text", "image"], tools: true, reasoning: true, family: "deepseek", quality: 91, speed: 72, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "nvidia/nemotron-3-ultra-550b-a55b", context: 1_048_576, tools: true, reasoning: true, family: "nemotron", quality: 89, speed: 60, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "z-ai/glm-5.3", context: 1_048_576, tools: true, reasoning: true, family: "glm", quality: 88, speed: 64, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "minimaxai/minimax-m2.7", context: 196_608, tools: true, reasoning: true, family: "other", quality: 85, speed: 70, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "qwen/qwen3-next-80b-a3b-instruct", context: 262_144, tools: true, family: "qwen", quality: 84, speed: 84, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "openai/gpt-oss-120b", context: 131_072, tools: true, reasoning: true, family: "gpt", quality: 84, speed: 80, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "nvidia/nemotron-3.5-lightning-30b-a3b", context: 1_048_576, tools: true, family: "nemotron", quality: 74, speed: 94, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "moonshotai/kimi-k3.1-pro", context: 1_048_576, input: ["text", "image"], tools: true, reasoning: true, family: "kimi", quality: 94, speed: 58, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "mistralai/mistral-large-4-1t-a52b", context: 1_048_576, tools: true, reasoning: true, family: "mistral", quality: 92, speed: 62, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "nvidia/nemotron-3.5-super-vl-120b-a12b", context: 1_048_576, input: ["text", "image", "video"], tools: true, reasoning: true, family: "nemotron", quality: 87, speed: 66, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "minimaxai/minimax-m3.1-flash", context: 1_048_576, input: ["text", "image", "video"], tools: true, family: "other", quality: 85, speed: 72, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "z-ai/glm-5.3-flash", context: 1_048_576, tools: true, family: "glm", quality: 83, speed: 80, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "stepfun-ai/step-5-preview", context: 262_144, tools: true, family: "other", quality: 81, speed: 74, free: true, freeNote: "Free trial credits · preview" },
  { provider: "nvidia", id: "thinkingmachines/inkling-2-small", context: 262_144, tools: true, reasoning: true, family: "other", quality: 78, speed: 78, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "nvidia/nemotron-3.5-bolt-e4b", context: 1_048_576, tools: true, family: "nemotron", quality: 74, speed: 90, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", context: 262_144, input: ["text", "image", "audio", "video"], tools: true, reasoning: true, family: "nemotron", quality: 73, speed: 86, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "google/gemma-3-12b-it", context: 131_072, input: ["text", "image"], family: "gemma", quality: 70, speed: 80, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "google/gemma-3-4b-it", context: 131_072, input: ["text", "image"], family: "gemma", quality: 62, speed: 88, free: true, freeNote: "Free trial credits · rate limited" },
  { provider: "nvidia", id: "poolside/laguna-xs-2.1", context: 131_072, tools: true, family: "other", quality: 74, speed: 82, free: true, freeNote: "Free trial credits · rate limited" },

  // ── Paid providers (clearly marked in UI) ──
  { provider: "openai", id: "gpt-5", context: 400_000, maxOutput: 128_000, input: ["text", "image", "file", "audio"], tools: true, reasoning: true, family: "gpt", quality: 94, speed: 60 },
  { provider: "openai", id: "gpt-4o-mini", context: 128_000, input: ["text", "image"], tools: true, family: "gpt", quality: 78, speed: 89 },
  { provider: "anthropic", id: "claude-sonnet-4-5", context: 200_000, maxOutput: 32_000, input: ["text", "image"], tools: true, reasoning: true, family: "claude", quality: 91, speed: 72 },
  { provider: "anthropic", id: "claude-haiku-4-5", context: 200_000, maxOutput: 32_000, input: ["text", "image"], tools: true, family: "claude", quality: 82, speed: 90 },
  { provider: "anthropic", id: "claude-opus-4-5", context: 200_000, maxOutput: 32_000, input: ["text", "image"], tools: true, reasoning: true, family: "claude", quality: 95, speed: 54 },
  { provider: "xai", id: "grok-4", context: 256_000, input: ["text", "image"], tools: true, reasoning: true, family: "grok", quality: 90, speed: 68 },
  { provider: "xai", id: "grok-3-mini", context: 131_072, input: ["text"], tools: true, reasoning: true, family: "grok", quality: 77, speed: 88 },
];

const PROVIDER_QUALITY: Record<ProviderId, { quality: number; speed: number }> = {
  openrouter: { quality: 68, speed: 74 },
  gemini: { quality: 80, speed: 80 },
  groq: { quality: 72, speed: 97 },
  cerebras: { quality: 72, speed: 97 },
  mistral: { quality: 68, speed: 86 },
  github: { quality: 72, speed: 80 },
  sambanova: { quality: 76, speed: 82 },
  nvidia: { quality: 78, speed: 76 },
  ollama: { quality: 62, speed: 76 },
  openai: { quality: 84, speed: 76 },
  anthropic: { quality: 84, speed: 74 },
  xai: { quality: 82, speed: 76 },
};

export function detectFamily(id: string, name = ""): ModelFamily {
  const hay = `${id} ${name}`.toLowerCase();
  if (/claude|anthropic/.test(hay)) return "claude";
  if (/\bgpt|openai|muse-ember|\bo[1-9]\b/.test(hay)) return "gpt";
  if (/grok|xai/.test(hay)) return "grok";
  if (/gemini/.test(hay)) return "gemini";
  if (/gemma/.test(hay)) return "gemma";
  if (/qwen|qwq/.test(hay)) return "qwen";
  if (/deepseek/.test(hay)) return "deepseek";
  if (/kimi|moonshot/.test(hay)) return "kimi";
  if (/llama|meta-llama/.test(hay)) return "llama";
  if (/glm|z-ai/.test(hay)) return "glm";
  if (/mistral|magistral|mixtral|codestral|devstral/.test(hay)) return "mistral";
  if (/nemotron|nvidia/.test(hay)) return "nemotron";
  if (/hermes|nous/.test(hay)) return "hermes";
  return "other";
}

function familyScore(family: ModelFamily, id: string, provider: ProviderId) {
  const base = PROVIDER_QUALITY[provider];
  const heat: Record<ModelFamily, number> = {
    gemini: 6, gemma: -4, gpt: 6, claude: 8, grok: 6, qwen: 4, deepseek: 4, kimi: 4,
    llama: 0, glm: 2, mistral: -2, nemotron: -2, hermes: -6, other: 0,
  };
  let quality = base.quality + heat[family];
  let speed = base.speed;
  const h = id.toLowerCase();
  if (/\b(550b|671b|405b|235b|480b|1t)\b/.test(h)) quality += 7;
  else if (/\b(120b|70b|72b|80b|90b)\b/.test(h)) quality += 3;
  else if (/\b(30b|31b|32b|27b|26b|24b|20b|17b)\b/.test(h)) quality += 0;
  else if (/\b(7b|8b|4b|3b|1\.7b|1b)\b/.test(h)) { quality -= 8; speed += 10; }
  if (/ultra|opus|pro(?!mpt)|max|thinking|reason/.test(h)) quality += 2;
  if (/flash|mini|nano|lightning|fast|instant|haiku|a4b|a3b|a1b/.test(h)) { speed += 8; quality -= 3; }
  if (/:free$/.test(h)) quality -= 1;
  return {
    quality: Math.max(30, Math.min(99, Math.round(quality))),
    speed: Math.max(30, Math.min(99, Math.round(speed))),
  };
}

function seedToModel(seed: Seed): ModelDef {
  const key = `${seed.provider}:${seed.id}`;
  return {
    key,
    provider: seed.provider,
    id: seed.id,
    name: seed.name ?? prettyName(seed.id),
    family: seed.family,
    contextWindow: seed.context,
    maxOutput: seed.maxOutput ?? Math.min(16_384, Math.round(seed.context / 8)),
    input: seed.input ?? ["text"],
    tools: seed.tools ?? false,
    reasoning: seed.reasoning ?? false,
    free: seed.free ?? PROVIDERS[seed.provider].freeTier,
    freeNote: seed.freeNote ?? (PROVIDERS[seed.provider].freeTier ? "Free tier" : "Paid API"),
    quality: seed.quality,
    speed: seed.speed,
    source: "curated",
  };
}

export function prettyName(id: string): string {
  const cleaned = id
    .replace(/:free$/i, "")
    .replace(/^[^/]+\//, "")
    .replace(/[-_]/g, " ")
    .replace(/\b(instruct|it|chat|latest|preview|versatile)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return title(cleaned);
}

function title(value: string): string {
  return value
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(Gpt|Ai|Glm|Lfm|Vl|Oss|Moe|Coder|Math|R1)\b/g, (m) => m.toUpperCase())
    .replace(/\bDeepseek\b/g, "DeepSeek")
    .replace(/\bMinimax\b/g, "MiniMax")
    .replace(/\b(\d+(?:\.\d+)?)b\b/gi, (_, n: string) => `${n}B`)
    .replace(/\b(\d+(?:\.\d+)?)t\b/gi, (_, n: string) => `${n}T`)
    .replace(/\b([a-z])(\d+(?:\.\d+)?)b\b/gi, (_, p: string, n: string) => `${p.toUpperCase()}${n}B`);
}

const FREE_NOTES: Partial<Record<ProviderId, string>> = {
  openrouter: "Free · shared daily quota",
  gemini: "Free tier · rate limited",
  groq: "Free tier · ~30 RPM",
  cerebras: "Free trial · rate limited",
  mistral: "Free experiment tier",
  github: "Free tier · ~15 RPM",
  sambanova: "Free tier · 20 RPM / 20 RPD",
  nvidia: "Free trial credits · rate limited",
  ollama: "Local · no limits",
};

const PAID_PROVIDERS = new Set<ProviderId>(["openai", "anthropic", "xai"]);

/**
 * Model catalogues are inconsistent: OpenRouter exposes per-token pricing,
 * SambaNova only grants free quota on some models, and most free-tier
 * providers don't annotate free models at all. Trust explicit signals first,
 * then fall back to each provider's free-tier policy.
 */
function isFreeModel(provider: ProviderId, found: DiscoveredModel): boolean {
  if (PAID_PROVIDERS.has(provider)) return false;
  if (provider === "openrouter") return found.free;
  // SambaNova's free tier only covers gpt-oss-120b and gemma-4-31B-it.
  if (provider === "sambanova") return /gpt-oss|gemma/i.test(found.id);
  return true;
}

function enrich(found: DiscoveredModel, provider: ProviderId): ModelDef {
  const family = detectFamily(found.id, found.name);
  const seed = SEEDS.find((s) => s.provider === provider && s.id === found.id);
  const score = familyScore(family, found.id, provider);
  const free = isFreeModel(provider, found);
  // Live metadata wins when it has detail, but many catalogues omit context,
  // modalities and capabilities. Curated seeds fill those gaps.
  const input = (found.input?.length ?? 0) > 1 ? found.input! : seed?.input ?? found.input ?? ["text"];
  const liveName = found.name?.trim();
  const displayName = liveName && liveName !== found.id && !liveName.includes("/") ? liveName : prettyName(found.id);
  return {
    key: `${provider}:${found.id}`,
    provider,
    id: found.id,
    name: seed?.name ?? displayName,
    family: seed?.family ?? family,
    contextWindow: Math.max(2_048, found.contextWindow || seed?.context || 131_072),
    maxOutput: found.maxOutput ?? seed?.maxOutput ?? 16_384,
    input,
    tools: found.tools || seed?.tools || false,
    reasoning: found.reasoning || seed?.reasoning || /reason|think/i.test(found.id),
    free,
    freeNote: free
      ? seed?.freeNote ?? FREE_NOTES[provider] ?? found.freeNote ?? "Free tier · limits apply"
      : "Paid API · requires credits",
    quality: found.quality ?? seed?.quality ?? score.quality,
    speed: seed?.speed ?? score.speed,
    source: "discovered",
    createdAt: found.createdAt,
  };
}

const NON_CHAT =
  /embed|whisper|tts|dall-e|moderation|rerank|transcri|stable-diffusion|flux|sdxl|speech|realtime|image-generation|lyria|veo|imagen|guard|ocr|detector|calibration|safety|pii|gliner|nvclip|retriever|translat|starcoder|decider|classif/i;

function isChatModel(id: string, provider: ProviderId): boolean {
  if (provider === "openrouter") return true;
  return !NON_CHAT.test(id);
}

class Registry {
  private cache: Cache = {};
  private refreshing = new Set<ProviderId>();
  private inflight = new Map<ProviderId, Promise<{ ok: boolean; count: number; error?: string }>>();
  private listeners = new Set<() => void>();
  private lastRefresh = 0;

  constructor() {
    try {
      if (fs.existsSync(CACHE_FILE)) {
        this.cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as Cache;
      }
    } catch {
      this.cache = {};
    }
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private persist(): void {
    try {
      fs.mkdirSync(config.dataDir, { recursive: true });
      fs.writeFileSync(CACHE_FILE, JSON.stringify(this.cache));
    } catch {
      /* best effort */
    }
  }

  models(): ModelDef[] {
    const byKey = new Map<string, ModelDef>();
    for (const seed of SEEDS) byKey.set(`${seed.provider}:${seed.id}`, seedToModel(seed));
    for (const [provider, entry] of Object.entries(this.cache) as Array<[ProviderId, CacheEntry]>) {
      if (!entry?.models?.length) continue;
      // Live ids replace the seeds for this provider, but keep the seeds when
      // discovery returned a suspiciously small catalogue (pagination, gating or
      // a partial outage). Three or more live models is treated as authoritative.
      // NVIDIA's public list omits several models it still serves, so merge there.
      const liveIsComplete = entry.models.length >= 3 && provider !== "nvidia";
      if (liveIsComplete) {
        for (const seed of SEEDS.filter((s) => s.provider === provider)) {
          if (!entry.models.some((m) => m.id === seed.id)) byKey.delete(`${provider}:${seed.id}`);
        }
      }
      for (const found of entry.models) {
        if (found.id === "openrouter/free") continue;
        // The product is free-first: don't flood the picker with hundreds of
        // paid OpenRouter endpoints or non-chat models from provider catalogues.
        if (provider === "openrouter" && !found.free) continue;
        if (!isChatModel(found.id, provider)) continue;
        byKey.set(`${provider}:${found.id}`, enrich(found, provider));
      }
    }
    const list = [...byKey.values()];
    list.sort((a, b) => {
      if (a.free !== b.free) return a.free ? -1 : 1;
      return b.quality - a.quality || a.name.localeCompare(b.name);
    });
    return list;
  }

  get(key: string): ModelDef | undefined {
    return this.models().find((m) => m.key === key);
  }

  /** Can we actually talk to this provider right now? */
  isUsable(provider: ProviderId): boolean {
    if (provider === "ollama") return Boolean(this.cache.ollama?.models?.length);
    return Boolean(store.getKey(provider));
  }

  cachedAt(provider: ProviderId): number | undefined {
    return this.cache[provider]?.fetchedAt;
  }

  /** Best free model among providers we can actually talk to right now. */
  pickDefault(): ModelDef {
    const models = this.models();
    const usable = models.filter((m) => m.free && this.isUsable(m.provider));
    return usable.sort((a, b) => b.quality - a.quality)[0] ?? models.find((m) => m.free) ?? models[0];
  }

  async refreshProvider(provider: ProviderId, force = false): Promise<{ ok: boolean; count: number; error?: string }> {
    const entry = this.cache[provider];
    if (!force && entry && Date.now() - entry.fetchedAt < TTL_MS) {
      return { ok: true, count: entry.models.length };
    }
    const running = this.inflight.get(provider);
    if (running) return running;
    const def = PROVIDERS[provider];
    const key = store.getKey(provider);
    if (!key && provider !== "ollama") return { ok: false, count: entry?.models.length ?? 0, error: "no key" };
    this.refreshing.add(provider);
    const task = (async () => {
      try {
        const found = await adapterFor(provider).listModels(key?.value ?? "", def.baseUrl);
        if (found.length) {
          this.cache[provider] = { fetchedAt: Date.now(), models: found };
          this.persist();
          this.emit();
        }
        return { ok: true, count: found.length };
      } catch (error) {
        return { ok: false, count: entry?.models.length ?? 0, error: (error as Error).message };
      } finally {
        this.refreshing.delete(provider);
        this.inflight.delete(provider);
      }
    })();
    this.inflight.set(provider, task);
    return task;
  }

  async refreshAll(force = false): Promise<void> {
    if (!force && Date.now() - this.lastRefresh < 60_000) return;
    this.lastRefresh = Date.now();
    const providers = Object.keys(PROVIDERS) as ProviderId[];
    await Promise.allSettled(providers.map((provider) => this.refreshProvider(provider, force)));
  }
}

export const registry = new Registry();

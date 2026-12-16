import type { Adapter } from "./base.js";
import { openAiCompatible } from "./openai.js";
import { geminiNative } from "./gemini.js";
import { anthropicNative } from "./anthropic.js";
import { ollama } from "./ollama.js";
import { PROVIDERS } from "./base.js";

export { PROVIDERS } from "./base.js";
export type {
  Adapter,
  ChatRequest,
  ChatResult,
  ChatTurn,
  DiscoveredModel,
  ToolCall,
  ToolSpec,
  Usage,
} from "./base.js";
export { ProviderError, extractLimitIntel, parseDuration, windowFor } from "./base.js";

/** Pick the wire protocol for a provider. */
export function adapterFor(provider: keyof typeof PROVIDERS): Adapter {
  switch (PROVIDERS[provider].kind) {
    case "gemini":
      return geminiNative;
    case "anthropic":
      return anthropicNative;
    case "ollama":
      return ollama;
    default:
      return openAiCompatible;
  }
}

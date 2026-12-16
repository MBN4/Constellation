import { store } from "./store.js";
import { registry } from "./registry.js";
import { contextUsage } from "./context.js";
import { checkModel, latestLimit } from "./limits.js";
import type { Conversation, ModelDef } from "./types.js";

export interface Recommendation {
  model: ModelDef;
  score: number;
  reasons: string[];
  available: boolean;
  /** Epoch ms when a currently limited model becomes usable again. */
  availableAt?: number;
  contextFit: {
    needed: number;
    window: number;
    fits: boolean;
  };
  budget: ReturnType<typeof checkModel>["budget"];
}

function scoreModel(
  model: ModelDef,
  ctx: {
    needed: number;
    current?: ModelDef;
    convo: Conversation;
  },
): { score: number; reasons: string[]; blocked: boolean; availableAt?: number } {
  const reasons: string[] = [];
  let score = model.quality * 0.6 + model.speed * 0.2;

  const limit = latestLimit(model);
  const blocked = Boolean(limit && !limit.soft);
  if (limit) {
    score -= blocked ? 45 : 8;
    if (limit.soft) reasons.push(`Soft limit — ${limit.window === "day" ? "daily quota likely spent" : "throttled"}`);
  } else {
    score += 10;
    reasons.push("No cooldown");
  }

  const fits = model.contextWindow >= ctx.needed * 1.02;
  if (fits) {
    score += 6 + Math.min(12, (model.contextWindow / Math.max(1, ctx.needed)) * 0.6);
  } else {
    score -= 60;
  }

  if (model.free) {
    score += 12;
    reasons.push("Free");
  } else {
    reasons.push("Paid API");
  }

  if (ctx.current) {
    if (model.provider !== ctx.current.provider) {
      score += 4;
      reasons.push("Different provider — fresh quota");
    }
    if (model.family === ctx.current.family) {
      score += 3;
      reasons.push("Same model family");
    }
  }

  const usage = checkModel(model);
  if (usage.budget?.requestsPerDay) {
    const left = usage.budget.requestsPerDay - usage.requestsToday;
    if (left <= 2) {
      score -= 10;
      reasons.push(`Only ${Math.max(0, left)} request(s) left today`);
    } else if (left > 10) {
      reasons.push(`${left} requests left today`);
    }
  }

  if (model.contextWindow >= 200_000) reasons.push(`${Math.round(model.contextWindow / 1000)}k context`);
  if (model.reasoning) reasons.push("Reasoning");
  if (model.tools) reasons.push("Tools");
  if (model.speed >= 90) reasons.push("Very fast");
  else if (model.quality >= 88) reasons.push("Top quality");

  const health = store.ledger.health[model.provider];
  if (health && !health.ok && Date.now() - health.at < 10 * 60_000) {
    score -= 18;
    reasons.push("Provider had a recent error");
  }

  if (limit?.resetAt) return { score, reasons: [...new Set(reasons)].slice(0, 5), blocked, availableAt: limit.resetAt };
  return { score, reasons: [...new Set(reasons)].slice(0, 5), blocked };
}

/** Rank every usable model for continuing this thread right now. */
export function recommend(
  convo: Conversation,
  opts: {
    current?: ModelDef;
    neededTokens?: number;
    limit?: number;
    allowPaid?: boolean;
    mustFit?: boolean;
  } = {},
): Recommendation[] {
  const needed = opts.neededTokens ?? (opts.current ? contextUsage(convo, opts.current).tokens + 2_000 : 4_000);
  const mustFit = opts.mustFit ?? true;
  const models = registry.models();
  const recs: Recommendation[] = [];

  for (const model of models) {
    if (opts.current && model.key === opts.current.key) continue;
    const key = store.getKey(model.provider);
    if (!key && model.provider !== "ollama") continue;
    if (!model.free && !opts.allowPaid) continue;
    if (mustFit && model.contextWindow < needed) continue;

    const { score, reasons, blocked, availableAt } = scoreModel(model, {
      needed,
      current: opts.current,
      convo,
    });
    if (blocked) continue;
    recs.push({
      model,
      score: Math.round(score * 10) / 10,
      reasons,
      available: !blocked,
      availableAt,
      contextFit: {
        needed,
        window: model.contextWindow,
        fits: model.contextWindow >= needed,
      },
      budget: checkModel(model).budget,
    });
  }

  recs.sort((a, b) => b.score - a.score);
  return recs.slice(0, opts.limit ?? 6);
}

/** Models that are cooling down, soonest first — used by the limit panel. */
export function cooldowns(): Array<{
  key: string;
  provider: string;
  model: string;
  resetAt: number;
  window: string;
  reason: string;
  message: string;
  soft: boolean;
  accountWide: boolean;
  alternative?: { modelKey: string; name: string; score: number };
}> {
  const now = Date.now();
  const limits = Object.values(store.ledger.limits).filter((entry) => entry.resetAt > now);
  const fallback = registry.models().filter((m) => m.free && registry.isUsable(m.provider));
  return limits
    .sort((a, b) => a.resetAt - b.resetAt)
    .map((entry) => {
      const model = registry.get(entry.key);
      const alternative = fallback
        .filter((m) => !latestLimit(m))
        .sort((a, b) => b.quality - a.quality)[0];
      return {
        key: entry.key,
        provider: entry.provider,
        model: entry.model,
        resetAt: entry.resetAt,
        window: entry.window,
        reason: entry.reason,
        message: entry.message,
        soft: Boolean(entry.soft),
        accountWide: Boolean(entry.accountWide),
        alternative: alternative
          ? { modelKey: alternative.key, name: alternative.name, score: alternative.quality }
          : undefined,
        ...(model ? {} : {}),
      };
    });
}

export function bestAvailableFor(
  convo: Conversation,
  current: ModelDef,
  neededTokens: number,
): { model: ModelDef; recommendation: Recommendation } | null {
  const recs = recommend(convo, { current, neededTokens, mustFit: true, limit: 1 });
  if (!recs.length) return null;
  return { model: recs[0].model, recommendation: recs[0] };
}

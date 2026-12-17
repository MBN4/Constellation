import type { Request, Response } from "express";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { PROVIDERS } from "./providers/index.js";
import { recentEvents, recentLimits, usageSnapshot } from "./limits.js";
import type { ProviderId, UsageCounter } from "./types.js";

/**
 * Observability snapshot: provider health, today's usage, active cooldowns and
 * the recent event ring — everything the app knows about recent calls, local
 * only and without any prompt content.
 */
export function handleLedger(req: Request, res: Response): void {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 80));
  const usage = usageSnapshot();
  const now = Date.now();

  const providers = Object.values(PROVIDERS).map((provider) => {
    const id = provider.id as ProviderId;
    const health = store.ledger.health[id] ?? null;
    const models = registry.models().filter((model) => model.provider === id);
    return {
      id,
      name: provider.name,
      configured: Boolean(store.getKey(id)),
      usable: registry.isUsable(id),
      modelCount: models.length,
      freeModels: models.filter((model) => model.free).length,
      health,
    };
  });

  const totals = usage.reduce(
    (sum, counter: UsageCounter) => {
      sum.requestsToday += counter.requestsToday;
      sum.tokensToday += counter.tokensToday;
      sum.activeScopes += counter.requestsToday > 0 ? 1 : 0;
      return sum;
    },
    { requestsToday: 0, tokensToday: 0, activeScopes: 0 },
  );

  res.json({
    now,
    providers,
    totals: { ...totals, events: store.ledger.events?.length ?? 0 },
    events: recentEvents(limit),
    limits: recentLimits(),
    usage: usage.filter((counter) => counter.requestsToday > 0 || counter.tokensToday > 0),
  });
}

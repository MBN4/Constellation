import { Router, type Request, type Response } from "express";
import crypto from "node:crypto";
import path from "node:path";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { PROVIDERS, adapterFor } from "./providers/index.js";
import { budgetSnapshot, clearLimit, recentLimits, usageSnapshot, latestLimit, checkModel } from "./limits.js";
import { recommend } from "./router.js";
import { autoTitle, contextUsage, compactConversation, shouldCompact } from "./context.js";
import { handleChat } from "./chat.js";
import { handlePlayground } from "./playground.js";
import { handleBuild } from "./builder.js";
import { exportBuild, forkConversation, shareConversation } from "./extras.js";
import type { AppSettings, ProviderId } from "./types.js";
import { TradingBot, BotConfig, TradeDirection } from "./trading/trading.js";

// Type declaration for global trading bot (for TypeScript compatibility)
declare global {
  var tradingBot: TradingBot | undefined;
}

export const api = Router();

function providerList() {
  const keyStates = store.keyStates();
  return Object.values(PROVIDERS).map((def) => {
    const keyState = keyStates.find((k) => k.provider === def.id);
    return {
      ...def,
      baseUrl: def.baseUrl,
      configured: def.id === "ollama" ? Boolean(registry.cachedAt("ollama")) : Boolean(keyState?.configured),
      usable: registry.isUsable(def.id),
      keySource: keyState?.source ?? null,
      keyHint: keyState?.hint,
      modelsCachedAt: registry.cachedAt(def.id) ?? null,
      health: store.ledger.health[def.id] ?? null,
    };
  });
}

function modelPayload() {
  const models = registry.models();
  return models.map((model) => {
    const budget = budgetSnapshot(model);
    const limit = latestLimit(model);
    const usage = modelStatus(model.key);
    return {
      ...model,
      limit,
      budget,
      status: limit ? (limit.soft ? "throttled" : "limited") : usage ?? "ready",
    };
  });
}

function modelStatus(key: string): "ready" | "unconfigured" {
  const model = registry.get(key);
  if (!model) return "unconfigured";
  return registry.isUsable(model.provider) ? "ready" : "unconfigured";
}

api.get("/health", (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), now: Date.now() });
});

api.get("/bootstrap", (req, res) => {
  const defaultModel = registry.get(store.settings.defaultModelKey ?? "") ?? registry.pickDefault();
  res.json({
    now: Date.now(),
    settings: { ...store.settings, defaultModelKey: defaultModel?.key ?? null },
    providers: providerList(),
    models: modelPayload(),
    limits: recentLimits(),
    usage: usageSnapshot(),
    conversations: store.listConversations().map((convo) => ({
      id: convo.id,
      title: convo.title,
      createdAt: convo.createdAt,
      updatedAt: convo.updatedAt,
      modelKey: convo.modelKey,
      messageCount: convo.messages.length,
      preview: convo.messages.find((m) => m.role === "user")?.content?.slice(0, 120) ?? "",
      brief: Boolean(convo.brief),
      parentId: convo.parentId ?? null,
    })),
    keys: store.keyStates(),
    toolsEnabled: store.settings.toolsEnabled,
  });
});

api.get("/models", (_req, res) => {
  res.json({ models: modelPayload(), limits: recentLimits(), now: Date.now() });
});

api.post("/models/refresh", async (req, res) => {
  const provider = req.body?.provider as ProviderId | undefined;
  if (provider && PROVIDERS[provider]) {
    const result = await registry.refreshProvider(provider, true);
    res.json(result);
    return;
  }
  await registry.refreshAll(true);
  res.json({ ok: true, providers: Object.keys(PROVIDERS).length });
});

api.get("/recommend", (req, res) => {
  const convo = store.getConversation(String(req.query.conversationId ?? ""));
  const model = registry.get(String(req.query.modelKey ?? convo?.modelKey ?? ""));
  const needed =
    convo && model ? contextUsage(convo, model).tokens + 1_500 : Number(req.query.needed) || 4_000;
  if (!convo || !model) {
    res.json({ recommendations: [] });
    return;
  }
  res.json({
    recommendations: recommend(convo, {
      current: model,
      neededTokens: needed,
      allowPaid: req.query.allowPaid === "1",
      limit: 6,
    }),
    context: contextUsage(convo, model),
    now: Date.now(),
  });
});

api.get("/limits", (_req, res) => {
  res.json({ limits: recentLimits(), usage: usageSnapshot(), now: Date.now() });
});

api.delete("/limits/:key", (req, res) => {
  res.json({ cleared: clearLimit(decodeURIComponent(req.params.key)) });
});

api.get("/conversations", (_req, res) => {
  res.json({
    conversations: store.listConversations().map((convo) => ({
      id: convo.id,
      title: convo.title,
      createdAt: convo.createdAt,
      updatedAt: convo.updatedAt,
      modelKey: convo.modelKey,
      messageCount: convo.messages.length,
      preview: convo.messages.find((m) => m.role === "user")?.content?.slice(0, 120) ?? "",
      brief: Boolean(convo.brief),
      parentId: convo.parentId ?? null,
    })),
  });
});

api.post("/conversations", (req, res) => {
  const model = registry.get(String(req.body?.modelKey ?? "")) ?? registry.pickDefault();
  if (!model) {
    res.status(503).json({ error: "No models available" });
    return;
  }
  res.json({ conversation: store.createConversation(model.key) });
});

api.get("/conversations/:id", (req, res) => {
  const convo = store.getConversation(req.params.id);
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const model = registry.get(convo.modelKey) ?? registry.pickDefault();
  res.json({
    conversation: convo,
    context: model ? contextUsage(convo, model) : null,
    limit: model ? latestLimit(model) : null,
    recommendation: model
      ? recommend(convo, { current: model, neededTokens: contextUsage(convo, model).tokens + 1_500, limit: 3 })
      : [],
    now: Date.now(),
  });
});

api.patch("/conversations/:id", (req, res) => {
  const patch: Record<string, unknown> = {};
  if (typeof req.body?.title === "string") patch.title = req.body.title.slice(0, 120);
  if (typeof req.body?.autoRoute === "boolean") patch.autoRoute = req.body.autoRoute;
  if (typeof req.body?.modelKey === "string" && registry.get(req.body.modelKey)) {
    patch.modelKey = req.body.modelKey;
  }
  const convo = store.updateConversation(req.params.id, patch);
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  res.json({ conversation: convo });
});

api.delete("/conversations/:id", (req, res) => {
  res.json({ deleted: store.deleteConversation(req.params.id) });
});

api.post("/conversations/:id/compact", async (req, res) => {
  const convo = store.getConversation(req.params.id);
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const model = registry.get(convo.modelKey) ?? registry.pickDefault();
  if (!model) {
    res.status(503).json({ error: "No models available" });
    return;
  }
  const controller = new AbortController();
  req.on("close", () => controller.abort());
  const result = await compactConversation(convo, model, controller.signal);
  if (!result.ok) {
    res.status(400).json({ error: result.note ?? "Nothing to compact" });
    return;
  }
  store.updateConversation(convo.id, {
    brief: result.brief,
    compactedUpTo: result.compactedUpTo,
  });
  res.json({
    conversation: store.getConversation(convo.id),
    context: contextUsage(convo, model),
    note: result.note,
  });
});

api.post("/conversations/:id/clear-context", (req, res) => {
  const convo = store.updateConversation(req.params.id, { brief: undefined, compactedUpTo: undefined });
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  res.json({ conversation: convo });
});

/** Playground / Builder write-back: fold a considered answer into the thread. */
api.post("/conversations/:id/messages", (req, res) => {
  const convo = store.getConversation(req.params.id);
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const role = req.body?.role === "assistant" ? "assistant" : req.body?.role === "system" ? "system" : "user";
  const content = String(req.body?.content ?? "").slice(0, 160_000);
  if (!content.trim()) {
    res.status(400).json({ error: "content is required" });
    return;
  }
  const requestedKey = typeof req.body?.modelKey === "string" ? req.body.modelKey : undefined;
  const modelKey = requestedKey && registry.get(requestedKey) ? requestedKey : convo.modelKey;
  convo.messages.push({
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: Date.now(),
    modelKey: role === "assistant" ? modelKey : undefined,
  });
  if (!convo.title || convo.title === "Untitled thread") convo.title = autoTitle(content);
  if (role === "assistant") convo.modelKey = modelKey;
  store.updateConversation(convo.id, { messages: convo.messages, modelKey: convo.modelKey });
  const model = registry.get(modelKey) ?? registry.pickDefault();
  res.json({
    conversation: store.getConversation(convo.id),
    context: model ? contextUsage(convo, model) : null,
  });
});

/** Fork a thread (optionally from a single message) so two paths can be compared. */
api.post("/conversations/:id/fork", (req, res) => {
  const parent = store.getConversation(req.params.id);
  if (!parent) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const { conversation, forkPoint } = forkConversation(
    parent,
    typeof req.body?.messageId === "string" ? req.body.messageId : undefined,
  );
  store.addConversation(conversation);
  res.json({ conversation, forkPoint, parentId: parent.id });
});

/** Pin / unpin a turn so compaction never drops it. */
api.patch("/conversations/:id/messages/:messageId", (req, res) => {
  const convo = store.getConversation(req.params.id);
  const message = convo?.messages.find((m) => m.id === req.params.messageId);
  if (!convo || !message) {
    res.status(404).json({ error: "Message not found" });
    return;
  }
  message.pinned = Boolean(req.body?.pinned);
  store.updateConversation(convo.id, { messages: convo.messages });
  const model = registry.get(convo.modelKey) ?? registry.pickDefault();
  res.json({
    conversation: store.getConversation(convo.id),
    context: model ? contextUsage(convo, model) : null,
  });
});

/** Write a build to ./exports/<slug>/ so it can be opened or archived outside the app. */
api.post("/builds/export", (req, res) => {
  const html = String(req.body?.html ?? "");
  if (!html.trim()) {
    res.status(400).json({ error: "html is required" });
    return;
  }
  const name = String(req.body?.name ?? "app").slice(0, 60);
  const brief = typeof req.body?.brief === "string" ? req.body.brief.slice(0, 400) : undefined;
  try {
    const result = exportBuild(name, html, brief);
    res.json({ ...result, dir: path.relative(process.cwd(), result.dir) });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

/** Read-only snapshot of a thread, served at /share/<token>. */
api.post("/conversations/:id/share", (req, res) => {
  const convo = store.getConversation(req.params.id);
  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const { token, page } = shareConversation(convo);
  const origin = `${req.protocol}://${req.get("host")}`;
  res.json({ token, url: `${origin}${page}` });
});

api.patch("/settings", (req, res) => {
  const body = req.body as Partial<AppSettings>;
  const patch: Partial<AppSettings> = {};
  if (typeof body.autoRoute === "boolean") patch.autoRoute = body.autoRoute;
  if (typeof body.sendOnEnter === "boolean") patch.sendOnEnter = body.sendOnEnter;
  if (typeof body.reduceMotion === "boolean") patch.reduceMotion = body.reduceMotion;
  if (typeof body.showReasoning === "boolean") patch.showReasoning = body.showReasoning;
  if (typeof body.toolsEnabled === "boolean") patch.toolsEnabled = body.toolsEnabled;
  if (typeof body.compactAt === "number") patch.compactAt = Math.min(0.95, Math.max(0.45, body.compactAt));
  if (body.defaultModelKey === null) patch.defaultModelKey = null;
  else if (typeof body.defaultModelKey === "string" && registry.get(body.defaultModelKey)) {
    patch.defaultModelKey = body.defaultModelKey;
  }
  const settings = store.updateSettings(patch);
  const defaultModel = registry.get(settings.defaultModelKey ?? "") ?? registry.pickDefault();
  res.json({ settings: { ...settings, defaultModelKey: defaultModel?.key ?? null } });
});

api.put("/keys/:provider", (req, res) => {
  const provider = req.params.provider as ProviderId;
  if (!PROVIDERS[provider]) {
    res.status(404).json({ error: "Unknown provider" });
    return;
  }
  if (typeof req.body?.key !== "string") {
    res.status(400).json({ error: "key is required" });
    return;
  }
  const state = store.setKey(provider, req.body.key);
  void registry.refreshProvider(provider, true);
  res.json({ key: state, provider: providerList().find((p) => p.id === provider) });
});

api.delete("/keys/:provider", (req, res) => {
  const provider = req.params.provider as ProviderId;
  if (!PROVIDERS[provider]) {
    res.status(404).json({ error: "Unknown provider" });
    return;
  }
  res.json({ key: store.setKey(provider, ""), provider: providerList().find((p) => p.id === provider) });
});

api.post("/keys/:provider/test", async (req, res) => {
  const provider = req.params.provider as ProviderId;
  const def = PROVIDERS[provider];
  if (!def) {
    res.status(404).json({ error: "Unknown provider" });
    return;
  }
  const provided = typeof req.body?.key === "string" && req.body.key.trim();
  const key = provided ? req.body.key.trim() : store.getKey(provider)?.value;
  if (!key && provider !== "ollama") {
    res.status(400).json({ ok: false, error: "No key to test" });
    return;
  }
  const started = Date.now();
  try {
    const models = await adapterFor(provider).listModels(key ?? "", def.baseUrl);
    // Some providers publish model lists without checking credentials
    // (SambaNova documents this explicitly). Probe a fast model so "Test"
    // actually validates the key instead of only the network path.
    let probe: string | undefined;
    if (provider === "sambanova" || provider === "nvidia") {
      const candidate = registry
        .models()
        .filter((m) => m.provider === provider && m.free)
        .sort((a, b) => b.speed - a.speed)[0];
      if (candidate) {
        probe = candidate.id;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25_000);
        try {
          await adapterFor(provider).chat({
            provider,
            modelId: candidate.id,
            apiKey: key ?? "",
            baseUrl: def.baseUrl,
            messages: [{ role: "user", content: "Reply with the single word OK." }],
            signal: controller.signal,
            maxTokens: 8,
            temperature: 0,
            onDelta() {},
            onReasoning() {},
            onToolCall() {},
            onUsage() {},
            onHeaders() {},
          });
        } finally {
          clearTimeout(timer);
        }
      }
    }
    store.ledger.health[provider] = { ok: true, at: Date.now(), latencyMs: Date.now() - started };
    store.touchLedger();
    res.json({
      ok: true,
      latencyMs: Date.now() - started,
      modelCount: models.length,
      probe,
      sample: models.slice(0, 6).map((m) => m.name),
    });
  } catch (error) {
    const message = (error as Error).message;
    store.ledger.health[provider] = { ok: false, at: Date.now(), error: message.slice(0, 240) };
    store.touchLedger();
    res.status(200).json({ ok: false, error: message, latencyMs: Date.now() - started });
  }
});

api.get("/status/:key", (req, res) => {
  const key = decodeURIComponent(req.params.key);
  const model = registry.get(key);
  if (!model) {
    res.status(404).json({ error: "Unknown model" });
    return;
  }
  const budget = budgetSnapshot(model);
  res.json({
    model,
    limit: latestLimit(model),
    budget,
    check: checkModel(model),
    usable: registry.isUsable(model.provider),
    compactHint: Boolean(store.conversations.find((c) => c.id === req.query.conversationId && shouldCompact(c, model))),
    now: Date.now(),
  });
});

api.post("/chat", async (req: Request, res: Response) => {
  await handleChat(req, res);
});

/** Side-by-side comparison across models, sharing the active thread's context. */
api.post("/playground", async (req: Request, res: Response) => {
  await handlePlayground(req, res);
});

/** Single-file app generation, sharing the active thread's context. */
api.post("/build", async (req: Request, res: Response) => {
  await handleBuild(req, res);
});

// ============================================================
// Trading Bot Routes
// ============================================================

// Initialize trading bot with configuration
api.post("/trading/init", async (req: Request, res: Response) => {
  try {
    const {
      exchangeId,
      market,
      tradeDirection,
      tradeType,
      leverage,
      marginMode,
      maxPositionSize,
      stopLoss,
      takeProfit,
      riskPerTrade,
      aiStrategy,
    } = req.body;

    if (!exchangeId || !market) {
      return res.status(400).json({ error: 'exchangeId and market are required' });
    }

    const config: BotConfig = {
      exchangeId,
      market,
      tradeDirection: tradeDirection as TradeDirection || 'long',
      tradeType: tradeType || 'spot',
      ...(leverage && { leverage }),
      ...(marginMode && { marginMode }),
      ...(maxPositionSize && { maxPositionSize }),
      ...(stopLoss && { stopLoss }),
      ...(takeProfit && { takeProfit }),
      ...(riskPerTrade && { riskPerTrade }),
      aiStrategy: aiStrategy || 'trend_following',
    };

    const bot = new TradingBot(config);
    // Store bot instance (in production, use proper session management)
    global.tradingBot = bot;

    bot.start();

    res.json({
      status: 'started',
      config: {
        exchangeId,
        market,
        tradeType,
        leverage,
        tradeDirection: config.tradeDirection,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Stop the trading bot
api.post("/trading/stop", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (bot) {
      bot.stop();
      delete global.tradingBot;
      res.json({ status: 'stopped' });
    } else {
      res.status(404).json({ error: 'Trading bot not initialized' });
    }
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get current market data
api.get("/trading/market-data", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (!bot) {
      return res.status(404).json({ error: 'Trading bot not initialized' });
    }

    const ticker = await bot.exchange.fetchTicker();
    const positions = await bot.exchange.loadPositions();

    res.json({
      ticker: {
        last: ticker.last,
        bid: ticker.bid,
        ask: ticker.ask,
        high: ticker.high,
        low: ticker.low,
        percentage: ticker.percentage,
      },
      openPositions: positions.length,
      config: bot.config,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Analyze market with AI
api.get("/trading/analyze", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (!bot) {
      return res.status(404).json({ error: 'Trading bot not initialized' });
    }

    const analysis = await bot.exchange.analyzeMarket(true);
    res.json({ analysis });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Execute manual trade
api.post("/trading/execute", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (!bot) {
      return res.status(404).json({ error: 'Trading bot not initialized' });
    }

    const { side, price, amount } = req.body;
    if (!side) {
      return res.status(400).json({ error: 'side (buy/sell) is required' });
    }

    const order = await bot.exchange.executeOrder(
      side as 'buy' | 'sell',
      price ? 'limit' : 'market',
      price,
      amount
    );

    res.json({ order });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Run backtest
api.post("/trading/backtest", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (!bot) {
      return res.status(404).json({ error: 'Trading bot not initialized' });
    }
    const years: number = req.body?.years ?? 1;
    const result = await bot.runBacktest(years);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get dashboard data
api.get("/trading/dashboard", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (!bot) {
      return res.status(404).json({ error: 'Trading bot not initialized' });
    }

    const dashboardData = await bot.getDashboardData();
    res.json(dashboardData);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get open positions
api.get("/trading/positions", async (req: Request, res: Response) => {
  try {
    const bot = global.tradingBot;
    if (!bot) {
      return res.status(404).json({ error: 'Trading bot not initialized' });
    }

    const positions = await bot.exchange.loadPositions();
    res.json({ positions });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

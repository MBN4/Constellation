import path from "node:path";
import http from "node:http";
import type { NextFunction, Request, Response } from "express";
import { loadEnv, config } from "./env.js";

loadEnv();

const express = (await import("express")).default;
const { api } = await import("./routes.js");
const { store } = await import("./store.js");
const { registry } = await import("./registry.js");
const { PROVIDERS } = await import("./providers/index.js");
const { handleForge, handleForgeAnalyze } = await import("./forge.js");
const { handleTeamRun, listWorkspace } = await import("./team.js");
const { handleSearch } = await import("./search.js");
const { handleOllamaModels, handleOllamaPull, handleOllamaDelete } = await import("./ollama.js");
const { handleCouncil } = await import("./council.js");
const { handleLedger } = await import("./observability.js");
const { handleRewind, handleMergeThreads } = await import("./thread-edits.js");
const { handleCreateShare, handleRevokeShare } = await import("./share.js");
const { handleExportData, handleImportData } = await import("./data-transfer.js");
const {
  securityGate,
  handleSecurityStatus,
  handleSecuritySetup,
  handleSecurityUnlock,
  handleSecurityLock,
  handleSecurityDisable,
  handleSecurityConfig,
} = await import("./security.js");
const {
  handleGithubStatus,
  handleGithubInit,
  handleGithubRemote,
  handleGithubBranch,
  handleGithubCommit,
} = await import("./team-github.js");
const {
  handleListSnapshots,
  handleCreateSnapshot,
  handleRestoreSnapshot,
  handleDeleteSnapshot,
  handleAuditLog,
} = await import("./team-ops.js");

// Forge (reference → original implementation) and Team (local agents).
api.post("/forge/analyze", handleForgeAnalyze);
api.post("/forge", handleForge);
api.post("/team/run", handleTeamRun);
api.get("/team/workspace", (_req: Request, res: Response) => {
  res.json(listWorkspace());
});
api.get("/team/snapshots", handleListSnapshots);
api.post("/team/snapshots", handleCreateSnapshot);
api.post("/team/snapshots/:id/restore", handleRestoreSnapshot);
api.delete("/team/snapshots/:id", handleDeleteSnapshot);
api.get("/team/audit", handleAuditLog);
api.get("/team/github", handleGithubStatus);
api.post("/team/github/init", handleGithubInit);
api.post("/team/github/remote", handleGithubRemote);
api.post("/team/github/branch", handleGithubBranch);
api.post("/team/github/commit", handleGithubCommit);

// Passcode lock and API rate limiting.
api.get("/security/status", handleSecurityStatus);
api.post("/security/setup", handleSecuritySetup);
api.post("/security/unlock", handleSecurityUnlock);
api.post("/security/lock", handleSecurityLock);
api.post("/security/disable", handleSecurityDisable);
api.patch("/security/config", handleSecurityConfig);

// Provider health, usage and recent activity ledger.
api.get("/ledger", handleLedger);

// Drop a user turn (and anything after it) before resending an edited prompt.
api.post("/conversations/:id/rewind", handleRewind);
api.post("/conversations/:id/merge", handleMergeThreads);

// Backup and import library data.
api.get("/data/export", handleExportData);
api.post("/data/import", handleImportData);

// Share links with expiry and revocation.
api.post("/share", handleCreateShare);
api.delete("/share/:token", handleRevokeShare);

// Full-text search across every stored thread.
api.get("/search", handleSearch);

// Multi-model council: one judge, synthesised from parallel answers.
api.post("/council", handleCouncil);

// Local model manager: list, pull and delete Ollama models.
api.get("/ollama/models", handleOllamaModels);
api.post("/ollama/pull", handleOllamaPull);
api.post("/ollama/delete", handleOllamaDelete);

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "30mb" }));
app.use("/api", securityGate, api);

// Read-only thread snapshots created with "Copy share link".
app.get("/share/:token", async (req: Request, res: Response) => {
  const { readShare } = await import("./extras.js");
  const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
  const html = readShare(token);
  if (!html) {
    res.status(404).send("This share link no longer exists.");
    return;
  }
  res.type("html").send(html);
});

const server = http.createServer(app);

if (config.isProd) {
  const dist = path.resolve(process.cwd(), "web/dist");
  app.use(
    express.static(dist, {
      index: false,
      maxAge: "1h",
      setHeaders: (res, file) => {
        if (file.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: path.resolve(process.cwd(), "vite.config.ts"),
    server: { middlewareMode: true, hmr: { server } },
    appType: "spa",
  });
  app.use(vite.middlewares);
}

app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[server]", error);
  if (res.headersSent) return;
  res.status(500).json({ error: error.message });
});

server.listen(config.port, config.host, () => {
  const configured = Object.values(PROVIDERS).filter((p) => store.getKey(p.id));
  const free = registry.models().filter((m) => m.free).length;
  const line = "─".repeat(58);
  console.log(`\n\x1b[38;5;141m${line}\x1b[0m`);
  console.log("\x1b[1m  C O N S T E L L A T I O N\x1b[0m  \x1b[2mone thread, every model\x1b[0m");
  console.log(`\x1b[38;5;141m${line}\x1b[0m`);
  console.log(`  \x1b[36m→\x1b[0m http://localhost:${config.port}`);
  console.log(`  \x1b[2mmodels:\x1b[0m ${registry.models().length} (${free} free)   \x1b[2mdata:\x1b[0m ${config.dataDir}`);
  console.log(
    `  \x1b[2mproviders with keys:\x1b[0m ${configured.length ? configured.map((p) => p.name).join(", ") : "none — preview mode"}`,
  );
  console.log(`\x1b[38;5;141m${line}\x1b[0m\n`);

  // Discover live catalogues in the background; never block the first paint.
  registry.refreshAll().catch(() => {});
});

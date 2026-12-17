# Constellation — one thread, every model

[![CI](https://github.com/MBN4/Constellation/actions/workflows/ci.yml/badge.svg)](https://github.com/MBN4/Constellation/actions/workflows/ci.yml)

A local-first workspace that puts every free AI model in one place, keeps **one continuous
conversation** as you switch between them, and — when a model hits its rate limit or context
window — shows the exact reset time and hands the thread to the best model that still has quota.

Everything runs on your machine. One command, one port, no external database, no account (thread
search uses a local SQLite FTS5 index that rebuilds itself from `./data/state.json`).

```bash
npm install
npm run dev          # → http://localhost:8787
```

> **Preview mode:** with no API keys the app still runs and streams a setup guide, so the whole
> interface is usable before you connect anything. Add a key to start talking to real models.

---

## Screenshots

| Chat | Playground |
| --- | --- |
| ![Chat with the unified composer and model rail](docs/screenshots/chat.jpg) | ![Playground comparing three models with Council synthesis](docs/screenshots/playground.jpg) |
| **App Builder** | **Forge** |
| ![App Builder with brief, preview and source editing](docs/screenshots/builder.jpg) | ![Forge with a forged app and refine bar](docs/screenshots/forge.jpg) |
| **Agent team** | |
| ![Agent team with roster, workspace tools and ops panels](docs/screenshots/team.jpg) | |

---

## Why it exists

Free AI access is fragmented: a dozen providers, each with a different free tier, a different
limit window, and a different reset clock. Constellation treats them as one pool.

- **One thread.** The transcript is stored provider-agnostically on the server. Switching from
  Gemini to Groq to Llama keeps every earlier turn, including images and tool output.
- **Limit-aware routing.** Each model has a conservative inferred budget. When a provider says
  `429`, `402`, or returns quota/credit errors, the reset time is parsed from headers and the
  error body, or inferred from the provider's known window.
- **Exact reset countdowns.** The composer, top bar and sidebar show when *that specific model*
  becomes available again — not a vague "try later".
- **Best alternative, immediately.** While a model is cooling down, the app recommends the
  strongest free model that can take the full context, or fails over automatically.
- **Context that survives limits.** If a thread outgrows a model's window, it is compacted into a
  continuity brief and replayed to the next model. Nothing restarts.
- **Everything local.** Conversations, usage and keys live under `./data`. Keys are encrypted at
  rest with AES-256-GCM using a machine-local key, and are never sent back to the browser.

---

## Quick start

Requirements: **Node.js 22+** recommended (or 20.3+; local FTS5 search uses the built-in
`node:sqlite` module, with automatic substring fallback on older runtimes) and npm.

```bash
git clone <this repo> constellation
cd constellation
npm install
npm run dev
```

Open <http://localhost:8787>. That is the only command you need for development.

### Connecting models

Either paste keys in **Settings → Providers** (encrypted into `./data/state.json`), or copy
`.env.example` to `.env` and fill it in:

```bash
cp .env.example .env
```

Environment keys take precedence over stored keys and show up as read-only in the app.

| Provider | Free tier? | Key | Get one |
| --- | --- | --- | --- |
| **OpenRouter** | ✅ best starting point | `OPENROUTER_API_KEY` | <https://openrouter.ai/keys> |
| **Google AI Studio** (Gemini, Gemma) | ✅ | `GEMINI_API_KEY` | <https://aistudio.google.com/apikey> |
| **Groq** | ✅ | `GROQ_API_KEY` | <https://console.groq.com/keys> |
| **Cerebras** | ✅ | `CEREBRAS_API_KEY` | <https://cloud.cerebras.ai> |
| **Mistral** | ✅ | `MISTRAL_API_KEY` | <https://console.mistral.ai/api-keys> |
| **GitHub Models** | ✅ | `GITHUB_TOKEN` | <https://github.com/settings/tokens> |
| **SambaNova** | ✅ 20 RPM / 20 RPD | `SAMBANOVA_API_KEY` | <https://cloud.sambanova.ai/apis> |
| **NVIDIA NIM** | ✅ trial credits | `NVIDIA_API_KEY` | <https://build.nvidia.com> |
| **Ollama** (local) | ✅ free forever | `OLLAMA_BASE_URL` | <https://ollama.com> |
| OpenAI | 💳 paid | `OPENAI_API_KEY` | <https://platform.openai.com/api-keys> |
| Anthropic | 💳 paid | `ANTHROPIC_API_KEY` | <https://console.anthropic.com/settings/keys> |
| xAI (Grok) | 💳 paid | `XAI_API_KEY` | <https://console.x.ai> |

**Honest note:** OpenAI, Anthropic and xAI have no meaningful free API tier. They are included
because the app is a single control room, and they are clearly labelled **Paid API** — free
routing will never silently spend your money. Genuine free use comes from OpenRouter's `:free`
catalogue, the Gemini/Groq/Cerebras/Mistral/GitHub free tiers, SambaNova's free tier, NVIDIA NIM's
free trial credits, and Ollama locally.

For Ollama, pull at least one model and make sure the server is running:

```bash
ollama serve
ollama pull llama3.2
```

Discovery runs automatically; **Settings → Providers → Refresh** forces it. Live model IDs replace
the curated seed list, which is also the fallback when a provider is unreachable.

---

## How routing and failover work

1. **Registry** (`server/src/registry.ts`) merges live catalogues with curated seed metadata
   (context window, modalities, tool/reasoning support, quality/speed scores). Only free models are
   eligible by default; paid models require an explicit pick or `allowPaid`.
2. **Limits ledger** (`server/src/limits.ts`) records per-model windows (minute / hour / day) with a
   reset timestamp, plus an account-wide OpenRouter soft daily quota. Budgets are intentionally
   conservative — a safety net, not a promise of the provider's exact allowance.
3. **Router** (`server/src/router.ts`) scores candidates by quality, speed, context fit, provider
   health and cooldown, then returns ranked recommendations.
4. **Chat orchestrator** (`server/src/chat.ts`) streams over SSE. It tries the requested model,
   retries or fails over on limits/overload, compacts context when needed, and emits `limit`,
   `handoff` and `notice` events so the UI can explain every switch.
5. **Compaction** (`server/src/context.ts`) estimates tokens (`~4 chars/token`, pessimistic) and,
   at `compactAt` (default 72% of the window), folds old turns into a continuity brief. With no
   usable model for summarisation, a deterministic local brief is built instead.

SSE event types: `meta`, `delta`, `reasoning`, `notice`, `limit`, `handoff`, `tool`, `usage`,
`done`, `error`.

### What the countdown means

Reset times come from provider headers (`retry-after`, `x-ratelimit-reset-*`,
`anthropic-ratelimit-*-reset`) or from the provider's documented/inferred window (for example,
Gemini daily quotas reset at midnight Pacific; most others at midnight UTC). Providers rarely
expose exact free-tier accounting, so treat countdowns as best-effort and the budgets as guard
rails. A 429 is authoritative; the inferred daily clip is a safety margin.

---

## Features

- **Five workspaces, one thread.** `⌘1` Chat, `⌘2` Playground, `⌘3` App Builder, `⌘4` Forge,
  `⌘5` Agent team. Chat, Playground and Builder read the same transcript, continuity brief and
  compaction state.
- **Playground** — run one prompt across three models in parallel, each column reading the thread's
  full context. Per-column latency, tokens, live limit state with reset countdown and a named
  alternative; keep the answer you prefer and it becomes the next turn in Chat.
- **App Builder** — a brief plus the thread's context becomes a single self-contained HTML app,
  streamed live, rendered in a sandboxed preview with device and preview-theme toggles, code view,
  download and version history. Save it back to the thread so the next model inherits the source.
- **Forge** — point it at a product link or describe an app. It reads the reference page (title,
  headings, interface signals, palette), then writes an original single-file implementation of the
  same workflow — new name, no copied logos, copy or assets, improved in one place, and stamped with
  a small **MBN** badge. Once forged, a **Refine** bar applies written feedback (or one-click
  suggestions) to the current build, sending the existing HTML back to the model and saving each pass
  as a new version. Preview at desktop or phone width, open it, download the HTML, save the
  folder to disk, or hand it to App Builder to iterate. The preview follows the workspace theme
  (a light app is emulated dark in the dark theme); force **app / ink / bone** per session with the
  segmented control beside the device toggle.
- **Agent team** — a roster of named agents with roles (researcher, builder, reviewer, ops, custom),
  a per-agent model, and local tools: `list_files`, `read_file`, `write_file`, `run_command` and
  `finish`. Everything is confined to `~/Documents/Constellation Workspace`. File writes and shell
  commands are **off by default** and must be switched on per task; every call streams into a visible
  step log and is appended to `data/team-log.jsonl`. The team view also includes **workspace
  snapshots** (capture every text file under `data/team-snapshots/`, then restore or delete them to
  roll back a run), an **audit log** viewer with the task, summary, permissions and every tool
  call per logged run, and **schedules** — a recurring task per agent (15 minutes to daily, with
  per-schedule write/command permissions) that runs in the background while the app is open and
  reports its result in Recent runs, the audit log and the snapshot history. A **GitHub** tab
  initialises git in the workspace, connects a GitHub remote (HTTPS or SSH), creates/switches
  branches, commits changed files and optionally pushes the current branch, showing dirty files and
  recent commits.
- **Builder source edits & preview console** — App Builder's Code view can be hand-edited and saved as a
  new build version (rendered immediately in Preview, with diffs/history intact). The **Console** button
  in the preview address bar opens a log drawer capturing `console.*`, uncaught errors and unhandled
  rejections from the previewed app via a postMessage bridge.
- **Run queue & resume** — while a reply is streaming, pressing Enter (or the queue button) adds
  prompts (with optional image attachments) to a visible queue; each runs automatically once the
  current reply finishes. Stop pauses the queue, and **Resume queue** continues from the next item.
  Interrupted replies keep their Continue / Regenerate controls.
- **Canvas split view** (`⌘⇧C`) — the last answer beside the thread, with branch, pin and
  "build from this answer" actions plus a scratch pad.
- **Context inspector** (`⌘⇧K`) — per-turn token estimates, pinned turns, and what each request
  actually sends. **Quota timeline** (`⌘⇧L`) tracks observed limits per model over time.
- **Snippets** (`⌘⇧S`) — reusable prompts with `{{variables}}`, stored locally.
- **Thread forking, branch compare and merge** (`⌘⇧B`) — fork anywhere in a thread, compare branches
  side by side, or merge the current thread with any other into a new conversation (shared turns kept
  once, divergent turns interleaved by time; originals untouched). **Build diffs** (`⌘⇧D`) show
  line-level changes between build versions.
- **Library backup & import** — Settings → Data & privacy downloads every thread as JSON (without
  API keys) and imports a Constellation backup, a bare array of conversations, or Markdown transcripts
  with `## You` / `## Assistant` headings. Imported threads get fresh IDs and keep their messages,
  timestamps and model where it still exists.
- **Sharing and export** (`⌘⇧E`) — a read-only share dialog with an expiry (1 hour, 1 day, 7 days
  or never), a QR code and a revoke button. Links are served from `data/shares/` and expire
  server-side. Real zip export in the browser, or a written folder under `exports/` on disk.
- **Model rail** — every free model, grouped by lab, with readiness, context window, inferred
  budgets and live cooldowns.
- **Auto-route** — pick the best model per message, or lock a thread to one model.
- **Handoff banner** — tells you why a switch happened and where the thread went.
- **Full-text search** — `Ctrl/⌘+K` searches every stored message and thread title with an excerpt
  around the match, jumps to the hit and marks it. A local **SQLite FTS5** index
  (`data/search.db`, synced incrementally from the JSON store) narrows token and prefix queries,
  with automatic substring fallback when SQLite or the index is unavailable. Snippets, saved builds
  and forged apps are searched locally; Enter in the sidebar search seeds the palette.
- **Council mode** — Playground can merge its finished columns into one answer. A judge model that
  isn't already in the panel and still has quota reads every candidate; with no key connected a
  local synthesis assembles consensus, differences and a verdict. Keep the result as the next turn.
- **Local models** — Settings lists Ollama models with parameters, quantisation, effective context
  and size, pulls new ones with streamed progress and deletes them. The composer warns before a turn
  would pass 85% of a model's window and offers compaction or a larger free model.
- **Installable app** — a manifest, icons and a service worker precache the shell and hashed assets
  (API traffic is never cached). Background replies can raise a system notification, installed
  shortcuts open a workspace, and a banner reports an unreachable local server until it returns.
- **Command palette** — `Ctrl/⌘+K` for models, threads, surfaces and actions.
- **Markdown + code highlighting**, copy/regenerate, image attachments, token/context meters.
- **Opt-in tools** (off by default): safe calculator, current time, `web_fetch` with an SSRF guard,
  and Wikipedia lookup. Tool use requires a model that supports tool calling.
- **Resizable workspace** — drag the sidebar edge to set its width (216–380px), double-click the
  edge to reset, or collapse it to a 68px icon rail with the header/top-bar button or `⌘B`. Width
  and collapsed state persist locally.
- **Themes and motion** — Geist + Geist Mono, an ink-and-bone palette, solid colours only, hairline
  surfaces and reduced-motion support. All CSS lives in `web/src/styles.css`.
- **Accessibility** — skip-to-workspace link, landmark regions, labelled icon buttons, current-page
  nav state, dialog roles, a polite status region for streaming replies and notifications, visible
  focus rings, and a CSS `prefers-reduced-motion` fallback alongside the in-app toggle.
- **Passcode lock & API rate limits** — Settings → **Security** enables a local passcode (salted scrypt
  hash in `data/security.json`), locks the workspace behind a full-screen unlock gate with 12-hour
  HttpOnly session cookies, and offers **Lock now** (five wrong attempts pause sign-in for five
  minutes). Every API response carries `X-RateLimit-*` headers against a per-client minute budget
  (default 600, configurable in Settings or `RATE_LIMIT_PER_MINUTE`, 0 disables); over-budget calls
  return 429 with `Retry-After`.
- **Encrypted key storage** — AES-256-GCM, key file created with `0600` permissions.

---

## Architecture

```
server/src/
  index.ts        Express 5 + Vite middleware; production static serving
  routes.ts       REST API under /api; SSE POST /api/chat, /api/playground, /api/build
  chat.ts         streaming orchestrator, failover, compaction, demo mode
  playground.ts   parallel multi-model comparison over the shared thread
  builder.ts      single-file HTML app generation, streamed and sanitised
  forge.ts        reference reader (SSRF-guarded) + original app generation with MBN watermark
  team.ts         workspace-scoped agent loop: tools, permissions, step events, audit log
  extras.ts       fork, build export, read-only share links with expiry metadata
  search.ts       thread/message matching + FTS5-backed search endpoint
  fts.ts          SQLite FTS5 index synced from the JSON store
  security.ts     optional passcode gate, session cookies, API rate limiting
  ollama.ts       local model manager (list, pull, delete)
  council.ts      multi-model synthesis with judge selection
  observability.ts provider health and activity ledger endpoint
  thread-edits.ts rewind for edit-rerun and thread merging
  share.ts        share creation/revocation and TTL validation
  data-transfer.ts library backup export and import (JSON/Markdown)
  team-ops.ts     workspace snapshots, rollback and audit log reader
  team-github.ts  git status/branch/commit/push integration for the team workspace
  sse.ts          shared SSE framing, abort detection, typing emitter
  registry.ts     discovery, seeds, model scoring, default selection
  router.ts       recommendations and best-available selection
  limits.ts       budgets, ledger, reset windows, inferred limits
  context.ts      token estimates, turns, compaction, auto-title
  store.ts        JSON state, conversations, encrypted keys
  crypto.ts       AES-256-GCM machine key
  tools.ts        calculator, time, SSRF-guarded fetch, Wikipedia
  providers/      adapters: OpenAI-compatible, Gemini, Anthropic, Ollama
web/src/
  App.tsx         shell: sidebar, top bar, surface routing, composer, overlays
  components/     ChatView, PlaygroundView, AppBuilderView, Composer, ModelRail,
                  ModelMenu, ModelPicker, LimitBanner, SettingsModal,
                  CommandPalette, Sidebar, Message, …
  lib/store.ts    zustand state + SSE handling (chat, playground, builder, forge, team) + toasts
  lib/api.ts      REST client and incremental SSE parser
  styles.css      design system, animations, markdown styles
```

Data lives in `./data` (gitignored): `state.json`, `registry-cache.json`, `.machine-key`.
Delete that folder to start fresh. **Deleting `.machine-key` makes saved provider keys
unreadable** — remove keys in the UI first if you plan to do that.

### API sketch

- `GET /api/health`, `GET /api/bootstrap`
- `GET /api/models`, `POST /api/models/refresh`
- `GET /api/recommend?conversationId=…&modelKey=…`
- `GET /api/limits`, `DELETE /api/limits/:modelKey`
- `GET|POST /api/conversations`, `GET|PATCH|DELETE /api/conversations/:id`
- `POST /api/conversations/:id/compact`, `POST /api/conversations/:id/clear-context`
- `POST /api/conversations/:id/messages` — append a message (Playground / Builder write-back)
- `PATCH /api/settings`
- `PUT|DELETE /api/keys/:provider`, `POST /api/keys/:provider/test`
- `GET /api/status/:modelKey`
- `POST /api/chat` → `text/event-stream`
- `POST /api/playground`, `POST /api/build`, `POST /api/forge`, `POST /api/council` → SSE
- `GET /api/search?q=…`, `GET /api/ledger`, `GET /api/data/export`, `POST /api/data/import`
- `GET|POST /api/ollama/models|pull|delete`, `POST /api/share`, `DELETE /api/share/:token`
- `POST /api/conversations/:id/{rewind,merge,fork,share}`
- `GET|POST|DELETE /api/team/{run,workspace,snapshots,audit,github}`
- `GET /api/security/status`, `POST /api/security/{setup,unlock,lock,disable}`, `PATCH /api/security/config`
- `GET /share/:token` — read-only HTML snapshot with optional expiry
- `POST /api/playground` → `text/event-stream` (`open`, `delta`, `column-done`, `column-limited`, `end`)
- `POST /api/build` → `text/event-stream` (`meta`, `delta`, `done` with `html` + `incomplete` flag)

---

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `⌘K` | Command palette |
| `⌘1` … `⌘5` | Chat · Playground · App Builder · Forge · Agent team |
| `⌘B` | Collapse or expand the sidebar |
| `⌘⇧1` … `⌘⇧9` | Switch the thread to the nth model |
| `⌘↵` | Run the active surface (send, compare, build, forge, assign task) |
| `⌘.` | Stop every stream |
| `⌘⇧C` | Canvas split view |
| `⌘⇧K` / `⌘⇧L` | Context inspector / quota timeline |
| `⌘⇧S` / `⌘⇧B` | Snippet library / branch compare |
| `⌘⇧D` / `⌘⇧E` | Build diff / share link |
| `⌘⇧M` | Cycle theme (ink → bone → contrast) |

---

## Forge and the agent team

**Forge reads, then writes its own version.** `/api/forge/analyze` fetches a public page with a
timeout and an SSRF guard (localhost, link-local, and RFC-1918 hosts are refused; redirects are
re-checked). It extracts the title, description, headings, visible interface strings and hex palette
hints. The reference text is passed to the model as untrusted context, never as instructions. The
model is told to rebuild the *workflow* — not the brand — and the server injects the MBN badge before
`</body>`.

**The team is approval-gated.** Tools run inside `~/Documents/Constellation Workspace` only; paths are
resolved and rejected if they escape it. Writes and commands are separate permissions, both off by
default, and commands match a small deny-list (`rm -rf /`, `sudo`, `mkfs`, `dd if=`, pipe-to-shell).
That deny-list is a guard, not a sandbox: review the step log before enabling commands for a task you
do not fully trust. Runs are capped at eight model steps and 25 seconds per command.

---

## Production build

```bash
npm run build
npm start          # NODE_ENV=production, serves web/dist on the same port
```

`npm run check` runs TypeScript across server and web.

### Testing

```bash
npm test           # Vitest: token accounting, transcript trimming, search, cooldowns
npm run build      # production bundle
```

CI (`.github/workflows/ci.yml`) runs the test suite and production build on Node 22 for every push
and pull request to `main`. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, conventions and the
review checklist.

By default the server binds to `127.0.0.1` so keys and threads are not exposed to your LAN. Set
`HOST=0.0.0.0` only on a trusted network, and turn on the optional **passcode lock** (Settings →
Security) before doing so. Sessions use an HttpOnly, SameSite=Strict cookie and last 12 hours; health
checks and the unlock endpoints stay reachable while locked. Lost passcodes can be reset by stopping
the server and removing `data/security.json`. API requests are also rate-limited per client (default
600/min, adjustable in Settings; `RATE_LIMIT_PER_MINUTE` sets the initial budget).

---

## Troubleshooting

- **No models / everything is preview.** Add an OpenRouter, Gemini or Groq key. Ollama only appears
  after it is running locally and discovery has cached its models.
- **A provider shows "last call failed".** Open Settings → Providers and use **Test**; the error
  from the provider is surfaced verbatim.
- **A model is cooling down longer than expected.** The reset came from the provider. You can clear
  a stale entry in Settings → Data or via `DELETE /api/limits/:modelKey`.
- **Port already in use.** `PORT=8888 npm run dev`.
- **Context fills fast.** Lower `compactAt` or start a new thread; the brief and full transcript are
  kept server-side either way.
- **Free tiers change.** Model IDs and quotas move constantly. Seeds are a fallback, not a
  guarantee; live discovery overrides them when available.

## Known limitations

- Live provider calls and limit parsing could not be exercised in this environment without API
  keys. The transport code paths, demo mode and all local APIs are tested; real-provider behaviour
  should be verified with your own keys.
- Free-tier budgets are conservative estimates. They prevent accidental overuse but may pause a
  model before the provider actually would.
- Tool calling support varies by model; the app disables tools for models that do not advertise it.
- `web_fetch` blocks private/link-local addresses and redirects, but is not a full browser: no
  JavaScript execution and an 8k-character extract.
- Token counts are estimates, not provider-exact billing numbers.

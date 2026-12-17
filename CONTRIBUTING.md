# Contributing to Constellation

Thanks for helping improve Constellation. It is a local-first, single-process app: an Express 5 API
served on the same port as the Vite + React UI. Everything lives under `server/` and `web/`.

## Development setup

Requirements: **Node.js 22+** (recommended; SQLite FTS5 search uses the built-in `node:sqlite`
module and falls back to substring search on older runtimes) and npm.

```bash
git clone https://github.com/MBN4/Constellation.git
cd Constellation
npm install
npm run dev        # http://localhost:8787
```

With no provider keys the app runs in preview/demo mode, so most surfaces are usable without
credentials. Copy `.env.example` to `.env` if you prefer environment keys.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Express API + Vite middleware with hot reload (`tsx watch`) |
| `npm run build` | Production web bundle in `web/dist` |
| `npm start` | Production server (`NODE_ENV=production`) serving the bundle |
| `npm test` | Vitest unit tests (`server/src/**/*.test.ts`, `web/src/**/*.test.ts`) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run check` | TypeScript check across server and web |

CI (`.github/workflows/ci.yml`) runs `npm test` and `npm run build` on Node 22 for every push and
pull request to `main`. Please run both locally before opening a PR.

## Code map

- `server/src/index.ts` — mounts API modules under `/api`, applies security middleware, serves the
  production bundle. Prefer adding new REST/SSE endpoints in a focused module and mounting it here
  rather than growing `routes.ts`.
- `server/src/{chat,playground,builder,forge,team}.ts` — streaming orchestration per surface.
- `server/src/providers/` — provider adapters behind a small shared interface.
- `server/src/{context,limits,router,registry,store,crypto}.ts` — core context accounting, quota
  state, model selection, persistence and key encryption.
- `server/src/{search,fts,ollama,council,observability,thread-edits,share,data-transfer,team-ops,team-github,security}.ts`
  — feature modules mounted from `index.ts`.
- `web/src/components/` — surfaces (Chat, Playground, App Builder, Forge, Agent team), overlays and
  shared UI. Non-Chat surfaces are lazy-loaded in `App.tsx`.
- `web/src/lib/store.ts` — Zustand store, SSE event handling, queue and per-surface state.
- `web/src/lib/api.ts` — typed REST/SSE client.
- `web/src/styles.css` — Tailwind v4 theme tokens, animations and markdown styles.

## Conventions

- **UI:** solid colours only — no CSS gradients. Keep the ink-and-bone palette and five surfaces
  (`chat`, `playground`, `builder`, `forge`, `team`) consistent. Prefer existing tokens and
  components over new one-off styles.
- **Persistence:** server state lives under `./data` (gitignored). Device-local preferences
  (notifications, snippets, builds, schedules, forge history) stay in `localStorage`; shared/server
  settings belong in the API. Never commit `data/`, `.env`, keys or build output.
- **Secrets:** provider keys are encrypted at rest and never returned to the browser. New settings
  or backup/export code must not include raw keys.
- **Validation:** server handlers validate inputs and clamp sizes; path access in the Agent team
  must stay inside the workspace root. New endpoints should return JSON errors with an appropriate
  HTTP status.
- **Tests:** pure helpers and handlers with isolated logic should get Vitest coverage
  (`server/src/*.test.ts` or `web/src/lib/*.test.ts`). Keep tests fast and deterministic — no real
  network calls.
- **TypeScript:** avoid `any` in new code; keep shared API types in `web/src/lib/types.ts` aligned
  with server responses.
- **Accessibility:** label icon-only buttons, use semantic landmarks, keep visible focus rings and
  honour reduced motion.

## Pull requests

1. Branch from `main` and keep each PR focused on one coherent change.
2. Add or update tests and README notes when behaviour changes.
3. Run `npm test` and `npm run build` (and `npm run check` if the tree is clean).
4. Describe the user-visible change, how you verified it, and any caveats (for example, flows that
   need provider keys or local Ollama).

## Reporting issues

Include your Node version, the surface involved, steps to reproduce, and any relevant server log
lines (redact keys, prompts you want private, and file paths you would rather not share).

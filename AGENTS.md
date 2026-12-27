# AGENTS.md

Operating instructions for anyone working in this repository — human contributors and AI agents alike. Read this before opening a branch.

## What OpenView is

OpenView is an open-source, browser-based charting platform: candlestick and line charts, technical indicators, drawing tools, watchlists, and multi-symbol layouts. The goal is feature parity with the workflow traders expect from TradingView, implemented from scratch.

### Rules of origin (non-negotiable)

- **Clean-room implementation.** Never copy TradingView source code, minified bundles, assets, icons, fonts, or proprietary market data. The dark theme deliberately uses the familiar colours of that workflow (maintainer decision). Read their docs and public UI for behaviour; write our own code.
- **No borrowed branding.** The UI must not use the "TradingView" name, logo, or trade dress. Refer to it descriptively in docs only ("TradingView-compatible workflow").
- **Permissive dependencies only.** MIT, Apache-2.0, BSD, ISC. No GPL/AGPL/SSPL without an explicit maintainer decision, and never a dependency that ships our code as a closed product.
- **Data sources must be licensed.** Do not scrape or redistribute exchanges' proprietary feeds. Use public/licensed APIs and let users bring their own keys.

## Stack

| Concern | Choice |
| --- | --- |
| Monorepo | npm workspaces: `apps/*` (shippable), `packages/*` (internal libs) |
| Build | Vite |
| UI | React 19 + TypeScript (strict) |
| Rendering | Canvas 2D (no charting library — the renderer is ours) |
| Server | Node 22+ · Fastify 5 · run from source with `tsx` (no server build step) |
| Shared types | `packages/shared` — source-only package, exported as `.ts`, bundled by both sides |
| Lint | oxlint |
| Tests | Vitest |
| Package manager | npm (`package-lock.json` is committed) |

Do not swap the renderer to WebGL, add a charting library, or introduce a state-management/UI framework without discussing it in an issue first.

**Self-hosted by design.** OpenView is run locally: `npm run dev` for development, `npm run build && npm start` for a single-process server on `127.0.0.1:8787` that serves both the API and the built web app. Do not add cloud-only services (managed databases, serverless functions, hosted queues) — a plain `npm start` must stay sufficient.

## Commands

Everything runs from the repository root.

```bash
npm install            # installs every workspace
npm run dev            # server (:8787) + Vite (:5173) together
npm run build          # typecheck all workspaces, then build the web app
npm start              # serve the built app + API on http://127.0.0.1:8787
npm run lint           # oxlint over the whole repo
npm test               # vitest in every workspace that has tests
```

Target one workspace with `-w`: `npm run test -w @openview/server`, `npm run dev -w @openview/web`.

Run `npm run lint && npm test && npm run build` before pushing. That is exactly what CI runs.

## All work goes through a pull request

`main` is protected: direct pushes are rejected, and a PR needs green CI plus a CodeRabbit review before it can merge. There is no "quick fix straight to main" path — not even for docs, typos, or lockfile bumps.

### The loop

```bash
# 1. start from a fresh main
git switch main
git pull --ff-only

# 2. branch
git switch -c feat/drawing-tools

# 3. work in small commits
git add -p
git commit -m "feat(chart): add horizontal trendline tool"

# 4. push
git push -u origin HEAD

# 5. open the PR
gh pr create --fill          # or --title ... --body-file ...

# 6. wait for CI + CodeRabbit, fix what is valid, push again (same PR updates)
git push

# 7. merge (squash), then clean up
gh pr merge --squash --delete-branch
git switch main && git pull --ff-only
```

### Branch names

`<type>/<short-slug>` using the same types as commit messages: `feat/volume-profile`, `fix/crosshair-offset`, `refactor/scales`, `docs/pr-workflow`, `chore/deps`, `test/axis-labels`.

### Commit messages — Conventional Commits

```
<type>(<scope>): <imperative summary>

<why the change is needed, not what the diff already shows>
```

Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `build`, `ci`.
Scopes: `chart`, `data`, `indicators`, `drawing`, `ui`, `deps`, `ci`, `docs`.
A commit that cannot be described in one line is probably two commits.

### Pull request rules

- **One logical change per PR.** Target under ~400 changed lines; if it grows past that, split it. Large PRs get shallow reviews and stale CodeRabbit comments.
- **Stack, don't bloat.** When a feature spans several changes, open the next PR against the previous branch (`gh pr create --base feat/previous`), never against `main` mid-stack. Once the parent squash-merges, its individual commits are not ancestors of `main`, so rebase only the child's own commits: `git rebase --onto main <parent-head-before-merge>`, then retarget (`gh pr edit --base main`). Each PR stays reviewable and `main` stays buildable.
- **Title** follows Conventional Commits (`feat(chart): pan and zoom`). It becomes the squash commit message, so it must stand alone.
- **Body** answers: what changed, why, how to verify it by hand. Include screenshots/GIFs for anything visible.
- **Link issues** with `Closes #12` so they close on merge.
- **Drafts** for work in progress (`gh pr create --draft`); mark ready only when you believe it is mergeable. CodeRabbit reviews non-drafts.
- **Rebase freely before review**; after review, prefer follow-up commits over force-pushes so reviewers can see what changed (squash-merge flattens it anyway).
- **Never merge your own PR** with failing or pending checks, and never bypass protection with admin rights.

### CodeRabbit

CodeRabbit is the standing reviewer and reviews every non-draft PR automatically. Treat its comments as a real review:

- Fix valid findings in the same PR.
- If a finding is wrong or out of scope, reply with the reasoning and resolve the thread — silence is not an answer.
- Do not disable, skip, or weaken `.coderabbit.yaml` to make a PR pass. Changes to that file are their own PR.
- Do not add `@coderabbitai ignore` to dodge feedback.

### Merging

Squash-merge only, so `main` gets one commit per PR and stays bisectable. Delete the branch afterwards. `main` must be green at all times — if it breaks, fixing it is the top priority, via a `fix/` PR.

## Code conventions

- TypeScript strict. No `any` — use `unknown` and narrow. No non-null `!` assertions in new code. Exported functions declare return types.
- Named exports for all new modules; default exports only for the `App` entry component.
- Files: `PascalCase.tsx` for components, `camelCase.ts` for everything else. One component per file.
- Styling: plain CSS, colocated `Component.css`, theme values as CSS custom properties in `src/index.css`. No CSS-in-JS or utility-CSS dependency without discussion.
- `src/chart/` holds the engine: pure, framework-free functions. Rendering code takes `(ctx, viewport, data)` and must not import React. This keeps it testable and reusable.
- Canvas discipline: size in CSS pixels, scale by `devicePixelRatio`, resize via `ResizeObserver`, draw in `requestAnimationFrame`, never read layout inside a draw loop.
- Cost must scale with what is visible, not with the size of the dataset. Decimate or window data before drawing.
- No `console.log` in shipped code; errors go to the UI or a logger module.
- Accessibility is part of "done": controls are keyboard reachable and labelled; the canvas exposes an accessible summary of the data.
- New dependency = a paragraph in the PR: what it does, licence, bundle cost, why we are not writing it ourselves.

## Testing

Vitest. Test the engine, not the pixels:

- Required for scale/coordinate math, data transforms, indicator formulas, and anything with an off-by-one risk.
- Snapshot or end-to-end UI tests are welcome but not the default; prefer testing the pure function a component calls.
- A bug fix ships with the test that would have caught it.

## Where things go

```
apps/
  web/            Vite + React app (the only thing a browser downloads)
    src/
      chart/      engine: scales, viewport, renderers, indicators, drawing tools
      components/ React UI (toolbar, panels, dialogs)
      data/       API client, live stream, caching
      hooks/      React hooks over the engine
      App.tsx     layout shell
  server/         Fastify API + static hosting for the built web app
    src/
      app.ts      buildServer(): routes and plugins, no listen()
      index.ts    entry point: config + listen
      config.ts   env parsing (PORT, HOST, NODE_ENV)
      market/     exchange adapters, candle cache, live streams
      agent/      MCP server: tools an AI assistant uses on the open chart
packages/
  shared/         wire contract: Candle, Interval, API request/response types
.github/          CI, PR template, CodeRabbit config
```

## Backend conventions

- **The browser never talks to an exchange.** All market data goes through `apps/server`; the client only knows `/api/*` (REST plus the `/api/stream` SSE feed). This keeps one upstream connection, one cache and one rate-limit budget for every viewer.
- **Adapters behind one interface.** Exchange-specific code lives in `apps/server/src/market/adapters/` (e.g. `binance.ts`) and returns our `Candle` type. Adding an exchange means adding an adapter, not touching the web app.
- **Respect upstream rate limits.** Cache history responses with a TTL at least as long as the candle interval, and coalesce concurrent requests for the same key. Binance weights `/api/v3/klines`; a shared 1,200 weight/minute budget is easy to exhaust with per-request fetches.
- **Bind to `127.0.0.1` by default.** `HOST` may widen this for LAN or container use, but the default must not expose an unauthenticated server to the network.
- **Config via environment, never in code.** `PORT`, `HOST`, `NODE_ENV`. No API keys in the repo; `.env` is gitignored.
- **Money and time.** Prices are plain `number`s, timestamps are milliseconds since the epoch, and `Candle.time` is the interval **start**. Convert to display strings at the edge only.
- **Errors are JSON.** `{ "error": "not_found" | "bad_request" | "upstream_error", "message"?: string }` with a matching 4xx/5xx. Never leak upstream URLs or stack traces.
- **Server code is testable without network access.** Route tests use `app.inject()`; adapter tests replay recorded fixtures.

## Ask before

- Adding or replacing a dependency, or bumping a major version.
- Touching `.github/workflows/`, `.coderabbit.yaml`, or branch protection.
- Changing the wire contract in `packages/shared`, or the engine's public API.
- Adding a second exchange adapter, accounts, or persistence beyond `localStorage`.
- Making anything depend on a hosted service — OpenView must run from `npm start`.

## Definition of done

- [ ] `npm run lint && npm test && npm run build` pass locally.
- [ ] PR is scoped to one change, title and body follow the rules above.
- [ ] New logic in `apps/web/src/chart/` or `apps/server/` has a unit test.
- [ ] UI change includes a screenshot in the PR.
- [ ] CodeRabbit threads are resolved — fixed or answered.
- [ ] Squash-merged, branch deleted, `main` still green.

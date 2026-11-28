# OpenView

An open-source, self-hosted charting platform for crypto markets. Candlestick and line charts, technical indicators, drawing tools and watchlists — rendered on Canvas 2D, with market data fetched by a local server rather than the browser.

OpenView is an independent, clean-room implementation. It is not affiliated with, endorsed by, or derived from TradingView.

## Run it

Requires **Node 22.12+**.

```bash
npm install
npm run dev
```

- Web app: <http://localhost:5173>
- API: <http://127.0.0.1:8787> (Vite proxies `/api` and `/ws` to it)

For a single process that serves both the built app and the API:

```bash
npm run build
npm start          # http://127.0.0.1:8787
```

Environment: `PORT` (default `8787`), `HOST` (default `127.0.0.1`). Nothing is sent to a hosted service — the server talks to the exchange, your browser only talks to the server.

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | Vite + React app: chart engine, drawing tools, UI |
| `apps/server` | Fastify API: market data adapters, cache, live stream, static hosting |
| `packages/shared` | Wire contract shared by both sides (`Candle`, `Interval`) |

## Data

The server is the only process that will talk to an exchange — the browser talks to `/api` and `/ws`, never to Binance. The Binance REST/WebSocket adapter, the shared candle cache and the `/api/candles` endpoint are the current milestone; until they land, the chart renders deterministic sample data.

Public market data needs no API keys. Binance blocks some regions (notably the US) — when the adapter lands, `BINANCE_API_URL` and the adapter interface are the place to point at an alternative.

## Status

Early. The chart engine, canvas renderer and workspace layout exist; live data and drawing tools are the current milestone. Expect breaking changes.

## Contributing

All work lands through pull requests — `main` is protected, and every PR is reviewed by CI and CodeRabbit. Read [AGENTS.md](AGENTS.md) before your first branch.

## Licence

MIT — see [LICENSE](LICENSE).

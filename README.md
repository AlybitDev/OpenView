# OpenView

An open-source, self-hosted charting platform for crypto markets. Candlestick and line charts, technical indicators, drawing tools and watchlists — rendered on Canvas 2D, with market data fetched by a local server rather than the browser.

OpenView is an independent, clean-room implementation. It is not affiliated with, endorsed by, or derived from TradingView.

## Screenshots

| Live chart | Drawing tools |
|:---:|:---:|
| ![Live BTCUSDT candlestick chart with volume](docs/screenshots/chart.png) | ![Trendline, Fibonacci retracement and rectangle drawn on the chart](docs/screenshots/drawings.png) |
| ![Four charts in a 2x2 layout, each showing a different symbol](docs/screenshots/layouts.png) | ![Watchlist with live quotes and symbol details](docs/screenshots/watchlist.png) |

## Run it

Requires **Node 22.12+**.

```bash
npm install
npm run dev
```

- Web app: <http://localhost:5173>
- API: <http://127.0.0.1:8787> (Vite proxies `/api` to it)

For a single process that serves both the built app and the API:

```bash
npm run build
npm start          # http://127.0.0.1:8787
```

Environment: `PORT` (default `8787`), `HOST` (default `127.0.0.1`), `EXCHANGE` (`binance` or `binance_us`, default `binance`). Nothing is sent to a hosted service — the server talks to the exchange, your browser only talks to the server.

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | Vite + React app: chart engine, drawing tools, UI |
| `apps/server` | Fastify API: market data adapters, cache, live stream, static hosting |
| `packages/shared` | Wire contract shared by both sides (`Candle`, `Interval`) |

## Data

The server is the only process that talks to an exchange — the browser talks to `/api`, never to Binance. The shared candle cache, `/api/candles` and the `/api/stream` live feed sit in front of one adapter.

Two Binance-protocol exchanges ship today: `binance` (global) and `binance_us`. Select one at start:

```bash
EXCHANGE=binance_us npm run dev
```

Binance.US is useful where the global API is blocked. Both speak the same kline dialect, so they share an adapter; the exchange definition supplies the REST and WebSocket endpoints, the adapter name and the label shown in the symbol picker. Override the public endpoints with `BINANCE_API_URL` / `BINANCE_STREAM_URL` (global) or `BINANCE_US_API_URL` / `BINANCE_US_STREAM_URL` (US) to use a mirror or proxy.

Public market data needs no API keys. Adding an exchange with a different wire format means adding an adapter under `apps/server/src/market/adapters/` and registering it in `market/exchanges.ts`; the web app only ever sees our `Candle` type and `/api/exchange` metadata.

## Status

Early. Live crypto data, streaming, pan/zoom, drawing tools and the first indicators work. Expect breaking changes.

## Using the chart

| Action | How |
| --- | --- |
| Pan, with momentum | Drag the chart, scroll sideways, or arrow keys |
| Zoom time | Scroll (Ctrl/pinch zooms at the pointer), drag the time axis, `+` / `-` |
| Zoom price | Drag or scroll the price axis; then drag the chart to move vertically |
| Reset | Double-click an axis, or `Alt+R` |
| Select / move a drawing | Click or drag it with the normal cursor |
| Place a shape | Click each point, or press-drag-release for two-point tools |
| Finish a path or polyline | Double-click, right-click or `Enter` |
| Constrain to 45° | Hold `Shift` |
| Snap to OHLC | Magnet button, or hold `Ctrl`/`⌘` |
| Measure | `Shift`+click twice |
| Copy, paste, delete, undo | `Ctrl+C`, `Ctrl+V`, `Del`, `Ctrl+Z` |

## Charts and indicators

Candles, hollow candles, bars, Heikin Ashi, line, markers, step, area, HLC area, baseline, columns and high-low. Moving averages, Bollinger Bands, VWAP, RSI, Stochastic, ATR, MACD and volume. Timeframes from 1 minute to 1 week; the range buttons pick a fitting timeframe. The camera button saves the chart as a PNG.

## Talk to your chart (MCP)

OpenView includes an [MCP](https://modelcontextprotocol.io/) server, so an AI assistant can read your chart and draw on it: support and resistance levels, trend lines, boxes, Fibonacci retracements or any other tool.

1. Run OpenView (`npm run dev` or `npm run build && npm start`) and keep it open in a browser.
2. Connect your assistant to `http://127.0.0.1:8787/mcp`. This repository already has the config for OpenCode (`opencode.json`) and Claude Code (`.mcp.json`), so starting either one in this folder is enough (Claude Code asks you to approve it once). Elsewhere:

   ```bash
   claude mcp add --transport http openview http://127.0.0.1:8787/mcp
   opencode mcp add openview --url http://127.0.0.1:8787/mcp
   ```

3. Ask, for example: *"Find the main support and resistance levels and draw them"*, *"Draw a trend line under the last three lows"* or *"Switch to ETH on the 1 hour chart"*.

AI drawings animate in and behave like your own: drag them, restyle them, or press Ctrl+Z. Asking the assistant to clear its drawings leaves yours alone.

The connection has no password, so it only accepts requests from the same computer. Whatever the assistant reads (prices and your drawings) goes to the AI provider you use. Its levels are observations, not financial advice.

![Assistant drawings](docs/assistant.png)

## Drawing tools

Lines, channels and pitchforks; the Fibonacci and Gann families; harmonic, Elliott and cycle patterns; long/short positions, ranges, anchored VWAP and volume profiles; brushes, shapes, arrows and text notes. Colour, width, line style, text and locking are editable per drawing. Drawings are stored per symbol and anchored to time and price, so they follow you across timeframes.

Tool names are functional descriptions of a workflow traders expect. OpenView contains no TradingView code, assets or branding.

Not built yet: tables and images on the chart, per-level Fibonacci settings, drawing templates.

## Contributing

All work lands through pull requests — `main` is protected, and every PR is reviewed by CI and CodeRabbit. Read [AGENTS.md](AGENTS.md) before your first branch.

## Licence

MIT — see [LICENSE](LICENSE).

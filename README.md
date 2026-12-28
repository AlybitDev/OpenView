# OpenView

**A charting platform made for people and AI agents to work together.** You and the assistant share one screen: anything you can do by hand, you can also ask for, and you see everything it does. Its drawings can be adjusted and undone like your own.

Open-source and self-hosted, for crypto markets: candlestick and line charts, technical indicators, drawing tools, watchlists, alerts, bar replay and multi-chart layouts, rendered on Canvas 2D, with market data fetched by a local server rather than the browser.

![The assistant panel beside four charts, with indicators and support levels it added](docs/agent-panel.png)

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

Environment: `PORT` (default `8787`), `HOST` (default `127.0.0.1`), `EXCHANGE` (`binance` or `binance_us`, default `binance`). A `.env` file in the repository root is read at start. The server talks to the exchange and, only if you set up the assistant, to your model provider; your browser only talks to the server.

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | Vite + React app: chart engine, drawing tools, UI |
| `apps/server` | Fastify API: market data adapters, cache, live stream, assistant and MCP, static hosting |
| `packages/shared` | Wire contract shared by both sides (candles, agent commands) |

## Data

The server is the only process that talks to an exchange — the browser talks to `/api`, never to Binance. The shared candle cache, `/api/candles` and the `/api/stream` live feed sit in front of one adapter.

Two Binance-protocol exchanges ship today: `binance` (global) and `binance_us`. Select one at start:

```bash
EXCHANGE=binance_us npm run dev
```

Binance.US is useful where the global API is blocked. Both speak the same kline dialect, so they share an adapter; the exchange definition supplies the REST and WebSocket endpoints, the adapter name and the label shown in the symbol picker. Override the public endpoints with `BINANCE_API_URL` / `BINANCE_STREAM_URL` (global) or `BINANCE_US_API_URL` / `BINANCE_US_STREAM_URL` (US) to use a mirror or proxy.

Public market data needs no API keys. Adding an exchange with a different wire format means adding an adapter under `apps/server/src/market/adapters/` and registering it in `market/exchanges.ts`; the web app only ever sees our `Candle` type and `/api/exchange` metadata.

## Status

Early. Live crypto data, drawing tools, indicators, layouts and the assistant work. Expect breaking changes.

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

## Paper trading

Trade with simulated money from the Buy and Sell buttons on the chart or the order panel: market, limit and stop orders, take profit and stop loss, leverage and commission. Positions and orders are lines on the chart (working orders, take profit and stop loss can be dragged), and the panel below lists them with your balance and history. The account is stored in your browser. Orders fill from live prices only while OpenView is open, and nothing is ever sent to an exchange.

## Charts and indicators

Candles, hollow candles, bars, Heikin Ashi, line, markers, step, area, HLC area, baseline, columns and high-low. Over 30 indicators: eight moving averages; Supertrend, Ichimoku, Parabolic SAR, ADX/DMI and Aroon; RSI, Stochastic, Stochastic RSI, MACD, CCI, Williams %R, Momentum, ROC, Awesome Oscillator and TRIX; Bollinger, Keltner and Donchian bands, ATR and standard deviation; volume, VWAP, OBV, MFI, accumulation/distribution and Chaikin money flow. The Indicators button searches them; add as many copies as you like (up to 20 in all), each with its own settings and colour. Timeframes from 1 minute to 1 week; the range buttons pick a fitting timeframe. The camera button saves the chart as a PNG. The sun/moon button switches between dark glass and white glass. In a multi-chart layout, the layout menu can link symbol, interval, crosshair, scrolling and date range.

## Work with an agent

There are two ways in, and both use the same actions.

### The assistant panel

Copy `.env.example` to `.env`, set one of these and restart:

| Model | Settings |
| --- | --- |
| ChatGPT Plus or Pro, through [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) | Nothing to set: sign in from the panel |
| [Claude Code](https://claude.com/claude-code) on this machine | `AGENT_PROVIDER=claude-code`: its own login and limits, no key |
| Anthropic | `ANTHROPIC_API_KEY` (model `claude-opus-5-6` unless `AGENT_MODEL` says otherwise) |
| OpenAI-compatible | `OPENAI_API_KEY`, `AGENT_MODEL`, and `OPENAI_BASE_URL` if not OpenAI |
| Local, through Ollama | `OPENAI_BASE_URL=http://localhost:11434/v1` and `AGENT_MODEL`, a model that supports tools |

**Subscriptions** are for your own use. The ChatGPT sign-in is OpenAI's flow for open-source apps that run locally; its tokens are kept in `~/.config/openview/assistant.json`, readable only by you. Claude has no sign-in inside OpenView, because Anthropic does not allow other apps to offer one: run `claude auth login` once on the machine OpenView runs on.

With `claude-code`, each message starts Claude Code with the chart tools and nothing else: no shell, files, settings or `@file` mentions.

The panel is on the right (on a phone, under Menu). The key stays on the server. Your messages and whatever the assistant reads from the screen go to the provider you chose, and are billed by it.

### Your own agent, over MCP

OpenView includes an [MCP](https://modelcontextprotocol.io/) server, so Claude Code, OpenCode or any MCP client can work the charts without a key in OpenView.

1. Run OpenView and keep it open in a browser.
2. Connect your assistant to `http://127.0.0.1:8787/mcp`. This repository already has the config for OpenCode (`opencode.json`) and Claude Code (`.mcp.json`), so starting either one in this folder is enough (Claude Code asks you to approve it once). Elsewhere:

   ```bash
   claude mcp add --transport http openview http://127.0.0.1:8787/mcp
   opencode mcp add openview --url http://127.0.0.1:8787/mcp
   ```

### What to ask

- *"Open a chart for every major on the 1 hour"*
- *"Find the main support and resistance levels and draw them"*
- *"Add RSI and a 21 EMA, and alert me if BTC crosses 70,000"*
- *"Replay this chart at 2x"*
- *"Save this as my morning layout"*

An agent can switch markets and timeframes, open, close and arrange charts, change the chart style and indicators, zoom and scroll, read candles, draw and edit drawings, undo and redo, run replay, and manage the watchlist, alerts and saved layouts. It can open any number of charts from 1 to 16, read indicator values, search markets and hand you a drawing tool. Full screen is the one thing it cannot do, because browsers require your own click.

AI drawings animate in and behave like your own: drag them, restyle them, or press Ctrl+Z. Undo covers drawings only: an alert or saved layout the assistant deletes because you asked is gone. The endpoints have no password, so they only accept requests from the same computer. To use the panel from another device, set `HOST=0.0.0.0` and `AGENT_NETWORK=all` and run `npm run build && npm start`: then **anyone who can reach the server** can run the assistant on your account, so only do this on a network you trust. MCP stays local either way. Levels and patterns are observations, not financial advice, and nothing here places trades.

![Assistant drawings](docs/assistant.png)

## Drawing tools

Lines, channels and pitchforks; the Fibonacci and Gann families; harmonic, Elliott and cycle patterns; long/short positions, ranges, anchored VWAP and volume profiles; brushes, shapes, arrows, text notes, tables, pictures, stickers and icons. Colour, width, line style, text and locking are editable per drawing, as are the levels of the Fibonacci, pitchfan and Gann tools; a look can be saved as a template or made a tool's default. Drawings are stored per symbol and anchored to time and price, so they follow you across timeframes.

Tool names are functional descriptions of a workflow traders expect. OpenView contains no TradingView code, assets or branding.

## Contributing

All work lands through pull requests — `main` is protected, and every PR is reviewed by CI and CodeRabbit. Read [AGENTS.md](AGENTS.md) before your first branch.

## Licence

MIT — see [LICENSE](LICENSE).

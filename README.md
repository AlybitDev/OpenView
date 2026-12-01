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
- API: <http://127.0.0.1:8787> (Vite proxies `/api` and `/ws` to it)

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

## Roadmap

Everything below is **planned, not built** unless ticked. Each family lands as its own pull request (see [AGENTS.md](AGENTS.md)), because a tool is not just a shape: it needs anchors, hit testing, handles, settings, persistence and tests.

Drawing names are functional descriptions of a workflow traders expect. OpenView contains no TradingView code, assets or branding.

### Drawing tools

```
Legend: [x] implemented · [ ] planned
```

#### Toolbar controls

- [x] Measure
- [x] Eraser
- [x] Keep drawing (stay in the tool after placing a shape)
- [x] Hide all drawings
- [x] Lock all drawings
- [x] Magnet mode — off / weak / strong
- [x] Remove all objects
- [x] Zoom in / zoom out

#### Trend tools

- [x] Trend line
- [x] Ray
- [x] Extended line
- [x] Trend angle
- [x] Horizontal line
- [x] Horizontal ray
- [x] Vertical line
- [x] Cross line
- [x] Parallel channel
- [ ] Regression trend
- [ ] Flat top/bottom
- [ ] Disjoint channel
- [ ] Pitchfork
- [ ] Schiff pitchfork
- [ ] Modified Schiff pitchfork
- [ ] Inside pitchfork

#### Gann and Fibonacci

- [x] Fib retracement
- [ ] Trend-based fib extension
- [ ] Fib channel
- [ ] Fib time zone
- [ ] Fib speed resistance fan
- [ ] Trend-based fib time
- [ ] Fib circles
- [ ] Fib spiral
- [ ] Fib speed resistance arcs
- [ ] Fib wedge
- [ ] Pitchfan
- [ ] Gann box
- [ ] Gann fixed square
- [ ] Gann square
- [ ] Gann fan

#### Patterns

- [ ] XABCD pattern
- [ ] Cypher pattern
- [ ] Head and shoulders
- [ ] ABCD pattern
- [ ] Triangle pattern
- [ ] Three drives pattern
- [ ] Elliott impulse wave (12345)
- [ ] Elliott correction wave (ABC)
- [ ] Elliott triangle wave (ABCDE)
- [ ] Elliott double combo wave (WXY)
- [ ] Elliott triple combo wave (WXYXZ)
- [ ] Cyclic lines
- [ ] Time cycles
- [ ] Sine line

#### Forecasting and measurement

- [ ] Long position
- [ ] Short position
- [ ] Position forecast
- [ ] Bar pattern
- [ ] Ghost feed
- [ ] Sector
- [ ] Anchored VWAP
- [ ] Fixed range volume profile
- [ ] Anchored volume profile
- [ ] Price range
- [ ] Date range
- [ ] Date and price range

#### Geometric shapes

- [ ] Brush
- [ ] Highlighter
- [ ] Arrow marker
- [ ] Arrow
- [ ] Arrow mark up
- [ ] Arrow mark down
- [x] Rectangle
- [ ] Rotated rectangle
- [ ] Path
- [ ] Circle
- [ ] Ellipse
- [ ] Polyline
- [ ] Triangle
- [ ] Arc
- [ ] Curve
- [ ] Double curve

#### Annotation

- [ ] Text
- [ ] Anchored text
- [ ] Note
- [ ] Price note
- [ ] Pin
- [ ] Table
- [ ] Callout
- [ ] Comment
- [ ] Price label
- [ ] Signpost
- [ ] Flag mark
- [ ] Image
- [ ] Post
- [ ] Idea

#### Visuals

- [ ] Emojis
- [ ] Stickers
- [ ] Icons

#### Editing and interaction (partly done)

- [x] Select and drag a drawing
- [x] Move individual anchors
- [x] Delete a drawing
- [x] Undo / redo
- [x] Persist per symbol + interval
- [ ] Resize and rotate handles
- [ ] Per-drawing settings (colour, width, style, fib levels)
- [ ] Drawing templates / defaults
- [ ] Cross-interval anchors (keep a drawing when switching timeframe)
- [ ] Copy / paste and duplicate

### After drawings

- [x] Indicator panes (RSI, MACD, volume as a sub-chart)
- [x] Indicator settings and persistence
- [x] Watchlist panel
- [x] Object tree and data window
- [x] Symbol search and categories
- [x] Price alerts
- [x] Multi-chart grid
- [x] Saved named layouts
- [x] Bar replay
- [x] Binance.US / alternative exchange adapter

### Mobile and touch

- [x] One-finger pan on touch screens
- [x] Pinch to zoom time
- [x] Drag the time axis to scale time, the price axis to scale price
- [x] Responsive shell for narrow screens (top bar overflow, tool drawer, full-screen panels)
- [x] Touch-sized drawing handles and bottom-sheet menus on phones

## Contributing

All work lands through pull requests — `main` is protected, and every PR is reviewed by CI and CodeRabbit. Read [AGENTS.md](AGENTS.md) before your first branch.

## Licence

MIT — see [LICENSE](LICENSE).

# OpenView

An open-source, browser-based charting platform for traders. Candlestick and line charts, technical indicators, drawing tools, watchlists, and multi-symbol layouts — rendered on Canvas 2D, running entirely in your browser.

OpenView is an independent, clean-room implementation. It is not affiliated with, endorsed by, or derived from TradingView.

## Status

Early. The repository was bootstrapped on 2026-11-28; the chart engine is the next milestone. Expect breaking changes and missing features.

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
```

Requires Node 20.19+ or 22.12+.

```bash
npm run build    # typecheck + production build
npm run lint     # oxlint
npm test         # vitest
```

## Contributing

All work lands through pull requests — `main` is protected and every PR is reviewed by CI and CodeRabbit. Read [AGENTS.md](AGENTS.md) before your first branch; it covers the branch/PR workflow, commit conventions, and code standards.

## Licence

MIT — see [LICENSE](LICENSE).

# The Orange Man Effect 🛢️

Correlating Trump statements with markets. Daily prices for oil-linked
tickers (USO, BNO, XLE, XOM, CVX, OXY) plus tech (QQQ) and gold (GLD)
comparison series, overlaid with a curated, sourced timeline of his
market-moving statements and actions — served as a static dashboard on
GitHub Pages. Each event carries a minute-level view of the reaction from
the exact moment the news broke.

**Live dashboard:** https://dunnkers.github.io/orange-man-effect/

## How it works

```
┌────────────────┐   nightly    ┌──────────────┐   on push   ┌───────────────┐
│ Alpaca, NewsAPI │ ──────────► │  data/ (JSON) │ ──────────► │ GitHub Pages  │
│ .ai / .org      │  Claude     │  in this repo │   Actions   │  dashboard    │
└────────────────┘  routine     └──────────────┘             └───────────────┘
```

- **`data/`** — the dataset, plain pretty-printed JSON so git diffs stay
  readable and the dashboard can fetch files directly:
  - `config.json` — tracked tickers, news filter, event categories
  - `prices/<SYM>.json` — daily OHLCV bars (Alpaca, split-adjusted, since 2025-01-01)
  - `news/YYYY-MM.json` — Trump-related articles tagged with tracked tickers
    (Benzinga via Alpaca); `news/index.json` lists available months
  - `events.json` — the curated timeline: each entry is a Trump statement or
    action judged to have moved oil, with significance (1–5), category,
    same-day ticker moves, and links to source articles
  - `intraday/<event-id>.json` — 5-minute bars for all tickers from 1 day
    before to 3 days after each event's news-break moment, plus computed
    +1h/+4h/+1d/+3d reactions (compact JSON; these files are bulky)
  - `analytics.json` — precomputed event-study dataset: each event's hourly
    reaction path (-6h..+72h, % vs pre-news price) per ticker, powering the
    dashboard's Impact lab
- **`scripts/`** — stdlib-only Python: `fetch_prices.py`, `fetch_news.py` and
  `fetch_intraday.py` (idempotent, resume from last stored state),
  `validate_data.py` (schema check before committing), `curate_events.py`
  (the initial backfill's editorial event list, kept as a record)
- **`dashboard/`** — Vite + React SPA built on Recharts, two views:
  - *Timeline*: drag-to-zoom price chart with crosshair tooltip and clickable
    event markers (orange, sized by significance), ticker compare mode
    (indexed to 100), date-range/category/significance filters, and an event
    detail panel with source links, prev/next navigation and a minute-level
    reaction chart anchored at the moment the news broke.
  - *Impact lab*: the aggregate answer — every event's reaction path aligned
    at t0 with median + interquartile band, event-day vs. quiet-day
    volatility ratio, direction hit-rate, category impact ranking, and
    significance-vs-realized-move scatter. All scoped by the same filters.
  - State is shareable via URL hash (`#v=impact&e=<event-id>`).
- **`.github/workflows/deploy-pages.yml`** — builds the dashboard and deploys
  it to GitHub Pages on every push (data is bundled into the site at build
  time).
- **`.claude/skills/nightly-news-update/`** — the skill that instructs the
  nightly Claude routine: fetch prices + news, judge which statements
  significantly moved oil, append events, validate, commit, push.

## Setup

API keys live in a repo-root `.env` (gitignored) or the environment:

```
ALPACA_API_KEY=...
ALPACA_SECRET_KEY=...
NEWS_API_AI_KEY=...      # optional, nightly enrichment
NEWS_API_ORG_KEY=...     # optional, nightly enrichment
```

```bash
# refresh data
python3 scripts/fetch_prices.py && python3 scripts/fetch_news.py
python3 scripts/validate_data.py

# run the dashboard locally (serves repo data/ at /data)
cd dashboard && npm install && npm run dev
```

The nightly update is driven by a Claude routine with a prompt like
*"Run the nightly news update for this repo"* — the
`nightly-news-update` skill takes it from there.

## Disclaimer

Event selection, categories and significance ratings are editorial judgments
made by an AI agent from news headlines. Not investment advice.

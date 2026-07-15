---
name: nightly-news-update
description: >
  Nightly data update for the Orange Man Effect dashboard. Use whenever asked
  to update this repo's data, run the nightly news/ticker refresh, fetch the
  latest Trump news, or backfill missing days — anything about keeping
  data/prices, data/news or data/events.json current. Fetches prices and news,
  judges which Trump statements significantly moved oil markets, appends
  curated events, validates, commits and pushes.
compatibility: Requires network access, python3 (stdlib only), git, and API keys in env or .env (ALPACA_API_KEY, ALPACA_SECRET_KEY; optionally NEWS_API_AI_KEY, NEWS_API_ORG_KEY)
---

# Nightly news & ticker update

Keep this repo's dataset current so the GitHub Pages dashboard (built by
`.github/workflows/deploy-pages.yml` on every push) always shows the latest
prices, news, and curated Trump events. Your job each night has two parts:
mechanical fetching (scripted) and editorial judgment (yours).

## Step 1 — Fetch prices and news (mechanical)

From the repo root:

```bash
python3 scripts/fetch_prices.py    # extends data/prices/<SYM>.json (idempotent merge)
python3 scripts/fetch_news.py     # extends data/news/YYYY-MM.json  (idempotent merge)
python3 scripts/fetch_intraday.py # 5-min windows around events -> data/intraday/<id>.json
```

`fetch_intraday.py` refreshes any event whose reaction window is still open
(recent events) and skips ones marked complete. Run it a second time at the
END of the night if you added new events in step 3, so they get their intraday
window immediately — and always finish with:

```bash
python3 scripts/build_analytics.py   # regenerates data/analytics.json (Impact lab)
```

The dashboard's Impact lab reads analytics.json; forgetting this step leaves
the event-study view stale even though events.json is current.

Both scripts resume from the last stored date automatically and heal small
gaps by re-fetching a few days of overlap. If the repo has been stale for a
long time, they still catch up on their own — no flags needed. Keys are read
from the environment or a repo-root `.env` (never commit `.env`).

If `fetch_prices.py` returns 403: the Alpaca free tier cannot query SIP data
from the last 15 minutes — the script already ends its window 20 minutes ago,
so a 403 usually means bad/missing keys, not a code problem.

## Step 2 — Judge significance and curate events (editorial)

Read the news added since the last event in `data/events.json` (check its last
entry's date; new articles live in the current month's
`data/news/YYYY-MM.json`). Decide which Trump statements/actions plausibly
moved oil markets in a significant way. Cross-check against the price data:

```bash
python3 - <<'EOF'
import json
bars = json.load(open('data/prices/USO.json'))['bars'][-15:]
for p, c in zip(bars, bars[1:]):
    print(c['date'], f"{(c['close']-p['close'])/p['close']*100:+.2f}%")
EOF
```

**What counts as an event** — a specific Trump statement, post, order, or
action (not general market commentary *about* him) with a plausible causal
link to oil prices. Typical: sanctions moves, tariff announcements affecting
energy, OPEC/supply jawboning, strikes or ceasefires, drilling policy, SPR
actions. One event per story per day — merge a flurry of same-day posts on
one topic into a single event.

**Significance rubric (1–5)** — anchor on the same-day USO move when there is
one, temper with judgment when the news landed after hours:

- 5 — war-level: |USO| ≥ 8% or a structural shock (major strikes, ceasefire
  of a shooting war, Hormuz closure/reopening)
- 4 — major: |USO| 5–8%, or a big policy turn (sweeping sanctions, DOJ probe
  of Big Oil, national-emergency orders)
- 3 — notable: |USO| 2–5% with a clear causal statement
- 2 — minor but real: policy step with muted same-day reaction
- 1 — background noise worth logging (rare; prefer to skip)

Days with big moves and *no* Trump statement get no event — this dataset
correlates his statements with prices, it does not narrate the market.

**Do not add an event with zero supporting articles.** If Alpaca's articles
are thin, enrich with the other sources (both cover roughly the last 30 days,
so they work for nightly use but not deep backfill):

```bash
# NewsAPI.ai (Event Registry) — keyword search with full bodies
curl -s -X POST https://eventregistry.org/api/v1/article/getArticles \
  -H 'Content-Type: application/json' -d "{
    \"apiKey\": \"$NEWS_API_AI_KEY\", \"keyword\": [\"Trump\", \"oil\"],
    \"keywordOper\": \"and\", \"lang\": \"eng\",
    \"dateStart\": \"<YYYY-MM-DD>\", \"dateEnd\": \"<YYYY-MM-DD>\",
    \"articlesSortBy\": \"date\", \"articlesCount\": 20 }"

# NewsAPI.org — headline search
curl -s "https://newsapi.org/v2/everything?q=Trump%20oil&from=<YYYY-MM-DD>&sortBy=publishedAt&apiKey=$NEWS_API_ORG_KEY"
```

## Step 3 — Append events to data/events.json

Append (keeping the array sorted by date) objects with exactly this shape:

```json
{
  "id": "2026-07-07-short-kebab-slug",
  "date": "2026-07-07",
  "title": "Concise headline-style title (may quote Trump)",
  "summary": "1-2 sentences: what was said/done and how oil reacted.",
  "category": "sanctions | tariffs | opec | domestic-energy | geopolitics | other",
  "significance": 3,
  "direction": "up | down | mixed",
  "moves": { "USO": 1.23, "BNO": 1.01, "XLE": 0.4, "XOM": 0.2, "CVX": 0.3, "OXY": 0.5 },
  "articles": [
    { "headline": "…", "source": "benzinga", "url": "https://…", "datetime": "2026-07-07T14:00:00Z" }
  ]
}
```

Rules that keep the dashboard coherent:

- `id` = `<date>-<slug>`, unique. `direction` is the oil-price impact.
- `moves` = same-day close-over-close % (rounded to 2 decimals) for every
  tracked ticker, computed from `data/prices/*.json`. Leave it `{}` if the
  event date is a non-trading day (the statement still matters; the chart
  snaps the marker to the next session).
- 1–4 `articles`, real URLs taken from the fetched news data (or the
  enrichment APIs) — the dashboard links readers straight to them.
- Never rewrite or delete existing events; history is append-only. Fixing an
  obvious factual error in a recent event you added is fine.
- Categories must come from `event_categories` in `data/config.json`. Add a
  new category there only if genuinely nothing fits.

## Step 4 — Validate, commit, push

```bash
python3 scripts/validate_data.py   # must print OK
git add data/
git commit -m "data: nightly update YYYY-MM-DD (N bars days, M articles, K events)"
git push origin main
```

If the push fails with 403 (the session's built-in GitHub token can be
read-only), push with the `GH_PAT` env var instead:
`git push https://x-access-token:$GH_PAT@github.com/dunnkers/orange-man-effect.git main`

If validation fails, fix the data before committing — never push a failing
dataset, because the Pages build ships whatever is in `data/` verbatim. A
quiet night with no significant statements is normal: still commit the price
and news updates, just add no events.

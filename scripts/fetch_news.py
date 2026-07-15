#!/usr/bin/env python3
"""Fetch Trump-related news for the configured tickers.

Primary source is Alpaca's news API (Benzinga feed, symbol-tagged, archive
back to 2015). Articles tagged with any tracked symbol whose headline or
summary matches the config's news_filter regexes are kept, and written to
monthly files data/news/YYYY-MM.json. Idempotent: articles merge by id.

Usage:
  python3 scripts/fetch_news.py                       # since last stored article (nightly)
  python3 scripts/fetch_news.py --start 2025-01-01    # explicit window (backfill)
"""

import argparse
import datetime as dt
import json
import re
import sys
from collections import defaultdict

from omelib import (
    ALPACA_DATA_BASE,
    DATA_DIR,
    alpaca_headers,
    http_get_json,
    load_config,
    load_env,
    write_json,
)

NEWS_DIR = DATA_DIR / "news"


def matches_filter(article: dict, patterns: list[re.Pattern]) -> bool:
    text = f"{article.get('headline', '')} {article.get('summary', '')}"
    return any(p.search(text) for p in patterns)


def fetch_news(symbols: list[str], start: str, end: str) -> list[dict]:
    """All symbol-tagged articles in the window (unfiltered), oldest first."""
    params = {
        "symbols": ",".join(symbols),
        "start": start,
        "end": end,
        "limit": 50,
        "include_content": "false",
        "sort": "asc",
    }
    headers = alpaca_headers()
    articles: list[dict] = []
    pages = 0
    while True:
        resp = http_get_json(f"{ALPACA_DATA_BASE}/v1beta1/news", params, headers)
        articles.extend(resp.get("news") or [])
        pages += 1
        if pages % 20 == 0:
            print(f"  ... {pages} pages, {len(articles)} articles so far")
        token = resp.get("next_page_token")
        if not token:
            break
        params["page_token"] = token
    return articles


def slim(article: dict, tracked: set[str]) -> dict:
    return {
        "id": article["id"],
        "datetime": article["created_at"],
        "headline": article["headline"],
        "summary": (article.get("summary") or "")[:500],
        "source": article.get("source", ""),
        "url": article.get("url", ""),
        "symbols": sorted(set(article.get("symbols", [])) & tracked),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", help="fetch window start (YYYY-MM-DD)")
    parser.add_argument("--end", help="fetch window end (YYYY-MM-DD, default today)")
    args = parser.parse_args()

    load_env()
    config = load_config()
    symbols = [t["symbol"] for t in config["tickers"] if t.get("news", True)]
    tracked = set(symbols)
    patterns = [re.compile(p, re.IGNORECASE) for p in config["news_filter"]["must_match"]]

    existing_months = sorted(NEWS_DIR.glob("20??-??.json"))
    if args.start:
        start = args.start
    elif existing_months:
        last = json.loads(existing_months[-1].read_text())
        last_dt = max(a["datetime"] for a in last) if last else config["backfill_start"]
        # Overlap two days to heal gaps; merge-by-id dedupes.
        start = (
            dt.datetime.fromisoformat(last_dt.replace("Z", "+00:00")) - dt.timedelta(days=2)
        ).date().isoformat()
    else:
        start = config["backfill_start"]
    end = args.end or dt.date.today().isoformat()

    print(f"Fetching news for {symbols} from {start} to {end}")
    raw = fetch_news(symbols, f"{start}T00:00:00Z", f"{end}T23:59:59Z")
    kept = [slim(a, tracked) for a in raw if matches_filter(a, patterns)]
    print(f"Fetched {len(raw)} symbol-tagged articles, {len(kept)} match the Trump filter")

    by_month: dict[str, list[dict]] = defaultdict(list)
    for a in kept:
        by_month[a["datetime"][:7]].append(a)

    for month, items in sorted(by_month.items()):
        path = NEWS_DIR / f"{month}.json"
        merged = {a["id"]: a for a in (json.loads(path.read_text()) if path.exists() else [])}
        for a in items:
            merged[a["id"]] = a
        out = sorted(merged.values(), key=lambda a: a["datetime"])
        write_json(path, out)
        print(f"  {month}: {len(out)} articles")

    # Keep an index of available months so the dashboard can discover files.
    months = sorted(p.stem for p in NEWS_DIR.glob("20??-??.json"))
    write_json(NEWS_DIR / "index.json", months)


if __name__ == "__main__":
    sys.exit(main())

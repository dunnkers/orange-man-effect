#!/usr/bin/env python3
"""Validate the data/ directory before committing.

Checks schema, ordering and cross-references so a bad nightly update can't
break the dashboard. Exits non-zero with a message on the first problem.
"""

import json
import re
import sys

from omelib import DATA_DIR, load_config

EVENT_REQUIRED = {"id", "date", "title", "summary", "category", "significance", "direction", "moves", "articles"}
ARTICLE_REQUIRED = {"headline", "source", "url", "datetime"}


def fail(msg: str) -> None:
    print(f"FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    config = load_config()
    symbols = {t["symbol"] for t in config["tickers"]}
    categories = {c["id"] for c in config["event_categories"]}

    for sym in symbols:
        path = DATA_DIR / "prices" / f"{sym}.json"
        if not path.exists():
            fail(f"missing price file {path.name}")
        doc = json.loads(path.read_text())
        bars = doc.get("bars", [])
        if not bars:
            fail(f"{path.name}: no bars")
        dates = [b["date"] for b in bars]
        if dates != sorted(dates) or len(set(dates)) != len(dates):
            fail(f"{path.name}: bars not sorted/unique by date")
        for b in bars[-5:]:
            if not all(k in b for k in ("date", "open", "high", "low", "close", "volume")):
                fail(f"{path.name}: bar missing fields: {b}")

    months = json.loads((DATA_DIR / "news" / "index.json").read_text())
    for month in months:
        path = DATA_DIR / "news" / f"{month}.json"
        if not path.exists():
            fail(f"news/index.json lists {month} but {path.name} is missing")
        articles = json.loads(path.read_text())
        for a in articles:
            if not {"id", "datetime", "headline", "url"} <= set(a):
                fail(f"{path.name}: article missing fields: {json.dumps(a)[:120]}")
            if not a["datetime"].startswith(month):
                fail(f"{path.name}: article {a['id']} datetime {a['datetime']} outside month")

    events = json.loads((DATA_DIR / "events.json").read_text())
    seen_ids = set()
    prev_date = ""
    for e in events:
        missing = EVENT_REQUIRED - set(e)
        if missing:
            fail(f"event {e.get('id', '?')}: missing fields {sorted(missing)}")
        if e["id"] in seen_ids:
            fail(f"duplicate event id {e['id']}")
        seen_ids.add(e["id"])
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", e["date"]):
            fail(f"event {e['id']}: bad date {e['date']}")
        if e["date"] < prev_date:
            fail(f"events.json not sorted by date at {e['id']}")
        prev_date = e["date"]
        if e["category"] not in categories:
            fail(f"event {e['id']}: unknown category {e['category']}")
        if e["significance"] not in (1, 2, 3, 4, 5):
            fail(f"event {e['id']}: significance must be 1-5")
        if e["direction"] not in ("up", "down", "mixed"):
            fail(f"event {e['id']}: direction must be up/down/mixed")
        if unknown := set(e["moves"]) - symbols:
            fail(f"event {e['id']}: moves for untracked symbols {sorted(unknown)}")
        if not e["articles"]:
            fail(f"event {e['id']}: needs at least one supporting article")
        for a in e["articles"]:
            if not ARTICLE_REQUIRED <= set(a):
                fail(f"event {e['id']}: article missing fields")
            if not a["url"].startswith("http"):
                fail(f"event {e['id']}: article url not absolute: {a['url']}")

    print(f"OK: {len(symbols)} price series, {len(months)} news months, {len(events)} events")


if __name__ == "__main__":
    main()

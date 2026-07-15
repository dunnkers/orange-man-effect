#!/usr/bin/env python3
"""Fetch intraday (5-minute) bars around each curated event.

For every event in data/events.json this fetches 5Min bars for all tracked
tickers in a window from one calendar day before the news broke to three days
after, and computes the price reaction at fixed horizons (+1h, +4h, +1d, +3d)
relative to the last trade before the news timestamp.

The "news broke" anchor is the earliest article datetime on the event.
Output: data/intraday/<event-id>.json (compact JSON — these files are bulky
and append-only, so pretty-printing buys nothing).

Idempotent: an event file marked "complete" (its window fully in the past) is
never refetched; incomplete files (recent events) are refreshed on every run.
Use --refresh to force refetching everything.
"""

import argparse
import datetime as dt
import json
import sys

from omelib import (
    ALPACA_DATA_BASE,
    DATA_DIR,
    alpaca_headers,
    http_get_json,
    load_config,
    load_env,
)

INTRADAY_DIR = DATA_DIR / "intraday"
HORIZONS = {"h1": 1, "h4": 4, "d1": 24, "d3": 72}  # label -> hours after anchor
WINDOW_BEFORE = dt.timedelta(days=1)
WINDOW_AFTER = dt.timedelta(days=3)


def parse_iso(s: str) -> dt.datetime:
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def fetch_window(symbols: list[str], start: dt.datetime, end: dt.datetime) -> dict[str, list]:
    """5Min bars per symbol as compact [iso_utc, close] rows."""
    now_cap = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=20)
    end = min(end, now_cap)
    params = {
        "symbols": ",".join(symbols),
        "timeframe": "5Min",
        "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "adjustment": "split",
        "feed": "sip",
        "limit": 10000,
    }
    out: dict[str, list] = {s: [] for s in symbols}
    headers = alpaca_headers()
    while True:
        resp = http_get_json(f"{ALPACA_DATA_BASE}/v2/stocks/bars", params, headers)
        for sym, bars in (resp.get("bars") or {}).items():
            out[sym].extend([b["t"], b["c"]] for b in bars)
        token = resp.get("next_page_token")
        if not token:
            break
        params["page_token"] = token
    return out


def reactions(bars: list, anchor: dt.datetime) -> dict:
    """% change from last close at/before anchor to last close at/before each horizon."""
    times = [parse_iso(t) for t, _ in bars]
    closes = [c for _, c in bars]

    def last_at_or_before(target: dt.datetime):
        best = None
        for t, c in zip(times, closes):
            if t <= target:
                best = c
            else:
                break
        return best

    base = last_at_or_before(anchor)
    if base is None:
        return {}
    out = {"base": base}
    for label, hours in HORIZONS.items():
        px = last_at_or_before(anchor + dt.timedelta(hours=hours))
        out[label] = round((px - base) / base * 100, 2) if px is not None else None
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="refetch all events")
    args = parser.parse_args()

    load_env()
    config = load_config()
    symbols = [t["symbol"] for t in config["tickers"]]
    events = json.loads((DATA_DIR / "events.json").read_text())
    INTRADAY_DIR.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc)

    fetched = skipped = 0
    for e in events:
        path = INTRADAY_DIR / f"{e['id']}.json"
        if path.exists() and not args.refresh:
            if json.loads(path.read_text()).get("complete"):
                skipped += 1
                continue

        article_times = [parse_iso(a["datetime"]) for a in e["articles"]]
        anchor = min(article_times) if article_times else parse_iso(e["date"] + "T14:00:00+00:00")
        start = anchor - WINDOW_BEFORE
        end = anchor + WINDOW_AFTER
        bars = fetch_window(symbols, start, end)
        doc = {
            "event_id": e["id"],
            "anchor": anchor.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "timeframe": "5Min",
            "complete": now > end + dt.timedelta(hours=12),
            "reactions": {s: reactions(bars[s], anchor) for s in symbols if bars.get(s)},
            "bars": {s: bars[s] for s in symbols if bars.get(s)},
        }
        path.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
        fetched += 1
        print(f"  {e['id']}: {sum(len(b) for b in bars.values())} bars, complete={doc['complete']}")

    # Index lets the dashboard know which events have intraday data.
    index = sorted(p.stem for p in INTRADAY_DIR.glob("*.json") if p.name != "index.json")
    (INTRADAY_DIR / "index.json").write_text(json.dumps(index, indent=2) + "\n")
    print(f"Done: {fetched} fetched, {skipped} already complete, index has {len(index)} events")


if __name__ == "__main__":
    sys.exit(main())

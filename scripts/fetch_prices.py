#!/usr/bin/env python3
"""Fetch daily OHLCV bars from Alpaca for all configured tickers.

Writes one JSON file per ticker to data/prices/<SYMBOL>.json. Idempotent:
merges new bars into existing files by date, so the nightly run only extends
the series. Run with no arguments; optionally pass --start YYYY-MM-DD to
override the fetch window start (default: last stored date, or the
config's backfill_start on first run).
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
    write_json,
)

PRICES_DIR = DATA_DIR / "prices"


def fetch_bars(symbols: list[str], start: str) -> dict[str, list[dict]]:
    """Return {symbol: [bar, ...]} from start to now, following pagination."""
    out: dict[str, list[dict]] = {s: [] for s in symbols}
    # Free-tier keys may not query SIP data from the last 15 minutes.
    end = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=20)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    params = {
        "symbols": ",".join(symbols),
        "timeframe": "1Day",
        "start": start,
        "end": end,
        "adjustment": "split",
        "feed": "sip",
        "limit": 10000,
    }
    headers = alpaca_headers()
    while True:
        resp = http_get_json(f"{ALPACA_DATA_BASE}/v2/stocks/bars", params, headers)
        for sym, bars in (resp.get("bars") or {}).items():
            for b in bars:
                out[sym].append(
                    {
                        "date": b["t"][:10],
                        "open": b["o"],
                        "high": b["h"],
                        "low": b["l"],
                        "close": b["c"],
                        "volume": b["v"],
                    }
                )
        token = resp.get("next_page_token")
        if not token:
            break
        params["page_token"] = token
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", help="fetch window start (YYYY-MM-DD)")
    args = parser.parse_args()

    load_env()
    config = load_config()
    symbols = [t["symbol"] for t in config["tickers"]]
    names = {t["symbol"]: t["name"] for t in config["tickers"]}
    today = dt.date.today().isoformat()

    existing: dict[str, dict] = {}
    default_start = config["backfill_start"]
    for sym in symbols:
        path = PRICES_DIR / f"{sym}.json"
        if path.exists():
            existing[sym] = json.loads(path.read_text())

    known = [s for s in symbols if s in existing]
    fresh = [s for s in symbols if s not in existing]

    if args.start:
        start = args.start
    elif known:
        # Resume a few days before the earliest last-stored date to heal gaps.
        last_dates = [existing[s]["bars"][-1]["date"] for s in known if existing[s].get("bars")]
        resume = min(last_dates) if last_dates else default_start
        start = (dt.date.fromisoformat(resume) - dt.timedelta(days=5)).isoformat()
    else:
        start = default_start

    fetched = {}
    if known or args.start:
        batch = symbols if args.start else known
        print(f"Fetching daily bars for {batch} from {start} to now")
        fetched.update(fetch_bars(batch, start))
    if fresh and not args.start:
        # Symbols without a stored file get the full history.
        print(f"Fetching daily bars for new symbols {fresh} from {default_start} to now")
        fetched.update(fetch_bars(fresh, default_start))

    for sym in symbols:
        merged: dict[str, dict] = {}
        for bar in existing.get(sym, {}).get("bars", []):
            merged[bar["date"]] = bar
        for bar in fetched.get(sym, []):
            merged[bar["date"]] = bar
        bars = [merged[d] for d in sorted(merged)]
        write_json(
            PRICES_DIR / f"{sym}.json",
            {"symbol": sym, "name": names[sym], "updated": today, "bars": bars},
        )
        print(f"  {sym}: {len(bars)} bars ({bars[0]['date']} .. {bars[-1]['date']})")


if __name__ == "__main__":
    sys.exit(main())

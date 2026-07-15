#!/usr/bin/env python3
"""Precompute the event-study dataset for the dashboard's Impact lab.

For every event with an intraday window, sample each ticker's reaction path
(% vs the last trade before the news broke) at hourly offsets from -6h to
+72h around the news timestamp. The dashboard overlays these paths aligned
at t=0 and computes medians/quantiles client-side per active filter — so
this file only carries per-event paths, not aggregates.

Output: data/analytics.json (compact). Run after fetch_intraday.py.
"""

import datetime as dt
import json
import sys

from omelib import DATA_DIR, load_config

INTRADAY_DIR = DATA_DIR / "intraday"
OFFSETS = list(range(-6, 73))  # hours relative to the news breaking


def parse_iso(s: str) -> dt.datetime:
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def sample_path(bars: list, base: float, anchor: dt.datetime) -> list:
    """[[offset_h, pct], ...] using the last bar at/before each offset."""
    times = [parse_iso(t) for t, _ in bars]
    closes = [c for _, c in bars]
    path = []
    i = 0
    last = None
    for off in OFFSETS:
        target = anchor + dt.timedelta(hours=off)
        while i < len(times) and times[i] <= target:
            last = closes[i]
            i += 1
        # Only emit offsets the window actually covers (avoids flat tails on
        # incomplete windows and pre-window offsets).
        if last is not None and times and target >= times[0]:
            if off > 0 and times[-1] < target - dt.timedelta(hours=1):
                break  # window ends here; stop rather than repeat the last close
            path.append([off, round((last - base) / base * 100, 2)])
    return path


def main() -> None:
    config = load_config()
    symbols = [t["symbol"] for t in config["tickers"]]
    events = json.loads((DATA_DIR / "events.json").read_text())

    out_events = []
    for e in events:
        path_file = INTRADAY_DIR / f"{e['id']}.json"
        if not path_file.exists():
            continue
        doc = json.loads(path_file.read_text())
        anchor = parse_iso(doc["anchor"])
        paths = {}
        for sym in symbols:
            base = doc.get("reactions", {}).get(sym, {}).get("base")
            bars = doc.get("bars", {}).get(sym)
            if base and bars:
                p = sample_path(bars, base, anchor)
                if len(p) >= 4:
                    paths[sym] = p
        if not paths:
            continue
        out_events.append(
            {
                "id": e["id"],
                "date": e["date"],
                "title": e["title"],
                "category": e["category"],
                "significance": e["significance"],
                "direction": e["direction"],
                "anchor": doc["anchor"],
                "paths": paths,
            }
        )

    out = {"offsets": OFFSETS, "events": out_events}
    (DATA_DIR / "analytics.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    size = (DATA_DIR / "analytics.json").stat().st_size
    print(f"Wrote analytics.json: {len(out_events)} events, {size/1024:.0f} KB")


if __name__ == "__main__":
    sys.exit(main())

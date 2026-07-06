"""Shared helpers for Orange Man Effect data scripts.

Reads API credentials from the environment, falling back to a `.env` file in
the repo root. No third-party dependencies — stdlib only, so the nightly
agent can run these scripts without installing anything.
"""

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"

ALPACA_DATA_BASE = "https://data.alpaca.markets"


def load_env() -> None:
    """Populate os.environ from repo-root .env for any unset keys."""
    env_file = REPO_ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip("'\"")
        if key and value and key not in os.environ:
            os.environ[key] = value


def alpaca_headers() -> dict:
    key = os.environ.get("ALPACA_API_KEY")
    secret = os.environ.get("ALPACA_SECRET_KEY")
    if not key or not secret:
        raise SystemExit("ALPACA_API_KEY / ALPACA_SECRET_KEY not set (env or .env)")
    return {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}


def http_get_json(url: str, params: dict, headers: dict, retries: int = 4) -> dict:
    """GET with query params, JSON response, exponential backoff on 429/5xx."""
    full_url = url + "?" + urllib.parse.urlencode(params)
    delay = 2.0
    for attempt in range(retries + 1):
        req = urllib.request.Request(full_url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(delay)
                delay *= 2
                continue
            raise
        except urllib.error.URLError:
            if attempt < retries:
                time.sleep(delay)
                delay *= 2
                continue
            raise
    raise RuntimeError("unreachable")


def http_post_json(url: str, payload: dict, retries: int = 4) -> dict:
    """POST a JSON body, JSON response, exponential backoff on 429/5xx."""
    delay = 2.0
    for attempt in range(retries + 1):
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode())
        except (urllib.error.HTTPError, urllib.error.URLError) as e:
            code = getattr(e, "code", None)
            if (code is None or code in (429, 500, 502, 503, 504)) and attempt < retries:
                time.sleep(delay)
                delay *= 2
                continue
            raise
    raise RuntimeError("unreachable")


def load_config() -> dict:
    return json.loads((DATA_DIR / "config.json").read_text())


def write_json(path: Path, obj) -> None:
    """Write pretty-printed JSON with a trailing newline (git-friendly diffs)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")

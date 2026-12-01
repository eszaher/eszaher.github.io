#!/usr/bin/env python3
"""Fetch visit counts per country from GoatCounter and write data/visitors.json.

Runs in GitHub Actions (see .github/workflows/visitors.yml), so the API token
never reaches the browser. Only totals per country are published.

Environment:
  GOATCOUNTER_CODE   site code, as in https://<code>.goatcounter.com
  GOATCOUNTER_TOKEN  API token with permission to read statistics
  GOATCOUNTER_START  optional RFC 3339 start date (default 2026-01-01T00:00:00Z)
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "visitors.json")
CENTROIDS = os.path.join(ROOT, "data", "country_centroids.json")


def get(url, token):
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "User-Agent": "visitors-map/1.0",
    })
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def main():
    code = os.environ.get("GOATCOUNTER_CODE", "").strip()
    token = os.environ.get("GOATCOUNTER_TOKEN", "").strip()
    if not code or not token:
        sys.exit("GOATCOUNTER_CODE and GOATCOUNTER_TOKEN must be set.")

    start = os.environ.get("GOATCOUNTER_START", "2026-01-01T00:00:00Z")
    # the API wants hour-aligned bounds
    end = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
    base = f"https://{code}.goatcounter.com/api/v0/stats/locations"

    rows, offset = [], 0
    while True:
        q = urllib.parse.urlencode({
            "start": start, "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "limit": 100, "offset": offset,
        })
        page = get(f"{base}?{q}", token)
        stats = page.get("stats") or []
        rows += stats
        if not page.get("more") or not stats:
            break
        offset += len(stats)
        time.sleep(0.3)   # the API allows four requests a second

    with open(CENTROIDS, encoding="utf-8") as f:
        centroids = json.load(f)
    by_name = {v[2].lower(): k for k, v in centroids.items()}

    total, counts = 0, {}
    for row in rows:
        n = int(row.get("count") or 0)
        total += n
        cid = (row.get("id") or "").upper()[:2]
        if cid not in centroids:
            cid = by_name.get((row.get("name") or "").lower(), "")
        if cid:
            counts[cid] = counts.get(cid, 0) + n

    countries = [
        {"code": c, "name": centroids[c][2], "count": n, "lat": centroids[c][0], "lon": centroids[c][1]}
        for c, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    previous = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            previous = json.load(f)
    if previous.get("total") == total and previous.get("countries") == countries:
        print("No change.")
        return

    data = {
        "updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total": total,
        "countries": countries,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{total} visits from {len(countries)} countries.")


if __name__ == "__main__":
    main()

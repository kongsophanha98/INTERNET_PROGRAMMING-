"""Backfill historical feed coverage in resumable provider-sized chunks."""
import argparse
import json
import logging
from datetime import datetime, timezone

import pandas as pd
from sqlalchemy import func, select

from backend import db
from .worker import SOURCE_NAMES, ingest_range


def _utc_iso(value):
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _coverage_by_source(start, end):
    report = {}
    with db.engine.connect() as conn:
        for source in SOURCE_NAMES:
            row = conn.execute(select(
                func.count(), func.min(db.earthquakes.c.time_utc), func.max(db.earthquakes.c.time_utc)
            ).where(
                db.earthquakes.c.source == source,
                db.earthquakes.c.time_utc >= db._naive_utc(start),
                db.earthquakes.c.time_utc < db._naive_utc(end),
            )).one()
            report[source] = {
                "count": row[0],
                "first_event": _utc_iso(row[1]) if row[1] else None,
                "last_event": _utc_iso(row[2]) if row[2] else None,
            }
    report["JMA"]["limitation"] = (
        "list.json only exposes recent events; historical backfill is unavailable from this feed."
    )
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description="Backfill earthquakes from live feeds.")
    parser.add_argument("--months", type=int, required=True)
    parser.add_argument("--source", action="append", choices=SOURCE_NAMES)
    parser.add_argument("--min-mag", type=float, default=2.5)
    args = parser.parse_args(argv)
    if not 1 <= args.months <= 240:
        parser.error("--months must be between 1 and 240")
    if not -2 <= args.min_mag <= 10:
        parser.error("--min-mag must be between -2 and 10")

    db.init_db()
    end = datetime.now(timezone.utc)
    start = (pd.Timestamp(end) - pd.DateOffset(months=args.months)).to_pydatetime()
    requested_sources = args.source or list(SOURCE_NAMES)
    ingest = ingest_range(
        start, end, sources=requested_sources, min_mag=args.min_mag, resume=True,
    )
    result = {
        "window": {
            "start": start.isoformat().replace("+00:00", "Z"),
            "end": end.isoformat().replace("+00:00", "Z"),
            "months": args.months,
        },
        "ingest": ingest,
        "coverage": _coverage_by_source(start, end),
        "feed_limitations": {
            "JMA": "list.json is recent-only and cannot provide historical backfill.",
            "USGS": "FDSN requests are split into at most 7-day chunks.",
            "EMSC": "FDSN requests are split into at most 3-day chunks with limit=2000.",
        },
    }
    print(json.dumps(result, indent=2))
    return 0 if all(value["ok"] for value in ingest.values()) else 1


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    raise SystemExit(main())

"""Step 1 - find NISAR products over an earthquake (public search, no login needed to search).

    python -m nisar.search_granules --event us6000tgb9 --before 60 --after 30 --level GUNW

Prints one line per product; copy the file name you want and download it from ASF
Vertex / Earthdata (needs a free Earthdata login).
Check what exists for your area and dates first: NISAR products are provisional.
"""
import argparse
from datetime import timedelta

import asf_search as asf

from backend import db


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--event", default="us6000tgb9", help="earthquake id from the database")
    ap.add_argument("--before", type=int, default=60, help="days before the quake")
    ap.add_argument("--after", type=int, default=30, help="days after the quake")
    ap.add_argument("--pad", type=float, default=0.5, help="box half-size in degrees around the epicentre")
    ap.add_argument("--level", default=None, help="processing level filter, e.g. GUNW, GCOV, RSLC")
    ap.add_argument("--max", type=int, default=50)
    a = ap.parse_args()

    q = db.get_quake(a.event)
    if not q:
        raise SystemExit(f"{a.event} is not in the database. Run: python -m database.seed_archive")
    from datetime import datetime
    t = datetime.strptime(q["time"], "%Y-%m-%dT%H:%M:%SZ")
    lat, lon, p = q["lat"], q["lon"], a.pad
    wkt = f"POLYGON(({lon-p} {lat-p},{lon+p} {lat-p},{lon+p} {lat+p},{lon-p} {lat+p},{lon-p} {lat-p}))"

    opts = dict(dataset=asf.DATASET.NISAR, intersectsWith=wkt,
                start=t - timedelta(days=a.before), end=t + timedelta(days=a.after),
                maxResults=a.max)
    if a.level:
        opts["processingLevel"] = a.level
    results = asf.search(**opts)
    print(f"{len(results)} NISAR products near {q['place']} ({q['time']})")
    for r in results:
        pr = r.properties
        print(pr.get("startTime"), pr.get("processingLevel"), pr.get("flightDirection"),
              pr.get("dataMaturity", ""), pr.get("fileName") or pr.get("sceneName"))


if __name__ == "__main__":
    main()

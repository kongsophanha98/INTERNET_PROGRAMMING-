"""Load the curated research archive (quake/archive.py, unchanged) into the database.
Run once:  python -m database.seed_archive
"""
import pandas as pd

from backend import db
from quake.archive import RESEARCH_ARCHIVE
from quake.geo import region_of


def main():
    db.init_db()
    rows = [
        dict(id=eid, time_utc=db._naive_utc(pd.to_datetime(t, utc=True)), mag=float(mag),
             depth_km=float(depth), lat=float(lat), lon=float(lon), place=place[:255],
             region=region_of(lat, lon), source="Archive")
        for t, mag, depth, lat, lon, place, eid in RESEARCH_ARCHIVE
    ]
    print(f"seeded {db.upsert_quakes(rows)} archive earthquakes")


if __name__ == "__main__":
    main()

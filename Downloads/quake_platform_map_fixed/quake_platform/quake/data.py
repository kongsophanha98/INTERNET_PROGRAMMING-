"""Loading, merging, de-duplicating and filtering earthquake data."""
from datetime import datetime, timedelta, timezone

import pandas as pd
import streamlit as st

from .archive import RESEARCH_ARCHIVE
from .config import DEPTHS
from .geo import region_of
from .sources import fetch_emsc, fetch_jma, fetch_usgs

COLUMNS = ["time", "mag", "depth", "lat", "lon", "place", "region", "source", "id"]


def deduplicate_quakes(df, time_tol_sec=90, dist_tol_deg=0.45):
    if df.empty:
        return df
    priority = {"USGS": 0, "JMA": 1, "EMSC": 2, "Archive": 3}
    df = df.copy()
    df["_prio"] = df["source"].map(priority).fillna(9)
    df = df.sort_values(["time", "_prio"]).reset_index(drop=True)

    keep = []
    times = df["time"].astype("int64") // 10**9
    lats = df["lat"].to_numpy()
    lons = df["lon"].to_numpy()

    for i in range(len(df)):
        is_dup = False
        for j in range(len(keep) - 1, -1, -1):
            k = keep[j]
            if abs(times[i] - times[k]) > time_tol_sec:
                break
            if abs(lats[i] - lats[k]) <= dist_tol_deg and abs(lons[i] - lons[k]) <= dist_tol_deg:
                is_dup = True
                break
        if not is_dup:
            keep.append(i)

    return df.iloc[keep].drop(columns=["_prio"]).reset_index(drop=True)


def _archive_rows(min_mag):
    rows = []
    for t_str, mag, depth, lat, lon, place, eid in RESEARCH_ARCHIVE:
        if mag >= min_mag:
            rows.append(
                dict(
                    time=pd.to_datetime(t_str, utc=True),
                    mag=mag,
                    depth=depth,
                    lat=lat,
                    lon=lon,
                    place=place,
                    region=region_of(lat, lon),
                    source="Archive",
                    id=eid,
                )
            )
    return rows


@st.cache_data(ttl=300)
def load(days, min_mag, include_archive):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    start_str = cutoff.strftime("%Y-%m-%d")
    rows = []

    for fetcher in (
        lambda: fetch_usgs(start_str, min_mag),
        lambda: fetch_jma(cutoff, min_mag),
        lambda: fetch_emsc(start_str, min_mag),
    ):
        try:
            rows.extend(fetcher())
        except Exception:
            pass

    if include_archive:
        rows.extend(_archive_rows(min_mag))

    if not rows:
        return pd.DataFrame(columns=COLUMNS)
    return deduplicate_quakes(pd.DataFrame(rows, columns=COLUMNS))


def apply_filters(df, s):
    """s is the Settings object from sidebar.py."""
    d0, d1 = DEPTHS[s.depth]
    df = df[(df.depth >= d0) & (df.depth < d1)]
    if s.region != "All of Japan":
        df = df[df.region == s.region]
    if s.source != "All sources":
        df = df[df.source == s.source]
    if s.search:
        df = df[df.place.str.contains(s.search, case=False)]
    return df

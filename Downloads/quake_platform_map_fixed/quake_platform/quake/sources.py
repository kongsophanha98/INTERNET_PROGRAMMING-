"""One fetcher per live data source. Each returns a list of row dicts."""
import re

import pandas as pd
import requests

from .config import OFF
from .geo import region_of


def fetch_usgs(start_str, min_mag):
    url = (
        "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson"
        f"&starttime={start_str}&minmagnitude={min_mag}"
        "&minlatitude=24&maxlatitude=46&minlongitude=122&maxlongitude=146"
    )
    rows = []
    for f in requests.get(url, timeout=30).json().get("features", []):
        p = f["properties"]
        lon, lat, depth = f["geometry"]["coordinates"]
        if "Japan" not in (p.get("place") or ""):
            continue
        rows.append(
            dict(
                time=pd.to_datetime(p["time"], unit="ms", utc=True),
                mag=float(p["mag"]),
                depth=float(depth),
                lat=float(lat),
                lon=float(lon),
                place=p["place"],
                region=region_of(lat, lon),
                source="USGS",
                id=str(f["id"]),
            )
        )
    return rows


def fetch_jma(cutoff_dt, min_mag):
    url = "https://www.jma.go.jp/bosai/quake/data/list.json"
    rows = []
    for item in requests.get(url, timeout=20).json():
        mag_str = item.get("mag")
        cod = item.get("cod")
        if not mag_str or not cod:
            continue
        try:
            mag = float(mag_str)
        except ValueError:
            continue
        if mag < min_mag:
            continue
        m = re.match(r"([+-][\d.]+)([+-][\d.]+)([+-]\d+)?", cod)
        if not m:
            continue
        lat, lon = float(m.group(1)), float(m.group(2))
        if not (24 <= lat <= 46 and 122 <= lon <= 146):
            continue
        depth = abs(int(m.group(3))) / 1000.0 if m.group(3) else 10.0
        t = pd.to_datetime(item.get("at") or item.get("rdt"), utc=True)
        if pd.isna(t) or t < cutoff_dt:
            continue
        place = item.get("en_anm") or item.get("anm") or "Japan (JMA)"
        if "Japan" not in place:
            place = f"{place}, Japan"
        rows.append(
            dict(
                time=t,
                mag=mag,
                depth=depth,
                lat=lat,
                lon=lon,
                place=place,
                region=region_of(lat, lon),
                source="JMA",
                id=f"jma_{item.get('eid', '')}",
            )
        )
    return rows


def fetch_emsc(start_str, min_mag):
    url = (
        "https://www.seismicportal.eu/fdsnws/event/1/query?format=json"
        f"&starttime={start_str}&minmag={min_mag}"
        "&minlat=24&maxlat=46&minlon=122&maxlon=146&limit=2000"
    )
    rows = []
    for f in requests.get(url, timeout=25).json().get("features", []):
        p = f["properties"]
        lon, lat, depth = f["geometry"]["coordinates"]
        region_txt = p.get("flynn_region") or ""
        if "JAPAN" not in region_txt.upper() and region_of(lat, lon) == OFF:
            continue
        rows.append(
            dict(
                time=pd.to_datetime(p["time"], utc=True),
                mag=float(p["mag"]),
                depth=abs(float(depth)),
                lat=float(lat),
                lon=float(lon),
                place=f"{region_txt.title()} (EMSC)",
                region=region_of(lat, lon),
                source="EMSC",
                id=f"emsc_{f['id']}",
            )
        )
    return rows

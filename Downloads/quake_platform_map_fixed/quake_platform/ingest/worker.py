"""Historical and scheduled ingestion from USGS, JMA, and EMSC."""
import logging
import re
from datetime import datetime, timedelta, timezone

import pandas as pd
import requests

from backend import db
from quake.config import OFF
from quake.geo import region_of

log = logging.getLogger("ingest")
SOURCE_NAMES = ("USGS", "JMA", "EMSC")
SOURCE_CHUNK_DAYS = {"USGS": 7, "EMSC": 3}


def _utc(value):
    stamp = pd.Timestamp(value)
    if stamp.tzinfo is None:
        raise ValueError("ingest boundaries must include a timezone")
    return stamp.tz_convert("UTC").to_pydatetime()


def _iso(value):
    return _utc(value).isoformat(timespec="seconds").replace("+00:00", "Z")


def _chunks(start, end, days):
    cursor = _utc(start)
    end = _utc(end)
    step = timedelta(days=days)
    origin = datetime(1970, 1, 1, tzinfo=timezone.utc)
    elapsed = (cursor - origin).total_seconds()
    next_boundary = origin + step * (int(elapsed // step.total_seconds()) + 1)
    while cursor < end:
        boundary = min(next_boundary, end)
        yield cursor, boundary
        cursor = boundary
        next_boundary += step


def _valid_coordinate(lat, lon):
    valid = -90 <= lat <= 90 and -180 <= lon <= 180
    if not valid:
        log.warning("rejecting invalid earthquake coordinates lat=%s lon=%s", lat, lon)
    return valid


def _parse_usgs_feature(feature):
    properties = feature["properties"]
    coordinates = feature["geometry"]["coordinates"]
    lon, lat, depth = coordinates
    place = properties.get("place") or ""
    if not _valid_coordinate(float(lat), float(lon)) or "Japan" not in place:
        return None
    return {
        "id": str(feature["id"]),
        "time_utc": datetime.fromtimestamp(properties["time"] / 1000, tz=timezone.utc),
        "mag": float(properties["mag"]),
        "depth_km": abs(float(depth)),
        "lat": float(lat),
        "lon": float(lon),
        "place": place[:255],
        "region": region_of(float(lat), float(lon)),
        "source": "USGS",
    }


def _fetch_usgs(start, end, min_mag):
    response = requests.get(
        "https://earthquake.usgs.gov/fdsnws/event/1/query",
        params={
            "format": "geojson", "starttime": _iso(start), "endtime": _iso(end),
            "minmagnitude": min_mag, "minlatitude": 24, "maxlatitude": 46,
            "minlongitude": 122, "maxlongitude": 146,
        },
        timeout=30,
    )
    response.raise_for_status()
    rows = []
    for feature in response.json().get("features", []):
        try:
            row = _parse_usgs_feature(feature)
            if row and _utc(start) <= row["time_utc"] < _utc(end):
                rows.append(row)
        except (KeyError, TypeError, ValueError, IndexError) as error:
            log.warning("skipping malformed USGS event: %s", error)
    return rows


def _parse_emsc_feature(feature):
    properties = feature["properties"]
    lon, lat, depth = feature["geometry"]["coordinates"]
    lat, lon = float(lat), float(lon)
    if not _valid_coordinate(lat, lon):
        return None
    region_text = properties.get("flynn_region") or ""
    region = region_of(lat, lon)
    if "JAPAN" not in region_text.upper() and region == OFF:
        return None
    return {
        "id": f"emsc_{feature['id']}",
        "time_utc": pd.to_datetime(properties["time"], utc=True).to_pydatetime(),
        "mag": float(properties["mag"]),
        "depth_km": abs(float(depth)),
        "lat": lat,
        "lon": lon,
        "place": f"{region_text.title()} (EMSC)"[:255],
        "region": region,
        "source": "EMSC",
    }


def _fetch_emsc(start, end, min_mag):
    response = requests.get(
        "https://www.seismicportal.eu/fdsnws/event/1/query",
        params={
            "format": "json", "starttime": _iso(start), "endtime": _iso(end),
            "minmag": min_mag, "minlat": 24, "maxlat": 46,
            "minlon": 122, "maxlon": 146, "limit": 2000,
        },
        timeout=30,
    )
    response.raise_for_status()
    rows = []
    for feature in response.json().get("features", []):
        try:
            row = _parse_emsc_feature(feature)
            if row and _utc(start) <= row["time_utc"] < _utc(end):
                rows.append(row)
        except (KeyError, TypeError, ValueError, IndexError) as error:
            log.warning("skipping malformed EMSC event: %s", error)
    return rows


def _fetch_jma(start, end, min_mag):
    response = requests.get("https://www.jma.go.jp/bosai/quake/data/list.json", timeout=20)
    response.raise_for_status()
    rows = []
    for item in response.json():
        try:
            mag = float(item.get("mag"))
            match = re.match(r"([+-][\d.]+)([+-][\d.]+)([+-]\d+)?", item.get("cod") or "")
            if not match or mag < min_mag:
                continue
            lat, lon = float(match.group(1)), float(match.group(2))
            if not _valid_coordinate(lat, lon) or not (24 <= lat <= 46 and 122 <= lon <= 146):
                continue
            event_time = pd.to_datetime(item.get("at") or item.get("rdt"), utc=True)
            if pd.isna(event_time):
                continue
            event_time = event_time.to_pydatetime()
            if not (_utc(start) <= event_time < _utc(end)):
                continue
            depth_token = match.group(3)
            place = item.get("en_anm") or item.get("anm") or "Japan (JMA)"
            if "Japan" not in place:
                place = f"{place}, Japan"
            rows.append({
                "id": f"jma_{item.get('eid', '')}",
                "time_utc": event_time,
                "mag": mag,
                "depth_km": abs(int(depth_token)) / 1000.0 if depth_token else 10.0,
                "lat": lat,
                "lon": lon,
                "place": place[:255],
                "region": region_of(lat, lon),
                "source": "JMA",
            })
        except (TypeError, ValueError, OverflowError) as error:
            log.warning("skipping malformed JMA event: %s", error)
    return rows


def ingest_range(start, end, sources=SOURCE_NAMES, min_mag=2.5, resume=False):
    """Fetch and merge a half-open UTC window; successful chunks may be resumed."""
    start, end = _utc(start), _utc(end)
    if start >= end:
        raise ValueError("start must be earlier than end")
    unknown = set(sources) - set(SOURCE_NAMES)
    if unknown:
        raise ValueError(f"unknown source(s): {', '.join(sorted(unknown))}")

    started_at = datetime.now(timezone.utc)
    source_chunks = {}
    source_errors = {}
    source_fetched = {}
    for source in sources:
        source_chunks[source] = []
        source_fetched[source] = 0
        if source == "JMA":
            planned = [(source, start, end)]
        else:
            planned = [(source, left, right) for left, right in _chunks(
                start, end, SOURCE_CHUNK_DAYS[source]
            )]
        for _, chunk_start, chunk_end in planned:
            if resume and db.has_successful_chunk(source, chunk_start, chunk_end, min_mag):
                source_chunks[source].append((chunk_start, chunk_end, [], True, None))
                continue
            try:
                if source == "JMA":
                    rows = _fetch_jma(chunk_start, chunk_end, min_mag)
                elif source == "USGS":
                    rows = _fetch_usgs(chunk_start, chunk_end, min_mag)
                else:
                    rows = _fetch_emsc(chunk_start, chunk_end, min_mag)
                source_chunks[source].append((chunk_start, chunk_end, rows, False, None))
                source_fetched[source] += len(rows)
            except Exception as error:
                source_errors[source] = str(error)[:512]
                source_chunks[source].append((chunk_start, chunk_end, [], False, str(error)[:512]))
                log.exception("%s fetch failed for %s to %s", source, chunk_start, chunk_end)

    rows = [
        row
        for chunks in source_chunks.values()
        for _, _, chunk_rows, _, _ in chunks
        for row in chunk_rows
    ]
    all_ok = not source_errors and all(source_chunks.values())
    merge_result = db.merge_ingest(rows, start, end, allow_prune=all_ok) if rows else {
        "stored": 0, "stored_by_source": {}, "pruned": 0,
    }

    now = datetime.now(timezone.utc)
    report = {}
    for source in sources:
        error = source_errors.get(source)
        chunks = source_chunks[source]
        source_ok = error is None and bool(chunks)
        stored = merge_result["stored_by_source"].get(source, 0)
        for chunk_start, chunk_end, chunk_rows, was_resumed, chunk_error in chunks:
            if was_resumed:
                continue
            db.record_sync(
                source, started_at, now, chunk_error is None,
                fetched=len(chunk_rows), stored=stored if chunk_end == chunks[-1][1] else 0,
                error=chunk_error, window_start=chunk_start, window_end=chunk_end,
                min_magnitude=min_mag, update_state=False,
            )
        db.record_sync(
            source, started_at, now, source_ok, fetched=source_fetched[source],
            stored=stored, error=error, window_start=start, window_end=end,
            min_magnitude=min_mag,
        )
        report[source] = {
            "ok": source_ok,
            "fetched": source_fetched[source],
            "stored": stored,
            "error": error,
            "chunks": len(chunks),
        }

    if merge_result.get("pruned"):
        log.info("ingest removed %d lower-priority duplicates", merge_result["pruned"])
    log.info(
        "ingest window %s to %s: %d fetched, %d stored; source results=%s",
        _iso(start), _iso(end), sum(source_fetched.values()), merge_result["stored"], report,
    )
    db.invalidate_cache()
    return report


def run_once(days=7, min_mag=2.5):
    end = datetime.now(timezone.utc)
    return ingest_range(end - timedelta(days=days), end, min_mag=min_mag)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    db.init_db()
    print(run_once())

"""FastAPI JSON API and static frontend."""
import asyncio
import logging
import math
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.staticfiles import StaticFiles

from quake.config import DEPTHS, PERIODS, REGIONS, SOURCES
from ingest.worker import run_once

from . import db
from .timeframes import TIMEFRAMES, resolve

log = logging.getLogger("api")
ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
OVERLAYS = FRONTEND / "assets" / "overlays"
OVERLAYS.mkdir(parents=True, exist_ok=True)
INTERVAL = int(os.getenv("INGEST_INTERVAL_SEC", "300"))
MAPTILER_KEY = os.getenv("MAPTILER_KEY", "").strip()
MAPTILER_STYLE = os.getenv("MAPTILER_STYLE", "streets-v2").strip()


async def _ingest_loop():
    while True:
        try:
            await asyncio.to_thread(run_once)
        except Exception:
            log.exception("scheduled ingest run failed")
        await asyncio.sleep(INTERVAL)


@asynccontextmanager
async def lifespan(app):
    db.init_db()
    task = asyncio.create_task(_ingest_loop()) if os.getenv("INGEST", "1") == "1" else None
    try:
        yield
    finally:
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


app = FastAPI(title="Japan Earthquake Explorer API", lifespan=lifespan)


@app.middleware("http")
async def request_logging(request: Request, call_next):
    started = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
        return response
    finally:
        log.info(
            "%s %s %d %.2fms",
            request.method, request.url.path, status_code,
            (time.perf_counter() - started) * 1000,
        )


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/meta")
def meta():
    map_config = {
        "provider": "maptiler" if MAPTILER_KEY else "osm",
        "url_template": (
            f"https://api.maptiler.com/maps/{quote(MAPTILER_STYLE, safe='')}/{{z}}/{{x}}/{{y}}.png?key={quote(MAPTILER_KEY, safe='')}"
            if MAPTILER_KEY else "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        ),
        "attribution": (
            "© MapTiler © OpenStreetMap contributors"
            if MAPTILER_KEY else "© OpenStreetMap contributors"
        ),
    }
    return {
        "periods": PERIODS,
        "timeframes": list(TIMEFRAMES),
        "regions": REGIONS,
        "depths": list(DEPTHS),
        "sources": SOURCES,
        "min_mags": [2.5, 3.5, 4.0, 4.5, 5.0, 6.0],
        "ingest_interval_sec": INTERVAL,
        "map": map_config,
        "coverage": db.get_meta_coverage(),
    }


@app.get("/api/status")
def status():
    return db.get_status(INTERVAL)


def _resolve_filters(
    timeframe, start_time, end_time, days, min_magnitude, max_magnitude,
    min_depth, max_depth, min_mag, depth, region, source, search, include_archive,
):
    now = datetime.now(timezone.utc)
    if days is not None:
        if timeframe is not None or start_time is not None or end_time is not None:
            raise ValueError("days cannot be combined with timeframe, start_time, or end_time")
        start, end = now - timedelta(days=days), now
        resolved_timeframe = "custom"
    else:
        resolved_timeframe = timeframe or "7d"
        start, end = resolve(resolved_timeframe, now_utc=now, start=start_time, end=end_time)

    if min_mag is not None:
        min_magnitude = min_mag
    if not math.isfinite(min_magnitude) or not -2 <= min_magnitude <= 10:
        raise ValueError("min_magnitude must be between -2 and 10")
    if max_magnitude is not None and (not math.isfinite(max_magnitude) or not -2 <= max_magnitude <= 10):
        raise ValueError("max_magnitude must be between -2 and 10")
    if max_magnitude is not None and min_magnitude > max_magnitude:
        raise ValueError("min_magnitude must be less than or equal to max_magnitude")

    if depth is not None:
        if min_depth != 0 or max_depth is not None:
            raise ValueError("depth cannot be combined with min_depth or max_depth")
        if depth not in DEPTHS:
            raise ValueError("depth must be one of the configured depth buckets")
        min_depth, bucket_max = DEPTHS[depth]
        max_depth = bucket_max
        if depth == "Any depth":
            max_depth = None
        else:
            # Existing depth ranges use an exclusive upper edge.
            max_depth = max_depth - 0.000001
    if not math.isfinite(min_depth) or min_depth < 0 or min_depth > 1000:
        raise ValueError("min_depth must be between 0 and 1000 km")
    if max_depth is not None and (not math.isfinite(max_depth) or not 0 <= max_depth <= 1000):
        raise ValueError("max_depth must be between 0 and 1000 km")
    if max_depth is not None and min_depth > max_depth:
        raise ValueError("min_depth must be less than or equal to max_depth")
    if region not in REGIONS:
        raise ValueError("region is not a supported region")
    if source not in SOURCES:
        raise ValueError("source is not a supported source")

    return {
        "start": start,
        "end": end,
        "timeframe": resolved_timeframe,
        "min_magnitude": min_magnitude,
        "max_magnitude": max_magnitude,
        "min_depth": min_depth,
        "max_depth": max_depth,
        "region": region,
        "source": source,
        "search": search,
        "include_archive": include_archive,
    }


def _resolve_or_422(**filters):
    try:
        return _resolve_filters(**filters)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


def _query_parameters(
    timeframe, start_time, end_time, days, min_magnitude, max_magnitude,
    min_depth, max_depth, min_mag, depth, region, source, search, include_archive,
):
    return _resolve_or_422(
        timeframe=timeframe, start_time=start_time, end_time=end_time, days=days,
        min_magnitude=min_magnitude, max_magnitude=max_magnitude,
        min_depth=min_depth, max_depth=max_depth, min_mag=min_mag, depth=depth,
        region=region, source=source, search=search, include_archive=include_archive,
    )


def _summary_bucket(timeframe, start, end):
    if timeframe == "24h":
        return "hour"
    if timeframe in ("7d", "30d", "90d"):
        return "day"
    if timeframe == "12m":
        return "week"
    duration = end - start
    return "hour" if duration <= timedelta(days=1) else "day" if duration <= timedelta(days=90) else "week"


@app.get("/api/quakes")
def quakes(
    timeframe: Optional[str] = Query(None),
    start_time: Optional[str] = Query(None),
    end_time: Optional[str] = Query(None),
    days: Optional[int] = Query(None, ge=1, le=7300, description="Legacy alias for a rolling custom range."),
    min_magnitude: float = Query(4.0),
    max_magnitude: Optional[float] = Query(None),
    min_depth: float = Query(0.0),
    max_depth: Optional[float] = Query(None),
    min_mag: Optional[float] = Query(None, description="Legacy alias for min_magnitude."),
    depth: Optional[str] = Query(None, description="Legacy depth-bucket filter."),
    region: str = "All of Japan",
    source: str = "All sources",
    search: str = "",
    include_archive: bool = True,
    limit: int = Query(500, ge=1, le=5000),
    offset: int = Query(0, ge=0),
    order: str = Query("time_desc"),
):
    filters = _query_parameters(
        timeframe, start_time, end_time, days, min_magnitude, max_magnitude,
        min_depth, max_depth, min_mag, depth, region, source, search, include_archive,
    )
    if order not in ("time_desc", "time_asc"):
        raise HTTPException(status_code=422, detail="order must be time_desc or time_asc")
    result = db.query_quakes(
        **{key: value for key, value in filters.items() if key != "timeframe"},
        limit=limit, offset=offset, order=order,
    )
    result["window"]["timeframe"] = filters["timeframe"]
    return result


@app.get("/api/summary")
def summary(
    timeframe: Optional[str] = Query(None),
    start_time: Optional[str] = Query(None),
    end_time: Optional[str] = Query(None),
    days: Optional[int] = Query(None, ge=1, le=7300, description="Legacy alias for a rolling custom range."),
    min_magnitude: float = Query(4.0),
    max_magnitude: Optional[float] = Query(None),
    min_depth: float = Query(0.0),
    max_depth: Optional[float] = Query(None),
    min_mag: Optional[float] = Query(None, description="Legacy alias for min_magnitude."),
    depth: Optional[str] = Query(None, description="Legacy depth-bucket filter."),
    region: str = "All of Japan",
    source: str = "All sources",
    search: str = "",
    include_archive: bool = True,
):
    filters = _query_parameters(
        timeframe, start_time, end_time, days, min_magnitude, max_magnitude,
        min_depth, max_depth, min_mag, depth, region, source, search, include_archive,
    )
    return db.summary(
        **{key: value for key, value in filters.items() if key != "timeframe"},
        bucket_size=_summary_bucket(filters["timeframe"], filters["start"], filters["end"]),
    )


@app.get("/api/events/{event_id}")
@app.get("/api/quakes/{event_id}")
def quake(event_id: str):
    row = db.get_quake(event_id)
    if not row:
        raise HTTPException(404, "Earthquake not found")
    return row


@app.get("/api/events/{event_id}/nisar")
def nisar(event_id: str):
    return {"event_id": event_id, "products": db.nisar_for(event_id)}


app.mount("/overlays", StaticFiles(directory=OVERLAYS), name="overlays")
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")

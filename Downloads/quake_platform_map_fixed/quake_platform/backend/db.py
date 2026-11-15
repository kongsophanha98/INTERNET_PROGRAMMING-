"""SQLAlchemy Core persistence for the earthquake API and ingest worker."""
import os
import threading
import time
from datetime import date, datetime, timedelta, timezone

import pandas as pd
from sqlalchemy import (
    Column, Date, DateTime, Double, Float, ForeignKey, Index, Integer, MetaData,
    String, Table, and_, create_engine, delete, func, inspect, select, text,
)
from sqlalchemy.dialects import postgresql, sqlite

from quake.config import DEPTHS, REGION_GROUPS

DATABASE_URL = os.getenv("DATABASE_URL", "").strip() or "sqlite:///quakes.db"
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql://" + DATABASE_URL[len("postgres://"):]
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len("postgresql://"):]
engine_options = {"pool_pre_ping": True, "future": True}
if DATABASE_URL.startswith("postgresql+psycopg://"):
    engine_options["connect_args"] = {"prepare_threshold": None}
engine = create_engine(DATABASE_URL, **engine_options)
meta = MetaData()
DT = DateTime()

earthquakes = Table(
    "earthquakes", meta,
    Column("id", String(64), primary_key=True),
    Column("time_utc", DT, nullable=False, index=True),
    Column("mag", Float, nullable=False, index=True),
    Column("depth_km", Float, nullable=False),
    Column("lat", Double, nullable=False),
    Column("lon", Double, nullable=False),
    Column("place", String(255), nullable=False),
    Column("region", String(32), nullable=False, index=True),
    Column("source", String(16), nullable=False, index=True),
    Column("updated_at", DT, nullable=False),
    Column("ingested_at", DT, nullable=False),
)
Index("ix_earthquakes_time_mag", earthquakes.c.time_utc, earthquakes.c.mag)
Index("ix_earthquakes_region_time", earthquakes.c.region, earthquakes.c.time_utc)

nisar_products = Table(
    "nisar_products", meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("event_id", String(64), ForeignKey("earthquakes.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("title", String(255), nullable=False),
    Column("product_type", String(32), nullable=False),
    Column("granule_name", String(255)),
    Column("pass_direction", String(12)),
    Column("ref_date", Date),
    Column("sec_date", Date),
    Column("west", Double, nullable=False),
    Column("south", Double, nullable=False),
    Column("east", Double, nullable=False),
    Column("north", Double, nullable=False),
    Column("overlay_file", String(255), nullable=False),
    Column("vmax_cm", Float, nullable=False, default=50.0),
)

sync_log = Table(
    "sync_log", meta,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("source", String(16), nullable=False, index=True),
    Column("started_at", DT, nullable=False),
    Column("finished_at", DT),
    Column("ok", Integer, nullable=False),
    Column("fetched", Integer, nullable=False, default=0),
    Column("stored", Integer, nullable=False, default=0),
    Column("error", String(512)),
    Column("window_start", DT),
    Column("window_end", DT),
    Column("min_magnitude", Float),
)

sync_state = Table(
    "sync_state", meta,
    Column("source", String(16), primary_key=True),
    Column("last_success", DT),
    Column("last_attempt", DT),
    Column("last_error", String(512)),
)

_cache = {}
_cache_lock = threading.Lock()
CACHE_TTL_SECONDS = 60
UPDATE_COLS = ("mag", "depth_km", "place", "region", "updated_at")


def invalidate_cache():
    with _cache_lock:
        _cache.clear()


def cached(key, compute):
    now = time.monotonic()
    with _cache_lock:
        item = _cache.get(key)
        if item and item[0] > now:
            return item[1]
    result = compute()
    with _cache_lock:
        _cache[key] = (now + CACHE_TTL_SECONDS, result)
    return result


def init_db():
    meta.create_all(engine)
    with engine.begin() as conn:
        columns = {column["name"] for column in inspect(conn).get_columns("earthquakes")}
        for name in ("updated_at", "ingested_at"):
            if name not in columns:
                type_sql = DT.compile(dialect=conn.dialect)
                conn.execute(text(f"ALTER TABLE earthquakes ADD COLUMN {name} {type_sql}"))
        migration_time = datetime.now(timezone.utc).replace(tzinfo=None)
        conn.execute(earthquakes.update().where(
            earthquakes.c.updated_at.is_(None)
        ).values(updated_at=migration_time))
        conn.execute(earthquakes.update().where(
            earthquakes.c.ingested_at.is_(None)
        ).values(ingested_at=migration_time))
        indexes = {index["name"] for index in inspect(conn).get_indexes("earthquakes")}
        if "ix_earthquakes_time_mag" not in indexes:
            conn.execute(text("CREATE INDEX ix_earthquakes_time_mag ON earthquakes (time_utc, mag)"))
        if "ix_earthquakes_region_time" not in indexes:
            conn.execute(text("CREATE INDEX ix_earthquakes_region_time ON earthquakes (region, time_utc)"))


def _naive_utc(ts):
    stamp = pd.Timestamp(ts)
    if stamp.tzinfo is not None:
        stamp = stamp.tz_convert("UTC").tz_localize(None)
    return stamp.to_pydatetime()


def _aware_utc(ts):
    if ts.tzinfo is None:
        return ts.replace(tzinfo=timezone.utc)
    return ts.astimezone(timezone.utc)


def to_rows(df):
    """DataFrame in the quake.data COLUMNS shape -> list of database records."""
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    rows = []
    for row in df.to_dict("records"):
        lat, lon = float(row["lat"]), float(row["lon"])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        rows.append(dict(
            id=str(row["id"]), time_utc=_naive_utc(row["time"]), mag=float(row["mag"]),
            depth_km=float(row["depth"]), lat=lat, lon=lon, place=str(row["place"])[:255],
            region=str(row["region"]), source=str(row["source"]), updated_at=now,
            ingested_at=now,
        ))
    return rows


def _upsert_statement(dialect):
    if dialect == "sqlite":
        stmt = sqlite.insert(earthquakes)
        return stmt.on_conflict_do_update(
            index_elements=["id"],
            set_={column: stmt.excluded[column] for column in UPDATE_COLS},
        )
    if dialect == "postgresql":
        stmt = postgresql.insert(earthquakes)
        return stmt.on_conflict_do_update(
            index_elements=["id"],
            set_={column: stmt.excluded[column] for column in UPDATE_COLS},
        )
    raise RuntimeError(f"Unsupported database dialect: {dialect} (use sqlite or postgresql)")


def upsert_quakes(rows):
    if not rows:
        return 0
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    prepared = []
    for raw in rows:
        row = dict(raw)
        lat, lon = float(row["lat"]), float(row["lon"])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        row.setdefault("updated_at", now)
        row.setdefault("ingested_at", now)
        row["time_utc"] = _naive_utc(row["time_utc"])
        prepared.append(row)
    if not prepared:
        return 0
    with engine.begin() as conn:
        conn.execute(_upsert_statement(conn.dialect.name), prepared)
    invalidate_cache()
    return len(prepared)


def merge_ingest(incoming, start, end, allow_prune=True):
    """Merge a fetched window with database rows and safely persist dedupe results."""
    from .dedupe import deduplicate_records

    start_utc, end_utc = _naive_utc(start), _naive_utc(end)
    margin = timedelta(seconds=90)
    start_db, end_db = start_utc - margin, end_utc + margin
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    normalized = []
    for raw in incoming:
        row = dict(raw)
        row["time_utc"] = _naive_utc(row["time_utc"])
        row["lat"], row["lon"] = float(row["lat"]), float(row["lon"])
        if not (-90 <= row["lat"] <= 90 and -180 <= row["lon"] <= 180):
            continue
        row["mag"], row["depth_km"] = float(row["mag"]), float(row["depth_km"])
        row["place"] = str(row["place"])[:255]
        row.setdefault("updated_at", now)
        row.setdefault("ingested_at", now)
        normalized.append(row)

    with engine.begin() as conn:
        existing_rows = conn.execute(
            select(earthquakes).where(
                earthquakes.c.time_utc >= start_db,
                earthquakes.c.time_utc <= end_db,
            )
        ).mappings().all()
        existing_by_id = {row["id"]: dict(row) for row in existing_rows}
        incoming_ids = set()
        changed_ids = set()
        for row in normalized:
            event_id = row["id"]
            incoming_ids.add(event_id)
            existing = existing_by_id.get(event_id)
            if existing:
                revised = any(existing[column] != row[column] for column in ("mag", "depth_km", "place", "region"))
                row["time_utc"] = existing["time_utc"]
                row["source"] = existing["source"]
                row["ingested_at"] = existing["ingested_at"]
                row["updated_at"] = now if revised else existing["updated_at"]
                if revised:
                    changed_ids.add(event_id)
                existing_by_id[event_id] = row
            else:
                existing_by_id[event_id] = row

        candidates = list(existing_by_id.values())
        winners, replaced = deduplicate_records(candidates)
        winner_ids = {row["id"] for row in winners}
        rows_to_upsert = [
            row for row in winners
            if row["source"] != "Archive" and row["id"] in incoming_ids
        ]
        if rows_to_upsert:
            conn.execute(_upsert_statement(conn.dialect.name), rows_to_upsert)

        existing_ids = set(existing_by_id)
        loser_ids = {
            row["id"] for row in replaced
            if row["id"] in existing_ids and row["source"] != "Archive"
        }
        deleted_count = 0
        if allow_prune and loser_ids:
            loser_list = list(loser_ids)
            for offset in range(0, len(loser_list), 500):
                result = conn.execute(delete(earthquakes).where(
                    earthquakes.c.id.in_(loser_list[offset:offset + 500]),
                    earthquakes.c.source != "Archive",
                    earthquakes.c.time_utc >= start_db,
                    earthquakes.c.time_utc <= end_db,
                ))
                deleted_count += max(result.rowcount or 0, 0)

    invalidate_cache()
    stored_by_source = {}
    for row in winners:
        if row["id"] in incoming_ids:
            stored_by_source[row["source"]] = stored_by_source.get(row["source"], 0) + 1
    return {
        "stored": len(rows_to_upsert),
        "stored_by_source": stored_by_source,
        "pruned": deleted_count,
        "winner_ids": winner_ids,
        "changed_ids": changed_ids,
    }


def _quake(row):
    stamp = _aware_utc(row["time_utc"])
    return dict(
        id=row["id"], time=stamp.isoformat(timespec="seconds").replace("+00:00", "Z"),
        mag=row["mag"], depth=row["depth_km"], lat=row["lat"], lon=row["lon"],
        place=row["place"], region=row["region"], source=row["source"],
    )


def _filters(start, end, min_magnitude, max_magnitude, min_depth, max_depth,
             region, source, search, include_archive):
    t = earthquakes.c
    conditions = [
        t.time_utc >= _naive_utc(start),
        t.time_utc < _naive_utc(end),
        t.mag >= min_magnitude,
        t.depth_km >= min_depth,
    ]
    if max_magnitude is not None:
        conditions.append(t.mag <= max_magnitude)
    if max_depth is not None:
        conditions.append(t.depth_km <= max_depth)
    if region != "All of Japan":
        members = REGION_GROUPS.get(region)
        conditions.append(t.region.in_(members) if members else t.region == region)
    if source != "All sources":
        conditions.append(t.source == source)
    if not include_archive:
        conditions.append(t.source != "Archive")
    if search:
        escaped = search.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        conditions.append(func.lower(t.place).like(f"%{escaped}%", escape="\\"))
    return conditions


def _cache_filter_key(start, end, min_magnitude, max_magnitude, min_depth, max_depth,
                      region, source, search, include_archive):
    return (
        _naive_utc(start).isoformat(), _naive_utc(end).isoformat(), min_magnitude,
        max_magnitude, min_depth, max_depth, region, source, search, include_archive,
    )


def coverage(start, end, min_magnitude=0, max_magnitude=None, min_depth=0, max_depth=None,
             region="All of Japan", source="All sources", search="", include_archive=True):
    cache_key = ("coverage",) + _cache_filter_key(
        start, end, min_magnitude, max_magnitude, min_depth, max_depth,
        region, source, search, include_archive,
    )

    def calculate():
        conditions = _filters(
            start, end, min_magnitude, max_magnitude, min_depth, max_depth,
            region, source, search, include_archive,
        )
        with engine.connect() as conn:
            first_last = conn.execute(select(
                func.min(earthquakes.c.time_utc), func.max(earthquakes.c.time_utc)
            ).where(and_(*conditions))).one()
            day_rows = conn.execute(
                select(func.date(earthquakes.c.time_utc)).where(and_(*conditions))
                .group_by(func.date(earthquakes.c.time_utc))
            ).scalars().all()
        start_date, end_date = _aware_utc(start).date(), _aware_utc(end).date()
        end_at_midnight = _aware_utc(end).time().replace(tzinfo=None) == datetime.min.time()
        stop_date = end_date if end_at_midnight else end_date + timedelta(days=1)
        all_days = []
        current = start_date
        while current < stop_date:
            all_days.append(current)
            current += timedelta(days=1)
        present = set()
        for value in day_rows:
            if isinstance(value, datetime):
                present.add(value.date())
            elif isinstance(value, date):
                present.add(value)
            elif isinstance(value, str):
                present.add(date.fromisoformat(value))
        gaps = [day.isoformat() for day in all_days if day not in present]
        return {
            "first_event": _aware_utc(first_last[0]).isoformat().replace("+00:00", "Z") if first_last[0] else None,
            "last_event": _aware_utc(first_last[1]).isoformat().replace("+00:00", "Z") if first_last[1] else None,
            "days_with_data": len(present),
            "days_in_window": len(all_days),
            "gaps": gaps,
            "complete": not gaps,
        }

    return cached(cache_key, calculate)


def query_quakes(start, end, min_magnitude=4.0, max_magnitude=None, min_depth=0,
                 max_depth=None, region="All of Japan", source="All sources", search="",
                 include_archive=True, limit=500, offset=0, order="time_desc"):
    conditions = _filters(
        start, end, min_magnitude, max_magnitude, min_depth, max_depth,
        region, source, search, include_archive,
    )
    ordering = earthquakes.c.time_utc.desc() if order == "time_desc" else earthquakes.c.time_utc.asc()
    with engine.connect() as conn:
        total = conn.execute(select(func.count()).select_from(earthquakes).where(and_(*conditions))).scalar_one()
        rows = conn.execute(
            select(earthquakes).where(and_(*conditions)).order_by(ordering, earthquakes.c.id)
            .limit(limit).offset(offset)
        ).mappings().all()
    cache_values = dict(
        start=start, end=end, min_magnitude=min_magnitude, max_magnitude=max_magnitude,
        min_depth=min_depth, max_depth=max_depth, region=region, source=source,
        search=search, include_archive=include_archive,
    )
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "window": {
            "start": _aware_utc(start).isoformat().replace("+00:00", "Z"),
            "end": _aware_utc(end).isoformat().replace("+00:00", "Z"),
        },
        "coverage": coverage(**cache_values),
        "quakes": [_quake(row) for row in rows],
    }


def _bucket_expression(conn, bucket_size):
    column = earthquakes.c.time_utc
    if conn.dialect.name == "postgresql":
        if bucket_size == "hour":
            return func.date_trunc("hour", column)
        if bucket_size == "week":
            return func.date_trunc("week", column)
        return func.date(column)
    if bucket_size == "hour":
        return func.strftime("%Y-%m-%d %H:00:00", column)
    if bucket_size == "week":
        return func.date(column, text("'-' || ((CAST(strftime('%w', time_utc) AS INTEGER) + 6) % 7) || ' days'"))
    return func.date(column)


def summary(start, end, min_magnitude=4.0, max_magnitude=None, min_depth=0,
            max_depth=None, region="All of Japan", source="All sources", search="",
            include_archive=True, bucket_size=None):
    resolved_bucket = bucket_size or (
        "hour" if end - start <= timedelta(days=1)
        else "week" if end - start >= timedelta(days=300)
        else "day"
    )
    cache_key = ("summary",) + _cache_filter_key(
        start, end, min_magnitude, max_magnitude, min_depth, max_depth,
        region, source, search, include_archive,
    ) + (resolved_bucket,)

    def calculate():
        conditions = _filters(
            start, end, min_magnitude, max_magnitude, min_depth, max_depth,
            region, source, search, include_archive,
        )
        with engine.connect() as conn:
            aggregates = conn.execute(select(
                func.count(), func.max(earthquakes.c.mag), func.avg(earthquakes.c.mag)
            ).where(and_(*conditions))).one()
            latest_row = conn.execute(
                select(earthquakes).where(and_(*conditions))
                .order_by(earthquakes.c.time_utc.desc()).limit(1)
            ).mappings().first()
            bucket_expr = _bucket_expression(conn, resolved_bucket)
            bucket_rows = conn.execute(select(
                bucket_expr.label("t"),
                func.count().label("count"),
                func.max(earthquakes.c.mag).label("max_mag"),
            ).where(and_(*conditions)).group_by(bucket_expr).order_by(bucket_expr)).all()
        return {
            "count": aggregates[0],
            "max_mag": aggregates[1],
            "avg_mag": float(aggregates[2]) if aggregates[2] is not None else None,
            "latest": _quake(latest_row) if latest_row else None,
            "buckets": [
                {"t": value[0].isoformat() if hasattr(value[0], "isoformat") else str(value[0]),
                 "count": value[1], "max_mag": value[2]}
                for value in bucket_rows
            ],
            "bucket_size": resolved_bucket,
        }

    return cached(cache_key, calculate)


def get_quake(event_id):
    with engine.connect() as conn:
        row = conn.execute(select(earthquakes).where(earthquakes.c.id == event_id)).mappings().first()
    return _quake(row) if row else None


def nisar_for(event_id):
    p = nisar_products.c
    with engine.connect() as conn:
        rows = conn.execute(select(nisar_products).where(p.event_id == event_id).order_by(p.id)).all()
    return [dict(
        id=row.id, title=row.title, product_type=row.product_type, granule=row.granule_name,
        pass_direction=row.pass_direction,
        ref_date=row.ref_date.isoformat() if row.ref_date else None,
        sec_date=row.sec_date.isoformat() if row.sec_date else None,
        bounds=[[row.south, row.west], [row.north, row.east]],
        image_url=f"/overlays/{row.overlay_file}", vmax_cm=row.vmax_cm,
    ) for row in rows]


def add_nisar_product(**values):
    with engine.begin() as conn:
        conn.execute(nisar_products.insert().values(**values))


def record_sync(source, started_at, finished_at, ok, fetched=0, stored=0, error=None,
                window_start=None, window_end=None, min_magnitude=None, update_state=True):
    started_db = _naive_utc(started_at)
    finished_db = _naive_utc(finished_at) if finished_at else None
    with engine.begin() as conn:
        conn.execute(sync_log.insert().values(
            source=source, started_at=started_db, finished_at=finished_db, ok=int(ok),
            fetched=fetched, stored=stored, error=(error or None),
            window_start=_naive_utc(window_start) if window_start else None,
            window_end=_naive_utc(window_end) if window_end else None,
            min_magnitude=min_magnitude,
        ))
        if update_state:
            state = conn.execute(select(sync_state).where(sync_state.c.source == source)).mappings().first()
            values = {
                "source": source,
                "last_attempt": finished_db,
                "last_error": error[:512] if error else None,
            }
            if ok:
                values["last_success"] = finished_db
            if state:
                conn.execute(sync_state.update().where(sync_state.c.source == source).values(**values))
            else:
                values.setdefault("last_success", None)
                conn.execute(sync_state.insert().values(**values))


def _timestamp_output(value):
    return _aware_utc(value).isoformat(timespec="seconds").replace("+00:00", "Z") if value else None


def get_status(ingest_interval_sec):
    with engine.connect() as conn:
        states = {
            row["source"]: dict(row)
            for row in conn.execute(select(sync_state)).mappings()
        }
        counts = dict(conn.execute(
            select(earthquakes.c.source, func.count()).group_by(earthquakes.c.source)
        ).all())
    sources = {}
    for name in ("USGS", "JMA", "EMSC"):
        state = states.get(name, {})
        sources[name] = {
            "ok": (state.get("last_error") is None) if state.get("last_attempt") else None,
            "last_success": _timestamp_output(state.get("last_success")),
            "last_attempt": _timestamp_output(state.get("last_attempt")),
            "error": state.get("last_error"),
            "count": counts.get(name, 0),
        }
    successes = [
        state.get("last_success") for state in states.values() if state.get("last_success")
    ]
    latest = max(successes) if successes else None
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    stale = latest is None or latest < now - timedelta(seconds=3 * ingest_interval_sec)
    return {
        "sources": sources,
        "last_success": _timestamp_output(latest),
        "stale": stale,
    }


def get_meta_coverage():
    with engine.connect() as conn:
        first, last = conn.execute(select(
            func.min(earthquakes.c.time_utc), func.max(earthquakes.c.time_utc)
        )).one()
        count = conn.execute(select(func.count()).select_from(earthquakes)).scalar_one()
    return {
        "first_event": _timestamp_output(first),
        "last_event": _timestamp_output(last),
        "count": count,
    }


def has_successful_chunk(source, start, end, min_magnitude):
    with engine.connect() as conn:
        return conn.execute(select(sync_log.c.id).where(
            sync_log.c.source == source,
            sync_log.c.window_start == _naive_utc(start),
            sync_log.c.window_end == _naive_utc(end),
            sync_log.c.min_magnitude == min_magnitude,
            sync_log.c.ok == 1,
        ).limit(1)).first() is not None

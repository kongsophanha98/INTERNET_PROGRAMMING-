"""Offline API and persistence tests. All earthquake rows below are FIXTURE data."""
import os
import tempfile
from datetime import datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp(prefix='quake-api-test-')}\\test.db"
os.environ["INGEST"] = "0"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select, text

from backend import db
from backend.main import app
from backend.timeframes import resolve
from ingest import worker

UTC = timezone.utc
FIXED_NOW = datetime(2024, 2, 29, 12, 0, tzinfo=UTC)
FIXTURE = "FIXTURE data - "


def fixture_row(event_id, event_time, *, mag=4.5, depth=20, region="Kanto",
                source="USGS", place="FIXTURE data - Tokyo"):
    return {
        "id": event_id,
        "time_utc": event_time,
        "mag": mag,
        "depth_km": depth,
        "lat": 35.0,
        "lon": 139.0,
        "place": place,
        "region": region,
        "source": source,
    }


@pytest.fixture
def client(monkeypatch):
    db.init_db()
    with db.engine.begin() as conn:
        conn.execute(db.nisar_products.delete())
        conn.execute(db.sync_log.delete())
        conn.execute(db.sync_state.delete())
        conn.execute(db.earthquakes.delete())
    db.invalidate_cache()
    with TestClient(app) as test_client:
        yield test_client


def insert_rows(rows):
    assert db.upsert_quakes(rows) == len(rows)


def custom_query(client, start, end, **params):
    query = {
        "timeframe": "custom",
        "start_time": start.isoformat(),
        "end_time": end.isoformat(),
        "min_magnitude": -2,
    }
    query.update(params)
    return client.get("/api/quakes", params=query)


def test_health_meta_and_event_aliases(client, monkeypatch):
    monkeypatch.setattr("backend.main.MAPTILER_KEY", "")
    event_time = FIXED_NOW - timedelta(hours=1)
    insert_rows([fixture_row("FIXTURE-event", event_time, mag=6.5)])
    assert client.get("/api/health").json() == {"ok": True}
    meta = client.get("/api/meta").json()
    assert meta["map"] == {
        "provider": "osm",
        "url_template": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        "attribution": "© OpenStreetMap contributors",
    }
    assert "Eastern Japan" in meta["regions"]
    assert "Western Japan" in meta["regions"]
    assert meta["coverage"]["count"] == 1
    assert client.get("/api/events/FIXTURE-event").json()["source"] == "USGS"
    assert client.get("/api/quakes/FIXTURE-event").json()["region"] == "Kanto"
    assert client.get("/api/events/FIXTURE-event/nisar").json()["products"] == []
    assert client.get("/api/quakes/missing").status_code == 404


def test_meta_uses_maptiler_when_key_is_configured(client, monkeypatch):
    monkeypatch.setattr("backend.main.MAPTILER_KEY", "fixture-key")
    assert client.get("/api/meta").json()["map"] == {
        "provider": "maptiler",
        "url_template": "https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=fixture-key",
        "attribution": "© MapTiler © OpenStreetMap contributors",
    }


def test_each_named_timeframe_uses_exact_inclusive_exclusive_boundaries(client, monkeypatch):
    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return FIXED_NOW if tz else FIXED_NOW.replace(tzinfo=None)

    monkeypatch.setattr("backend.main.datetime", FrozenDateTime)
    for timeframe in ("24h", "7d", "30d", "90d", "12m"):
        start, end = resolve(timeframe, now_utc=FIXED_NOW)
        with db.engine.begin() as conn:
            conn.execute(db.earthquakes.delete())
        insert_rows([
            fixture_row(f"FIXTURE-{timeframe}-before", start - timedelta(seconds=1)),
            fixture_row(f"FIXTURE-{timeframe}-start", start + timedelta(seconds=1)),
            fixture_row(f"FIXTURE-{timeframe}-end", end - timedelta(seconds=1)),
            fixture_row(f"FIXTURE-{timeframe}-after", end),
        ])
        response = client.get("/api/quakes", params={
            "timeframe": timeframe, "min_magnitude": -2,
        })
        assert response.status_code == 200
        result = response.json()
        assert result["window"]["start"] == start.isoformat().replace("+00:00", "Z")
        assert result["window"]["end"] == end.isoformat().replace("+00:00", "Z")
        assert {row["id"] for row in result["quakes"]} == {
            f"FIXTURE-{timeframe}-start", f"FIXTURE-{timeframe}-end",
        }


def test_custom_timeframe_validation_returns_422(client, monkeypatch):
    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2024, 1, 5, tzinfo=UTC)
            return fixed if tz else fixed.replace(tzinfo=None)

    monkeypatch.setattr("backend.main.datetime", FrozenDateTime)
    valid = {
        "timeframe": "custom",
        "start_time": "2024-01-01T00:00:00Z",
        "end_time": "2024-01-02T00:00:00Z",
    }
    assert client.get("/api/quakes", params=valid).status_code == 200
    for params in (
        {"timeframe": "custom", "start_time": valid["start_time"]},
        {**valid, "start_time": "not-a-date"},
        {**valid, "start_time": "2024-01-02T00:00:00Z"},
        {**valid, "end_time": "2024-01-05T00:00:06Z"},
        {
            **valid,
            "start_time": "2000-01-01T00:00:00Z",
            "end_time": "2024-01-02T00:00:00Z",
        },
        {**valid, "start_time": "2024-01-01T00:00:00"},
    ):
        assert client.get("/api/quakes", params=params).status_code == 422
    assert client.get("/api/quakes", params={"timeframe": "unknown"}).status_code == 422


def test_calendar_12_month_window_handles_leap_day(client, monkeypatch):
    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return FIXED_NOW if tz else FIXED_NOW.replace(tzinfo=None)

    monkeypatch.setattr("backend.main.datetime", FrozenDateTime)
    response = client.get("/api/quakes", params={"timeframe": "12m", "min_magnitude": -2})
    assert response.status_code == 200
    assert response.json()["window"]["start"] == "2023-02-28T12:00:00Z"


def test_filters_composites_archive_search_and_pagination(client):
    now = datetime.now(UTC)
    start, end = now - timedelta(days=7), now
    insert_rows([
        fixture_row("FIXTURE-east-match", now - timedelta(days=1), mag=4.2, depth=80,
                    region="Tohoku", place="FIXTURE data - Al%_pha"),
        fixture_row("FIXTURE-east-too-deep", now - timedelta(days=1), mag=4.2, depth=101,
                    region="Kanto", place="FIXTURE data - Alpha"),
        fixture_row("FIXTURE-west", now - timedelta(days=1), mag=4.2, depth=40,
                    region="Kyushu", place="FIXTURE data - Alpha"),
        fixture_row("FIXTURE-low", now - timedelta(days=1), mag=3.9, depth=40,
                    region="Hokkaido", place="FIXTURE data - Alpha"),
        fixture_row("FIXTURE-archive-old", now - timedelta(days=10), mag=7.0,
                    source="Archive", region="Kanto"),
        fixture_row("FIXTURE-archive-new", now - timedelta(hours=12), mag=7.0,
                    source="Archive", region="Kyushu"),
    ])

    archive_outside = client.get("/api/quakes", params={"days": 1, "min_mag": 6.5}).json()
    assert "FIXTURE-archive-old" not in {row["id"] for row in archive_outside["quakes"]}
    assert "FIXTURE-archive-new" in {row["id"] for row in archive_outside["quakes"]}
    range_response = custom_query(
        client, start, end, min_magnitude=4, max_magnitude=4.5, max_depth=100,
        region="Eastern Japan",
    ).json()
    assert {row["id"] for row in range_response["quakes"]} == {"FIXTURE-east-match"}

    western = custom_query(client, start, end, min_magnitude=4, region="Western Japan").json()
    assert {row["id"] for row in western["quakes"]} == {
        "FIXTURE-west", "FIXTURE-archive-new",
    }
    escaped_search = custom_query(client, start, end, search="Al%_pha", min_magnitude=4).json()
    assert {row["id"] for row in escaped_search["quakes"]} == {"FIXTURE-east-match"}

    page_one = custom_query(client, start, end, min_magnitude=4, limit=2, offset=0).json()
    page_two = custom_query(client, start, end, min_magnitude=4, limit=2, offset=2).json()
    assert page_one["total"] == 4
    assert len(page_one["quakes"]) == len(page_two["quakes"]) == 2
    assert not ({row["id"] for row in page_one["quakes"]} & {row["id"] for row in page_two["quakes"]})
    assert page_one["limit"] == 2 and page_one["offset"] == 0


def test_combined_7_day_eastern_japan_magnitude_and_depth_filters(client, monkeypatch):
    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return FIXED_NOW if tz else FIXED_NOW.replace(tzinfo=None)

    monkeypatch.setattr("backend.main.datetime", FrozenDateTime)
    insert_rows([
        fixture_row("FIXTURE-combined-keep", FIXED_NOW - timedelta(days=1), mag=4.2,
                    depth=100, region="Chubu"),
        fixture_row("FIXTURE-combined-mag", FIXED_NOW - timedelta(days=1), mag=3.9,
                    depth=20, region="Tohoku"),
        fixture_row("FIXTURE-combined-depth", FIXED_NOW - timedelta(days=1), mag=4.5,
                    depth=101, region="Kanto"),
        fixture_row("FIXTURE-combined-region", FIXED_NOW - timedelta(days=1), mag=4.5,
                    depth=20, region="Kyushu"),
    ])
    result = client.get("/api/quakes", params={
        "timeframe": "7d", "min_magnitude": 4, "max_depth": 100,
        "region": "Eastern Japan",
    }).json()
    assert [row["id"] for row in result["quakes"]] == ["FIXTURE-combined-keep"]


def test_validation_empty_results_and_legacy_depth_alias(client):
    start, end = FIXED_NOW - timedelta(days=1), FIXED_NOW
    for params in (
        {"min_magnitude": 5, "max_magnitude": 4},
        {"min_depth": 80, "max_depth": 20},
        {"min_depth": -1},
        {"max_depth": 1001},
        {"min_magnitude": -3},
        {"max_magnitude": 11},
        {"region": "not-a-region"},
        {"source": "not-a-source"},
        {"order": "random"},
        {"limit": 5001},
        {"offset": -1},
    ):
        assert custom_query(client, start, end, **params).status_code == 422

    empty = custom_query(client, start, end).json()
    assert empty["total"] == 0
    assert empty["quakes"] == []
    assert empty["coverage"]["first_event"] is None
    assert empty["coverage"]["last_event"] is None
    assert empty["coverage"]["days_with_data"] == 0
    assert len(empty["coverage"]["gaps"]) == empty["coverage"]["days_in_window"]

    insert_rows([fixture_row("FIXTURE-shallow", FIXED_NOW - timedelta(hours=1), depth=29.5)])
    shallow = custom_query(client, start, end, depth="Shallow (under 30 km)").json()
    assert [row["id"] for row in shallow["quakes"]] == ["FIXTURE-shallow"]
    below_minimum = custom_query(client, start, end, min_depth=30).json()
    assert below_minimum["total"] == 0


def test_ingestion_rejects_out_of_range_coordinates(client):
    row = fixture_row("FIXTURE-invalid-coordinate", FIXED_NOW)
    row["lat"] = 91
    assert db.upsert_quakes([row]) == 0
    with db.engine.connect() as conn:
        assert conn.execute(select(db.earthquakes.c.id)).all() == []


def test_summary_uses_same_filters_as_quakes(client):
    start, end = FIXED_NOW - timedelta(days=7), FIXED_NOW
    insert_rows([
        fixture_row("FIXTURE-sum-1", FIXED_NOW - timedelta(days=1), mag=4.2, depth=20, region="Kanto"),
        fixture_row("FIXTURE-sum-2", FIXED_NOW - timedelta(days=2), mag=5.1, depth=50, region="Tohoku"),
        fixture_row("FIXTURE-sum-3", FIXED_NOW - timedelta(days=3), mag=3.5, depth=20, region="Kyushu"),
    ])
    params = {
        "timeframe": "custom", "start_time": start.isoformat(), "end_time": end.isoformat(),
        "min_magnitude": 4, "max_depth": 30, "region": "Eastern Japan",
    }
    quakes = client.get("/api/quakes", params=params).json()
    summary = client.get("/api/summary", params=params).json()
    assert summary["count"] == quakes["total"] == 1
    assert summary["max_mag"] == pytest.approx(4.2)
    assert summary["avg_mag"] == pytest.approx(4.2)
    assert summary["latest"]["id"] == "FIXTURE-sum-1"
    assert summary["bucket_size"] == "day"
    assert sum(bucket["count"] for bucket in summary["buckets"]) == summary["count"]


def test_summary_bucket_sizes_follow_timeframe(client, monkeypatch):
    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return FIXED_NOW if tz else FIXED_NOW.replace(tzinfo=None)

    monkeypatch.setattr("backend.main.datetime", FrozenDateTime)
    for timeframe, expected in (("24h", "hour"), ("7d", "day"), ("90d", "day"), ("12m", "week")):
        result = client.get("/api/summary", params={
            "timeframe": timeframe, "min_magnitude": -2,
        })
        assert result.status_code == 200
        assert result.json()["bucket_size"] == expected


def test_priority_dedupe_idempotency_revision_and_archive_preservation(client):
    now = FIXED_NOW - timedelta(hours=2)
    insert_rows([
        fixture_row("FIXTURE-archive-dup", now, source="Archive", mag=5.0),
    ])
    db.merge_ingest([
        fixture_row("FIXTURE-jma", now + timedelta(seconds=20), source="JMA", mag=5.1),
        fixture_row("FIXTURE-usgs", now, source="USGS", mag=5.0),
    ], now - timedelta(minutes=5), now + timedelta(minutes=5))
    with db.engine.connect() as conn:
        rows = conn.execute(select(db.earthquakes)).mappings().all()
    assert {row["id"] for row in rows} == {"FIXTURE-usgs", "FIXTURE-archive-dup"}

    first = fixture_row("FIXTURE-revision", now, source="EMSC", mag=4.0, place="FIXTURE data - old")
    first["lat"], first["lon"] = 40.0, 145.0
    db.merge_ingest([first], now - timedelta(minutes=5), now + timedelta(minutes=5))
    revised = fixture_row(
        "FIXTURE-revision", now + timedelta(seconds=10), source="USGS",
        mag=5.4, depth=45, region="Tohoku", place="FIXTURE data - revised",
    )
    revised["lat"], revised["lon"] = 40.0, 145.0
    db.merge_ingest([revised], now - timedelta(minutes=5), now + timedelta(minutes=5))
    db.merge_ingest([revised], now - timedelta(minutes=5), now + timedelta(minutes=5))
    with db.engine.connect() as conn:
        row = conn.execute(select(db.earthquakes).where(
            db.earthquakes.c.id == "FIXTURE-revision"
        )).mappings().one()
        count = conn.execute(select(db.earthquakes.c.id).where(
            db.earthquakes.c.id == "FIXTURE-revision"
        )).all()
    assert len(count) == 1
    assert row["mag"] == pytest.approx(5.4)
    assert row["depth_km"] == pytest.approx(45)
    assert row["time_utc"] == now.replace(tzinfo=None)
    assert row["source"] == "EMSC"
    assert row["place"] == "FIXTURE data - revised"


def test_failed_source_does_not_prune_or_overwrite_last_success(client, monkeypatch):
    now = FIXED_NOW - timedelta(hours=1)
    prior_success = FIXED_NOW - timedelta(days=3)
    db.record_sync("USGS", prior_success, prior_success, True)
    insert_rows([fixture_row("FIXTURE-old-emsc", now, source="EMSC")])
    monkeypatch.setattr(worker, "_fetch_usgs", lambda *args: (_ for _ in ()).throw(RuntimeError("fixture failure")))
    monkeypatch.setattr(
        worker, "_fetch_jma",
        lambda start, end, min_mag: [fixture_row("FIXTURE-jma-new", now + timedelta(seconds=15), source="JMA")],
    )

    result = worker.ingest_range(
        now - timedelta(minutes=5), now + timedelta(minutes=5),
        sources=("USGS", "JMA"), min_mag=2.5,
    )
    assert result["USGS"]["ok"] is False
    assert result["JMA"]["ok"] is True
    with db.engine.connect() as conn:
        ids = {row[0] for row in conn.execute(select(db.earthquakes.c.id))}
        state = conn.execute(select(db.sync_state).where(db.sync_state.c.source == "USGS")).mappings().one()
    assert {"FIXTURE-old-emsc", "FIXTURE-jma-new"} <= ids
    assert state["last_success"] == prior_success.replace(tzinfo=None)
    assert state["last_error"] == "fixture failure"


def test_backfill_resumes_successful_provider_chunks(client, monkeypatch):
    start = datetime(2025, 1, 1, 12, tzinfo=UTC)
    end = start + timedelta(days=15)
    chunks = list(worker._chunks(start, end, 7))
    assert len(chunks) == 3
    db.record_sync(
        "USGS", start, start, True, window_start=chunks[1][0],
        window_end=chunks[1][1], min_magnitude=2.5,
    )
    fetched = []

    def fetch(chunk_start, chunk_end, min_mag):
        fetched.append((chunk_start, chunk_end))
        return []

    monkeypatch.setattr(worker, "_fetch_usgs", fetch)
    report = worker.ingest_range(
        start, end, sources=("USGS",), min_mag=2.5, resume=True,
    )
    assert report["USGS"]["ok"] is True
    assert len(fetched) == 2
    assert chunks[1] not in fetched


def test_status_stale_and_schema_migrates_existing_database(client, monkeypatch):
    old = FIXED_NOW - timedelta(days=10)
    db.record_sync("USGS", old, old, True)
    assert client.get("/api/status").json()["stale"] is True
    assert client.get("/api/status").json()["sources"]["USGS"]["last_success"].startswith("2024-02-19")
    recent = datetime.now(UTC)
    db.record_sync("USGS", recent, recent, True)
    assert client.get("/api/status").json()["stale"] is False

    path = tempfile.mktemp(prefix="quake-legacy-", suffix=".db")
    legacy = create_engine(f"sqlite:///{path}", future=True)
    with legacy.begin() as conn:
        conn.execute(text(
            "CREATE TABLE earthquakes (id VARCHAR(64) PRIMARY KEY, time_utc DATETIME NOT NULL, "
            "mag FLOAT NOT NULL, depth_km FLOAT NOT NULL, lat DOUBLE NOT NULL, lon DOUBLE NOT NULL, "
            "place VARCHAR(255) NOT NULL, region VARCHAR(32) NOT NULL, source VARCHAR(16) NOT NULL)"
        ))
        conn.execute(text(
            "INSERT INTO earthquakes VALUES ('FIXTURE-legacy', '2020-01-01 00:00:00', "
            "4.0, 10.0, 35.0, 139.0, 'FIXTURE data - preserved', 'Kanto', 'Archive')"
        ))
    original_engine = db.engine
    monkeypatch.setattr(db, "engine", legacy)
    try:
        db.init_db()
        columns = {column["name"] for column in inspect(legacy).get_columns("earthquakes")}
        indexes = {index["name"] for index in inspect(legacy).get_indexes("earthquakes")}
        with legacy.connect() as conn:
            row = conn.execute(text(
                "SELECT id, updated_at, ingested_at FROM earthquakes WHERE id='FIXTURE-legacy'"
            )).one()
        assert {"updated_at", "ingested_at"} <= columns
        assert {"ix_earthquakes_time_mag", "ix_earthquakes_region_time"} <= indexes
        assert row[0] == "FIXTURE-legacy"
        assert row[1] == row[2]
        assert row[1] != "2020-01-01 00:00:00"
    finally:
        monkeypatch.setattr(db, "engine", original_engine)
        legacy.dispose()

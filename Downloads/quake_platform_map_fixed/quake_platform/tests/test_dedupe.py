"""Backend priority dedupe tests using explicitly labelled FIXTURE data."""
from datetime import datetime, timedelta, timezone

from backend.dedupe import deduplicate_records


def fixture(event_id, seconds, source, lat=35.0, lon=139.0):
    return {
        "id": f"FIXTURE-{event_id}",
        "time_utc": datetime(2026, 7, 28, tzinfo=timezone.utc) + timedelta(seconds=seconds),
        "mag": 5.0,
        "depth_km": 10.0,
        "lat": lat,
        "lon": lon,
        "place": f"FIXTURE data - {event_id}",
        "region": "Kanto",
        "source": source,
    }


def test_priority_wins_even_when_its_event_time_is_later():
    winners, replaced = deduplicate_records([
        fixture("jma", 0, "JMA"),
        fixture("usgs", 30, "USGS"),
        fixture("emsc", 20, "EMSC"),
    ])
    assert [row["id"] for row in winners] == ["FIXTURE-usgs"]
    assert {row["id"] for row in replaced} == {"FIXTURE-jma", "FIXTURE-emsc"}


def test_source_priority_is_usgs_then_jma_then_emsc_then_archive():
    for winner, loser in (("USGS", "JMA"), ("JMA", "EMSC"), ("EMSC", "Archive")):
        rows = [fixture(winner, 0, winner), fixture(loser, 1, loser)]
        winners, _ = deduplicate_records(rows)
        assert len(winners) == 1
        assert winners[0]["source"] == winner
    winners, _ = deduplicate_records([
        fixture("archive-1", 0, "Archive"),
        fixture("archive-2", 1, "Archive", lat=36.0),
    ])
    assert len(winners) == 2


def test_events_outside_time_or_distance_tolerance_are_not_merged():
    winners, _ = deduplicate_records([
        fixture("first", 0, "USGS"),
        fixture("time-outside", 91, "JMA"),
        fixture("distance-outside", 10, "EMSC", lat=35.46),
    ])
    assert len(winners) == 3

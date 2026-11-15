"""Priority-first earthquake matching for backend ingestion."""
from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, Iterable, List, Tuple


SOURCE_PRIORITY = {"USGS": 0, "JMA": 1, "EMSC": 2, "Archive": 3}
TIME_TOLERANCE_SECONDS = 90
DISTANCE_TOLERANCE_DEGREES = 0.45


def _as_utc(value):
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def deduplicate_records(records: Iterable[Dict]) -> Tuple[List[Dict], List[Dict]]:
    """Return priority winners and the matching rows they replace."""
    ordered = sorted(
        (dict(record) for record in records),
        key=lambda row: (
            SOURCE_PRIORITY.get(row["source"], 99),
            _as_utc(row["time_utc"]),
            row["id"],
        ),
    )
    kept = []
    replaced = []
    time_buckets = defaultdict(list)
    for row in ordered:
        event_time = _as_utc(row["time_utc"])
        event_seconds = event_time.timestamp()
        bucket = int(event_seconds // TIME_TOLERANCE_SECONDS)
        duplicate = None
        for bucket_number in range(bucket - 1, bucket + 2):
            for prior in time_buckets[bucket_number]:
                if (
                    abs(event_seconds - _as_utc(prior["time_utc"]).timestamp()) <= TIME_TOLERANCE_SECONDS
                    and abs(float(row["lat"]) - float(prior["lat"])) <= DISTANCE_TOLERANCE_DEGREES
                    and abs(float(row["lon"]) - float(prior["lon"])) <= DISTANCE_TOLERANCE_DEGREES
                ):
                    duplicate = prior
                    break
            if duplicate is not None:
                break
        if duplicate is None:
            kept.append(row)
            time_buckets[bucket].append(row)
        else:
            replaced.append(row)
    return kept, replaced

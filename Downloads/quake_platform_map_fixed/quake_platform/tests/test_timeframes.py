"""UTC and calendar-boundary tests for API time windows."""
from datetime import datetime, timedelta, timezone

import pytest

from backend.timeframes import resolve


UTC = timezone.utc


@pytest.mark.parametrize(
    ("timeframe", "expected_start"),
    [
        ("24h", datetime(2024, 2, 28, 12, tzinfo=UTC)),
        ("7d", datetime(2024, 2, 22, 12, tzinfo=UTC)),
        ("30d", datetime(2024, 1, 30, 12, tzinfo=UTC)),
        ("90d", datetime(2023, 12, 1, 12, tzinfo=UTC)),
        ("12m", datetime(2023, 2, 28, 12, tzinfo=UTC)),
    ],
)
def test_named_timeframes_are_utc_and_boundary_correct(timeframe, expected_start):
    now = datetime(2024, 2, 29, 12, tzinfo=UTC)
    start, end = resolve(timeframe, now_utc=now)
    assert start == expected_start
    assert end == now
    assert start.tzinfo == end.tzinfo == UTC


def test_12_months_clamps_month_end_and_leap_day():
    march_end, _ = resolve("12m", now_utc=datetime(2024, 3, 31, 12, tzinfo=UTC))
    leap_day, _ = resolve("12m", now_utc=datetime(2024, 2, 29, 12, tzinfo=UTC))
    assert march_end == datetime(2023, 3, 31, 12, tzinfo=UTC)
    assert leap_day == datetime(2023, 2, 28, 12, tzinfo=UTC)


@pytest.mark.parametrize(
    ("start", "end", "message"),
    [
        (None, None, "requires both"),
        ("2024-01-01T00:00:00", "2024-01-02T00:00:00Z", "timezone"),
        ("2024-01-02T00:00:00Z", "2024-01-01T00:00:00Z", "earlier"),
        ("2024-01-01T00:00:00Z", "2024-01-01T00:00:00Z", "earlier"),
        ("2000-01-01T00:00:00Z", "2024-01-01T00:00:00Z", "20 years"),
        ("2024-01-01T00:00:00Z", "not-a-date", "ISO-8601"),
    ],
)
def test_custom_timeframe_rejects_invalid_ranges(start, end, message):
    with pytest.raises(ValueError, match=message):
        resolve("custom", now_utc=datetime(2024, 1, 5, tzinfo=UTC), start=start, end=end)


def test_custom_timeframe_allows_small_future_clock_skew_but_not_more():
    now = datetime(2024, 1, 5, tzinfo=UTC)
    start = now - timedelta(hours=1)
    allowed = now + timedelta(seconds=4)
    assert resolve("custom", now_utc=now, start=start, end=allowed)[1] == allowed
    with pytest.raises(ValueError, match="future"):
        resolve("custom", now_utc=now, start=start, end=now + timedelta(seconds=6))

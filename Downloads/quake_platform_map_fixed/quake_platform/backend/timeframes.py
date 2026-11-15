"""UTC time-window resolution and validation for the API."""
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple, Union

import pandas as pd


UTC = timezone.utc
TIMEFRAMES = ("24h", "7d", "30d", "90d", "12m", "custom")
MAX_CUSTOM_SPAN = pd.DateOffset(years=20)
CLOCK_SKEW = timedelta(seconds=5)


def _aware_utc(value: Union[datetime, str], label: str) -> datetime:
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError(f"{label} must be a valid ISO-8601 datetime") from exc
    if not isinstance(value, datetime) or value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{label} must include a timezone")
    return value.astimezone(UTC)


def resolve(
    timeframe: str,
    now_utc: Optional[datetime] = None,
    start: Optional[Union[datetime, str]] = None,
    end: Optional[Union[datetime, str]] = None,
) -> Tuple[datetime, datetime]:
    """Resolve a named rolling/calendar window or validate a custom UTC window."""
    now = _aware_utc(now_utc or datetime.now(UTC), "now_utc")
    if timeframe not in TIMEFRAMES:
        raise ValueError(f"timeframe must be one of: {', '.join(TIMEFRAMES)}")

    if timeframe == "custom":
        if start is None or end is None:
            raise ValueError("custom timeframe requires both start_time and end_time")
        start_utc = _aware_utc(start, "start_time")
        end_utc = _aware_utc(end, "end_time")
        if start_utc >= end_utc:
            raise ValueError("start_time must be earlier than end_time")
        if end_utc > now + CLOCK_SKEW:
            raise ValueError("end_time cannot be in the future")
        if end_utc > start_utc + MAX_CUSTOM_SPAN:
            raise ValueError("custom time range cannot exceed 20 years")
        return start_utc, end_utc

    if start is not None or end is not None:
        raise ValueError("start_time and end_time are only accepted with timeframe=custom")
    if timeframe == "24h":
        delta = timedelta(hours=24)
    elif timeframe == "7d":
        delta = timedelta(days=7)
    elif timeframe == "30d":
        delta = timedelta(days=30)
    elif timeframe == "90d":
        delta = timedelta(days=90)
    else:
        start_utc = (pd.Timestamp(now) - pd.DateOffset(months=12)).to_pydatetime()
        return start_utc.astimezone(UTC), now
    return now - delta, now

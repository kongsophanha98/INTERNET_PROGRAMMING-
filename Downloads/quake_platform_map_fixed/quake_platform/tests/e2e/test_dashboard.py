"""Playwright acceptance flows against an isolated, fixture-only SQLite database."""
import calendar
import json
import os
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
UTC = timezone.utc


def _subtract_calendar_months(value, months):
    month_index = value.year * 12 + value.month - 1 - months
    year, month = divmod(month_index, 12)
    month += 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return value.replace(year=year, month=month, day=day)


def _fixture_event(event_id, event_time, magnitude, depth, region, source="USGS"):
    return {
        "id": f"FIXTURE-{event_id}",
        "time_utc": event_time.isoformat(),
        "mag": magnitude,
        "depth_km": depth,
        "lat": 35.0 if region in ("Kanto", "Tohoku", "Hokkaido", "Chubu") else 32.0,
        "lon": 139.0 if region in ("Kanto", "Tohoku", "Hokkaido", "Chubu") else 130.0,
        "place": f"FIXTURE data - {region} event {event_id}",
        "region": region,
        "source": source,
    }


@pytest.fixture(scope="module")
def dashboard(tmp_path_factory):
    database_path = tmp_path_factory.mktemp("quake-dashboard") / "fixtures.sqlite"
    database_url = f"sqlite:///{database_path.as_posix()}"
    now = datetime.now(UTC).replace(microsecond=0)
    events = [
        _fixture_event("24h", now - timedelta(hours=2), 4.5, 40, "Kanto"),
        _fixture_event("7d", now - timedelta(days=6), 4.4, 90, "Tohoku"),
        _fixture_event("eastern", now - timedelta(days=2), 4.3, 100, "Hokkaido"),
        _fixture_event("deep", now - timedelta(days=2), 4.7, 101, "Kanto"),
        _fixture_event("30d", now - timedelta(days=15), 5.2, 120, "Kansai"),
        _fixture_event("90d", now - timedelta(days=60), 4.8, 80, "Hokkaido"),
        _fixture_event("12m", now - timedelta(days=180), 6.1, 150, "Kyushu"),
        _fixture_event("old", now - timedelta(days=400), 7.0, 20, "Kanto", "Archive"),
    ]
    seed_code = (
        "import json, os; from datetime import datetime; from backend import db; "
        "db.init_db(); "
        "db.upsert_quakes([{**r, 'time_utc': datetime.fromisoformat(r['time_utc'])} "
        "for r in json.loads(os.environ['E2E_FIXTURES'])]); "
        "now = datetime.fromisoformat(os.environ['E2E_NOW']); "
        "[db.record_sync(n, now, now, True) for n in ('USGS','JMA','EMSC')]"
    )
    env = os.environ.copy()
    env.update({
        "DATABASE_URL": database_url,
        "INGEST": "0",
        "INGEST_INTERVAL_SEC": "300",
        "E2E_FIXTURES": json.dumps(events),
        "E2E_NOW": now.isoformat(),
        "PYTHONPATH": str(PROJECT_ROOT),
    })
    subprocess.run(
        [sys.executable, "-c", seed_code],
        cwd=PROJECT_ROOT,
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base_url = f"http://127.0.0.1:{port}"
    output = open(os.devnull, "w", encoding="utf-8")
    process = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1",
         "--port", str(port), "--log-level", "warning"],
        cwd=PROJECT_ROOT,
        env=env,
        stdout=output,
        stderr=subprocess.STDOUT,
    )
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError(f"Uvicorn exited with status {process.returncode}")
            try:
                with urllib.request.urlopen(f"{base_url}/api/health", timeout=1) as response:
                    if response.status == 200:
                        break
            except (OSError, urllib.error.URLError):
                time.sleep(0.2)
        else:
            raise RuntimeError("The test API did not become ready.")
        yield {
            "base_url": base_url,
            "database_path": database_path,
            "now": now,
            "events": events,
        }
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
        output.close()


@pytest.fixture(scope="module")
def browser():
    playwright = pytest.importorskip("playwright.sync_api")
    with playwright.sync_playwright() as runtime:
        browser_instance = runtime.chromium.launch(headless=True)
        yield browser_instance
        browser_instance.close()


@pytest.fixture
def page(browser, dashboard):
    context = browser.new_context(viewport={"width": 1440, "height": 1100})
    page_instance = context.new_page()
    page_instance.goto(dashboard["base_url"], wait_until="domcontentloaded")
    page_instance.locator("#summary-total").wait_for()
    page_instance.wait_for_function(
        "() => document.querySelector('#summary-total').textContent !== '—'",
        timeout=15000,
    )
    yield page_instance
    context.close()


def _apply_filters(page):
    with page.expect_response(lambda response: "/api/summary?" in response.url) as summary_info:
        page.get_by_role("button", name="Apply filters").click()
    response = summary_info.value
    assert response.ok, response.text()
    count = response.json()["count"]
    page.wait_for_function(
        "(expected) => document.querySelector('#summary-total').textContent.replaceAll(',', '') === String(expected)",
        count,
    )
    page.wait_for_function(
        "(expected) => document.querySelector('#map').dataset.mapCount === String(expected)",
        count,
    )
    page.wait_for_function(
        "(expected) => document.querySelector('#activity-chart').dataset.count === String(expected)",
        count,
    )


def _apply_timeframe(page, timeframe):
    page.locator("#f-timeframe").select_option(timeframe)
    _apply_filters(page)
    page.wait_for_function(
        "(value) => new URLSearchParams(location.search).get('timeframe') === value",
        arg=timeframe,
    )


def _query(page, dashboard, **extra):
    filters = page.evaluate("() => Object.fromEntries(new URLSearchParams(location.search))")
    filters.update(extra)
    response = page.request.get(f"{dashboard['base_url']}/api/quakes", params=filters)
    assert response.ok, response.text()
    return response.json()


def test_scenario_a_24h_rows_markers_cards_chart_and_count_agree(page, dashboard):
    _apply_timeframe(page, "24h")
    page.locator("#map .quake-marker-icon").wait_for(state="visible", timeout=5000)
    result = _query(page, dashboard, min_magnitude="0")
    start = datetime.fromisoformat(result["window"]["start"].replace("Z", "+00:00"))
    end = datetime.fromisoformat(result["window"]["end"].replace("Z", "+00:00"))
    assert result["total"] == 1
    assert all(start <= datetime.fromisoformat(row["time"].replace("Z", "+00:00")) <= end
               for row in result["quakes"])
    assert page.locator("#summary-total").inner_text() == "1"
    assert page.locator("#map").get_attribute("data-map-count") == "1"
    assert page.locator("#activity-chart").get_attribute("data-count") == "1"
    assert page.locator("#event-rows tr[data-event-id]").count() == 1
    assert page.locator("#map .quake-marker-icon").count() == 1


def test_scenario_b_7d_rolling_window_excludes_older_events(page, dashboard):
    _apply_timeframe(page, "7d")
    result = _query(page, dashboard)
    identifiers = {row["id"] for row in result["quakes"]}
    assert "FIXTURE-30d" not in identifiers
    assert "FIXTURE-90d" not in identifiers
    assert "FIXTURE-12m" not in identifiers
    assert "FIXTURE-7d" in identifiers
    assert page.locator("#summary-total").inner_text() == str(result["total"])


def test_scenario_c_30d_updates_window_map_and_chart(page, dashboard):
    _apply_timeframe(page, "30d")
    result = _query(page, dashboard, min_magnitude="0")
    start = datetime.fromisoformat(result["window"]["start"].replace("Z", "+00:00"))
    end = datetime.fromisoformat(result["window"]["end"].replace("Z", "+00:00"))
    assert start == end - timedelta(days=30)
    assert "FIXTURE-30d" in {row["id"] for row in result["quakes"]}
    assert page.locator("#map").get_attribute("data-map-count") == str(result["total"])
    assert page.locator("#activity-chart").get_attribute("data-count") == str(result["total"])


def test_scenario_d_90d_includes_database_backfilled_events(page, dashboard):
    _apply_timeframe(page, "90d")
    result = _query(page, dashboard, min_magnitude="0")
    assert "FIXTURE-90d" in {row["id"] for row in result["quakes"]}
    assert page.locator("#map").get_attribute("data-map-count") == str(result["total"])


def test_scenario_e_12m_calendar_window_reports_coverage_and_gaps(page, dashboard):
    _apply_timeframe(page, "12m")
    result = _query(page, dashboard, min_magnitude="0")
    start = datetime.fromisoformat(result["window"]["start"].replace("Z", "+00:00"))
    end = datetime.fromisoformat(result["window"]["end"].replace("Z", "+00:00"))
    assert start == _subtract_calendar_months(end, 12)
    assert "FIXTURE-12m" in {row["id"] for row in result["quakes"]}
    assert "FIXTURE-old" not in {row["id"] for row in result["quakes"]}
    assert result["coverage"]["gaps"]
    assert "gap days" in page.locator("#coverage-summary").inner_text()


def test_scenario_f_combined_magnitude_depth_and_eastern_region_filters(page, dashboard):
    page.locator("#f-timeframe").select_option("7d")
    page.locator("#f-min-mag").fill("4")
    page.locator("#f-max-depth").fill("100")
    page.locator("#f-region").select_option("Eastern Japan")
    _apply_filters(page)
    page.wait_for_function(
        "() => new URLSearchParams(location.search).get('region') === 'Eastern Japan'",
    )
    result = _query(page, dashboard)
    assert result["quakes"]
    assert all(row["mag"] >= 4 and row["depth"] <= 100 for row in result["quakes"])
    assert all(row["region"] in {"Hokkaido", "Tohoku", "Kanto", "Chubu"} for row in result["quakes"])
    assert page.locator("#summary-total").inner_text() == str(result["total"])


def test_scenario_g_custom_range_excludes_events_outside_window(page, dashboard):
    start = dashboard["now"] - timedelta(days=10)
    end = dashboard["now"] - timedelta(days=4)
    page.locator("#f-timeframe").select_option("custom")
    page.locator("#f-start").fill(start.strftime("%Y-%m-%dT%H:%M"))
    page.locator("#f-end").fill(end.strftime("%Y-%m-%dT%H:%M"))
    _apply_filters(page)
    page.wait_for_function("() => new URLSearchParams(location.search).get('timeframe') === 'custom'")
    result = _query(page, dashboard, min_magnitude="0")
    assert {row["id"] for row in result["quakes"]} == {"FIXTURE-7d"}
    assert all(start <= datetime.fromisoformat(row["time"].replace("Z", "+00:00")) < end
               for row in result["quakes"])


def test_scenario_h_manual_refresh_preserves_filters_and_shows_stale_source_warning(page, dashboard):
    page.locator("#f-timeframe").select_option("7d")
    page.locator("#f-search").fill("FIXTURE")
    page.get_by_role("button", name="Apply filters").click()
    page.wait_for_function("() => new URLSearchParams(location.search).get('search') === 'FIXTURE'")
    before = page.evaluate("() => location.search")
    old_success = (dashboard["now"] - timedelta(hours=2)).replace(tzinfo=None).isoformat(sep=" ")
    attempted = dashboard["now"].replace(tzinfo=None).isoformat(sep=" ")
    with sqlite3.connect(dashboard["database_path"]) as connection:
        connection.execute(
            "UPDATE sync_state SET last_success=?, last_attempt=?, "
            "last_error=CASE WHEN source='USGS' THEN 'FIXTURE source failure' ELSE NULL END",
            (old_success, attempted),
        )
        connection.commit()
    page.get_by_role("button", name="Refresh data").click()
    page.get_by_role("alert").filter(has_text="Earthquake feeds are stale").wait_for()
    page.wait_for_function("(value) => location.search === value", arg=before)
    assert page.locator("#f-timeframe").input_value() == "7d"
    assert page.locator("#f-search").input_value() == "FIXTURE"
    assert "FIXTURE source failure" in page.get_by_role("alert").inner_text()
    assert page.locator("#last-updated").inner_text() == f"{old_success[11:16]} UTC"


def test_dashboard_layout_fits_desktop_tablet_and_mobile(page):
    for width in (1440, 800, 390):
        page.set_viewport_size({"width": width, "height": 900})
        page.wait_for_timeout(150)
        body = page.locator("body").evaluate(
            "element => ({scroll: element.scrollWidth, client: element.clientWidth})"
        )
        map_box = page.locator("#map").bounding_box()
        assert body["scroll"] <= body["client"], f"Horizontal overflow at {width}px: {body}"
        assert map_box and map_box["width"] > 0, f"Map was not sized at {width}px"

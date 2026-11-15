# Japan Earthquake Explorer (NASA Space Apps 2026: Dancing with the SARs)

Live earthquake feeds for Japan plus NISAR radar images showing how the ground moved.
Case study: the Kumamoto earthquake of 28 July 2026.

- **Frontend:** HTML, CSS, JavaScript, Leaflet 1.9.4 and MarkerCluster 1.5.3 vendored under `frontend/vendor/`
- **Backend:** Python, FastAPI (`backend/`), reusing the original `quake/` package unchanged
- **Database:** Supabase PostgreSQL (or SQLite for local development)
- **Original Streamlit app:** still works (`streamlit run app.py`)

## Quick start (SQLite, nothing to install but Python)

```bash
python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt
python -m database.seed_archive                          # loads the research archive
uvicorn backend.main:app --reload --port 8010
```

Open http://localhost:8010 . API docs are at http://localhost:8010/docs .

## Using Supabase PostgreSQL

Set `DATABASE_URL` in the process environment to the PostgreSQL connection-pool URL from the Supabase dashboard (Database → Connection pooling). Docker Compose reads it from an untracked `.env`; for other deployments, use the platform's secret/environment-variable configuration. Never commit the URL. The API creates its tables and indexes on startup. `database/schema.sql` is the PostgreSQL reference schema. SQLite remains the default when `DATABASE_URL` is empty.

## Adding the NISAR layer (the part that makes this a NASA project)

```bash
pip install -r nisar/requirements.txt
python -m nisar.search_granules --event us6000tgb9 --level GUNW     # what exists near Kumamoto?
# download files from ASF Vertex / Earthdata, export a displacement GeoTIFF, then:
python -m nisar.make_overlay displacement.tif --units rad --pass descending --ref 2026-06-26 --sec 2026-08-13
```

Click the Kumamoto circle (2026-07-28, M6.8) on the map and the radar image appears with an opacity slider.
See `nisar/README.md` for details. To test the interface before you have real data:
`python -m nisar.make_overlay --demo` adds a clearly labelled **synthetic** image. Never present it as NISAR data;
remove it by deleting the row from `nisar_products` before you submit.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/quakes?timeframe=7d&min_magnitude=4&region=Kyushu&source=JMA&limit=500&offset=0` | Filtered earthquakes, with total count, UTC window, data coverage, and paginated rows |
| `GET /api/summary?timeframe=7d&min_magnitude=4` | Filtered count, magnitudes, latest event, and SQL-aggregated chart buckets |
| `GET /api/events/{id}` | One earthquake (`/api/quakes/{id}` remains an alias) |
| `GET /api/events/{id}/nisar` | Radar images attached to an earthquake |
| `GET /api/status` | Persisted per-feed status and stale-data flag |
| `GET /api/meta` | Filter options and overall database coverage |

Timeframes are `24h`, `7d`, `30d`, `90d`, `12m`, or `custom`. Custom windows require ISO-8601 `start_time` and `end_time` values with timezone offsets. Filtering supports magnitude and depth ranges, composite Eastern/Western Japan regions, source, place search, and offset pagination. Legacy `days`, `min_mag`, and depth-bucket `depth` parameters remain supported. Results use a half-open time window (`start_time` included, `end_time` excluded); the default is 7 days and 500 rows per page (maximum 5,000).

## Tests

The offline pytest suite uses temporary SQLite databases and covers time boundaries, filters, summaries, migrations, deduplication, ingestion failures, and status persistence. `tests/e2e/` contains Playwright browser acceptance tests for the dashboard; its earthquake records are clearly labelled fixtures in a temporary database and are not shipped with the app.

## Project layout

```
quake/  app.py  run_local.py     original Streamlit app (unchanged)
backend/    FastAPI app, database layer
ingest/     live feed and resumable historical backfill -> database worker
database/   schema.sql, archive seeding
nisar/      search NISAR products, build map overlays
frontend/   the web app
data/       data sources list, validation files
docs/       architecture, story draft
tests/
```

## Limitations

- Live feeds need internet access; the server keeps working if a feed is down and shows which one failed.
- USGS historical requests are fetched in 7-day chunks and EMSC requests in 3-day chunks (provider limit 2,000 per request). JMA `list.json` is a recent-events feed, not a historical archive; its limited coverage is reported rather than represented as a complete backfill.
- NISAR products are provisional. Radar measures movement along the satellite's line of sight, not true vertical or horizontal motion.
- Earthquake magnitudes differ between agencies (for Kumamoto, 7.1 from JMA and 6.8 from USGS).

## Credits and licence

Data: NASA/ISRO NISAR (ASF DAAC), USGS, JMA, EMSC, GSI (validation), OpenStreetMap; optional MapTiler basemap. Code: MIT (see `LICENSE`).

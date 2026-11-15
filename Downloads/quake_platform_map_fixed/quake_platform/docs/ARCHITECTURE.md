# Architecture

```
USGS / JMA / EMSC  -->  quake.sources (original fetchers)  -->  quake.data.deduplicate_quakes (original)
                                         |
                                  ingest/worker.py  (every 5 min)
                                         |
                                  Supabase PostgreSQL or SQLite  <--  database/seed_archive.py  (quake/archive.py)
                                         ^
 ASF / NISAR -> nisar/search_granules.py, make_overlay.py -> PNG overlays + nisar_products rows
                                         |
                                  backend/main.py (FastAPI: /api/*  and static frontend)
                                         |
                           frontend/ (Leaflet map, filters, timeline strip, radar panel)
```

`quake/`, `app.py` and `run_local.py` are the original Streamlit app and are untouched. It still runs on its own:
`streamlit run app.py`.

# Data sources

Fill in the access dates and the exact products you used before submitting.

| Data | Source | Used for | Notes |
|---|---|---|---|
| NISAR L-band products (e.g. GUNW interferograms) | NASA / ISRO NISAR via ASF DAAC and NASA Earthdata | Ground deformation after the Kumamoto earthquake | Public since July 2026, provisional maturity. List the granule names in `nisar/README.md`. |
| Earthquake catalogue (live) | USGS FDSN event service | Live feed, magnitudes | https://earthquake.usgs.gov/fdsnws/event/1/ |
| Earthquake list (live) | Japan Meteorological Agency (JMA) | Live feed | https://www.jma.go.jp/bosai/quake/data/list.json |
| Earthquake catalogue (live) | EMSC SeismicPortal | Live feed | https://www.seismicportal.eu/fdsnws/event/1/ |
| Crustal deformation results (optional) | Geospatial Information Authority of Japan (GSI) | Validation of our map against ALOS-2, ALOS-4 and NISAR results | Put downloaded GeoTIFFs in `data/validation/` and credit GSI. |
| Basemap | OpenStreetMap contributors; optional MapTiler | Background map | Attribution is shown in the app. |
| Research archive | `quake/archive.py` (hand-curated by the team) | Notable historical earthquakes | Cite the papers named in each entry. |

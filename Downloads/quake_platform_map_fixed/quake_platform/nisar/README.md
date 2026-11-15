# NISAR products used

Record exactly what you downloaded, so the work can be reproduced.

| Granule / file name | Level | Pass | Reference date | Secondary date | Notes |
|---|---|---|---|---|---|
| (fill in) | GUNW | descending | | | |
| (fill in) | GUNW | ascending | | | |

Workflow:

1. `python -m nisar.search_granules --event us6000tgb9 --level GUNW` lists what exists near the epicentre.
2. Download the files you want from ASF Vertex or Earthdata Search (free Earthdata login).
3. Export the displacement layer to a GeoTIFF. For NISAR HDF5 files, run `gdalinfo <file>.h5` to see the
   sub-datasets, then `gdal_translate` the unwrapped-phase or displacement layer (layer names differ by
   product version, so check them rather than copying a path from the internet).
4. `python -m nisar.make_overlay displacement.tif --units rad --pass descending --ref YYYY-MM-DD --sec YYYY-MM-DD`

Known limits: NISAR products are provisional; unwrapped phase is relative, so say how you referenced it;
the radar sees movement along its line of sight, not true vertical or horizontal motion.

"""Step 2 - turn a displacement GeoTIFF into a map overlay and register it in the database.

Real data (a GeoTIFF you exported from a NISAR GUNW product, or another displacement raster):
    python -m nisar.make_overlay path/to/displacement.tif --event us6000tgb9 \
        --units cm --vmax 50 --type NISAR-GUNW --pass descending \
        --ref 2026-06-26 --sec 2026-08-13 --title "NISAR descending, 26 Jun to 13 Aug 2026"

--units cm   raster already in centimetres of line-of-sight displacement
--units rad  raster is unwrapped phase in radians (converted with the L-band wavelength).
             Check the sign convention of your product before interpreting up/down.

Synthetic test image (clearly labelled DEMO in the app, NOT real data):
    python -m nisar.make_overlay --demo
"""
import argparse
import os
from datetime import date
from pathlib import Path

import numpy as np

from backend import db

OUT = Path(__file__).resolve().parent.parent / "frontend" / "assets" / "overlays"
L_BAND_WAVELENGTH_M = 0.2384   # NISAR L-band, approximate


def colorize(arr_cm, vmax):
    """Blue-white-red (diverging) RGBA image; NaN becomes transparent."""
    import matplotlib
    matplotlib.use("Agg")
    norm = np.clip((arr_cm + vmax) / (2 * vmax), 0, 1)
    rgba = (matplotlib.colormaps["RdBu_r"](norm) * 255).astype("uint8")
    rgba[..., 3] = np.where(np.isfinite(arr_cm), 215, 0)
    return rgba


def read_geotiff(path, units):
    import rasterio
    from rasterio.warp import Resampling, calculate_default_transform, reproject
    with rasterio.open(path) as src:
        if src.crs and src.crs.to_epsg() != 4326:
            tr, w, h = calculate_default_transform(src.crs, "EPSG:4326", src.width, src.height, *src.bounds)
            data = np.full((h, w), np.nan, dtype="float32")
            reproject(rasterio.band(src, 1), data, src_transform=src.transform, src_crs=src.crs,
                      dst_transform=tr, dst_crs="EPSG:4326", resampling=Resampling.bilinear,
                      src_nodata=src.nodata, dst_nodata=np.nan)
            west, north = tr.c, tr.f
            east, south = west + tr.a * w, north + tr.e * h
        else:
            data = src.read(1).astype("float32")
            if src.nodata is not None:
                data[data == src.nodata] = np.nan
            west, south, east, north = src.bounds
    if units == "rad":
        data = data * L_BAND_WAVELENGTH_M / (4 * np.pi) * 100.0   # radians -> cm (line of sight)
    return data, (west, south, east, north)


def demo_raster():
    """Fake two-lobe deformation pattern. Only for testing the UI."""
    west, south, east, north = 130.30, 32.30, 131.05, 32.95
    ys, xs = np.mgrid[north:south:300j, west:east:300j]
    d1 = np.exp(-(((xs - 130.62) / 0.10) ** 2 + ((ys - 32.66) / 0.14) ** 2))
    d2 = np.exp(-(((xs - 130.72) / 0.10) ** 2 + ((ys - 32.56) / 0.14) ** 2))
    return (45 * (d1 - d2)).astype("float32"), (west, south, east, north)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("tif", nargs="?")
    ap.add_argument("--event", default="us6000tgb9")
    ap.add_argument("--units", choices=["cm", "rad"], default="cm")
    ap.add_argument("--vmax", type=float, default=50.0, help="colour scale limit in cm (+/-)")
    ap.add_argument("--type", default="NISAR-GUNW")
    ap.add_argument("--pass", dest="pass_dir", default=None)
    ap.add_argument("--ref", default=None, help="reference date YYYY-MM-DD")
    ap.add_argument("--sec", default=None, help="secondary date YYYY-MM-DD")
    ap.add_argument("--granule", default=None)
    ap.add_argument("--title", default=None)
    ap.add_argument("--demo", action="store_true", help="synthetic test image, labelled DEMO")
    a = ap.parse_args()

    if a.demo:
        data, bounds = demo_raster()
        a.type, a.title = "DEMO", a.title or "SYNTHETIC DEMO - not real data"
    else:
        if not a.tif:
            ap.error("give a GeoTIFF path, or use --demo")
        data, bounds = read_geotiff(a.tif, a.units)
        a.title = a.title or Path(a.tif).stem

    OUT.mkdir(parents=True, exist_ok=True)
    name = f"{a.event}_{a.type.lower()}_{(a.pass_dir or 'x')}_{a.ref or 'na'}.png".replace(" ", "")
    import matplotlib
    matplotlib.use("Agg")
    from matplotlib import image
    image.imsave(OUT / name, colorize(data, a.vmax))

    west, south, east, north = bounds
    db.init_db()
    db.add_nisar_product(
        event_id=a.event, title=a.title, product_type=a.type, granule_name=a.granule,
        pass_direction=a.pass_dir,
        ref_date=date.fromisoformat(a.ref) if a.ref else None,
        sec_date=date.fromisoformat(a.sec) if a.sec else None,
        west=west, south=south, east=east, north=north, overlay_file=name, vmax_cm=a.vmax)
    print(f"wrote {OUT / name}  bounds W{west:.3f} S{south:.3f} E{east:.3f} N{north:.3f}")


if __name__ == "__main__":
    main()

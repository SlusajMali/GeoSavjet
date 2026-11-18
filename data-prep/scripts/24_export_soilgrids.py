"""Download SoilGrids 2.0 (ISRIC, 250 m, CC BY 4.0) for Montenegro over WCS and resample to the 100 m grid.

Raw: DATA_DIR/raw/soil/<var>_<depth>_mean.tif in EPSG:4326 (kept; an existing file is not downloaded again).
Output: DATA_DIR/raw/soil/soil_0-30cm_100m.tif on the terrain.tif grid (EPSG:32634, 100 m), bands
  ph_h2o      pH in water
  clay_pct    clay, % of the fine earth
  sand_pct    sand, % of the fine earth
  soc_gkg     soil organic carbon, g/kg
  cfvo_pct    coarse fragments (stones), % of volume
each the depth-weighted mean of 0-5, 5-15 and 15-30 cm (weights 5, 10, 15). SoilGrids is a global model;
over karst and steep slopes it is weak, so the app shows it as "procjena, niska pouzdanost".
The REST API of SoilGrids is paused (2025), so this uses the WCS service (maps.isric.org).

Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/24_export_soilgrids.py
"""
import sys
from pathlib import Path

import numpy as np
import rasterio
import requests
from rasterio.warp import Resampling, reproject

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet.layers import DATA_DIR, RASTER_DIR, SOIL_TIF  # noqa: E402

RAW = DATA_DIR / "raw" / "soil"
WCS = "https://maps.isric.org/mapserv"
BBOX = (18.3, 41.75, 20.5, 43.65)  # lon/lat, a little larger than the terrain grid
DEPTHS = {"0-5cm": 5, "5-15cm": 10, "15-30cm": 15}
# SoilGrids variable -> (band name, factor to the unit in the band name); stored values are integers
VARS = {"phh2o": ("ph_h2o", 0.1), "clay": ("clay_pct", 0.1), "sand": ("sand_pct", 0.1),
        "soc": ("soc_gkg", 0.1), "cfvo": ("cfvo_pct", 0.1)}
EPSG4326 = "http://www.opengis.net/def/crs/EPSG/0/4326"


def fetch(var: str, depth: str) -> Path:
    path = RAW / f"{var}_{depth}_mean.tif"
    if path.exists():
        return path
    params = {"map": f"/map/{var}.map", "SERVICE": "WCS", "VERSION": "2.0.1", "REQUEST": "GetCoverage",
              "COVERAGEID": f"{var}_{depth}_mean", "FORMAT": "image/tiff",
              "SUBSET": [f"long({BBOX[0]},{BBOX[2]})", f"lat({BBOX[1]},{BBOX[3]})"],
              "SUBSETTINGCRS": EPSG4326, "OUTPUTCRS": EPSG4326}
    r = requests.get(WCS, params=params, timeout=300)
    r.raise_for_status()
    if not r.headers.get("content-type", "").startswith("image/tiff"):
        raise RuntimeError(f"{var} {depth}: not a GeoTIFF: {r.text[:300]}")
    path.write_bytes(r.content)
    print("downloaded", path.name, len(r.content))
    return path


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    with rasterio.open(RASTER_DIR / "terrain.tif") as t:
        dst_transform, dst_crs, shape = t.transform, t.crs, t.shape
    out = {}
    for var, (name, factor) in VARS.items():
        total = np.zeros(shape, dtype="float64")
        for depth, weight in DEPTHS.items():
            with rasterio.open(fetch("phh2o", depth)) as ph:
                nodata = ph.read(1) <= 0  # pH 0 = no data (water, built-up, outside the model); 0 % clay can be real
            with rasterio.open(fetch(var, depth)) as src:
                a = src.read(1).astype("float32")
                a[nodata] = np.nan
                dst = np.full(shape, np.nan, dtype="float32")
                reproject(a, dst, src_transform=src.transform, src_crs=src.crs, dst_transform=dst_transform,
                          dst_crs=dst_crs, resampling=Resampling.bilinear, src_nodata=np.nan, dst_nodata=np.nan)
            total += weight * dst
        out[name] = (total / sum(DEPTHS.values()) * factor).astype("float32")
    profile = dict(driver="GTiff", dtype="float32", count=len(out), width=shape[1], height=shape[0], crs=dst_crs,
                   transform=dst_transform, nodata=np.nan, compress="deflate")
    with rasterio.open(SOIL_TIF, "w", **profile) as dst:
        for i, (name, a) in enumerate(out.items(), 1):
            dst.write(a, i)
            dst.set_band_description(i, name)
            print(f"{name:9s} {np.nanmin(a):7.2f} .. {np.nanmax(a):7.2f}  median {np.nanmedian(a):7.2f}  "
                  f"no data {np.isnan(a).mean():.1%}")
    print("done", SOIL_TIF)


if __name__ == "__main__":
    main()

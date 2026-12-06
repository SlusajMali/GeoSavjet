"""Download ERA5-Land 1991-2020 for Montenegro from Earth Engine and build the agroclimate grid.

Raw cache: DATA_DIR/raw/climate/era5/ (one .npy per variable and year, one per winter month; a file that
exists is never downloaded again). Output: DATA_DIR/raw/climate/era5_agroclimate.tif on the native ERA5-Land
grid (0.1 degree, EPSG:4326, 23 x 21 cells), bands described in geosavjet/agroclimate.py (normals, frost,
chill, warmth; each index at the elevation levels LEVELS_M, see there) plus elev_era5, the mean
Copernicus DEM elevation (terrain.tif, 100 m) inside each ERA5 cell, so layers.load_climate can correct for
local elevation. Old climate files (climate_1km.tif) are left as they are. Per-crop late-frost bands
frost_<crop_id>_l<i> (2026-12-06) come from the "frost" blocks in config/crops.json: share of the years with daily
Tmin at or below the crop's 10 % bloom-kill temperature inside its bloom window; the window moves with the
elevation of each level, elev_shift_days_per_100m later per 100 m above the block's ref_elev_m (2026-12-06).

Sources: ECMWF/ERA5_LAND/DAILY_AGGR (2 m temperature mean, min, max; dewpoint; precipitation) and
ECMWF/ERA5_LAND/HOURLY (2 m temperature, 1 November to end of February, for the chill models).
Licence: Copernicus licence (contains modified Copernicus Climate Change Service information).

Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/23_export_era5_land.py
"""
import io
import os
import sys
import time
from pathlib import Path

import ee
import numpy as np
import rasterio
from dotenv import load_dotenv
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
load_dotenv(ROOT / ".env")

from geosavjet import agroclimate  # noqa: E402
from geosavjet.config import load_config  # noqa: E402
from geosavjet.layers import DATA_DIR, RASTER_DIR  # noqa: E402

CACHE = DATA_DIR / "raw" / "climate" / "era5"
OUT = DATA_DIR / "raw" / "climate" / "era5_agroclimate.tif"
# native ERA5-Land grid (cell edges at x.x5 degrees) around the terrain grid with one cell of margin
X0, Y1, CELL, W, H = 18.25, 43.75, 0.1, 23, 21
YEARS = range(1991, 2021)
DAILY = {"tmean": "temperature_2m", "tmin": "temperature_2m_min", "tmax": "temperature_2m_max",
         "tdew": "dewpoint_temperature_2m", "precip": "total_precipitation_sum"}
WINTER_MONTHS = (11, 12, 1, 2)  # winter Y = Nov and Dec of Y-1, Jan and Feb of Y


def _pixels(collection: ee.ImageCollection) -> np.ndarray:
    """(bands, H, W) float32 of the collection on the ERA5 grid; NaN where ERA5-Land has no land."""
    grid = {"dimensions": {"width": W, "height": H}, "crsCode": "EPSG:4326",
            "affineTransform": {"scaleX": CELL, "shearX": 0, "translateX": X0,
                                "shearY": 0, "scaleY": -CELL, "translateY": Y1}}
    for attempt in range(5):
        try:
            raw = ee.data.computePixels({"expression": collection.toBands(), "fileFormat": "NPY", "grid": grid})
            break
        except ee.EEException as err:  # quota or transient server error: wait and retry
            if attempt == 4:
                raise
            print("  retry:", err)
            time.sleep(20 * (attempt + 1))
    # one named field per band; hundreds of names make a long header that numpy refuses by default
    arr = np.load(io.BytesIO(raw), max_header_size=1_000_000)
    return np.stack([arr[n].astype("float32") for n in arr.dtype.names])


def _cached(path: Path, fetch) -> np.ndarray:
    if not path.exists():
        t = time.time()
        np.save(path, fetch())
        print(f"  {path.name} {time.time() - t:.0f} s")
    return np.load(path)


def download() -> tuple[dict[str, np.ndarray], np.ndarray, np.ndarray]:
    """Daily {var: (days, H, W)} 1991-2020 in deg C / mm, day-of-year index per day, hourly winters (30, hours, H, W)."""
    CACHE.mkdir(parents=True, exist_ok=True)
    daily_coll = ee.ImageCollection("ECMWF/ERA5_LAND/DAILY_AGGR")
    hourly_coll = ee.ImageCollection("ECMWF/ERA5_LAND/HOURLY").select("temperature_2m")
    daily = {k: [] for k in DAILY}
    for y in YEARS:
        for key, band in DAILY.items():
            coll = daily_coll.filterDate(f"{y}-01-01", f"{y + 1}-01-01").select(band)
            daily[key].append(_cached(CACHE / f"daily_{key}_{y}.npy", lambda c=coll: _pixels(c)))
    out = {}
    sea = np.concatenate(daily["tmean"])[0] == 0  # Earth Engine sends 0 where ERA5-Land has no land cell
    for key, parts in daily.items():
        a = np.concatenate(parts)
        a = a * 1000.0 if key == "precip" else a - 273.15  # m -> mm, K -> deg C
        a[:, sea] = np.nan
        out[key] = a
    dates = np.arange(np.datetime64("1991-01-01"), np.datetime64("2021-01-01"))
    if len(dates) != len(out["tmin"]):
        raise ValueError(f"expected {len(dates)} days, got {len(out['tmin'])}")
    winters = []
    for y in YEARS:
        months = []
        for m in WINTER_MONTHS:
            yy = y - 1 if m >= 11 else y
            start = np.datetime64(f"{yy}-{m:02d}")
            coll = hourly_coll.filterDate(str(start) + "-01", str(start + np.timedelta64(1, "M")) + "-01")
            months.append(_cached(CACHE / f"hourly_{yy}-{m:02d}.npy", lambda c=coll: _pixels(c)))
        w = np.concatenate(months) - 273.15
        w[:, sea] = np.nan
        winters.append(w[: agroclimate.WINTER_HOURS])  # leap-year 29 February dropped, so every winter is equal
    return out, dates, np.stack(winters)


def precip_ratio() -> np.ndarray:
    """Annual precipitation 1991-2020 divided by 1961-1990 (ERA5-Land monthly sums). ERA5-Land rain is smoothed
    over its forcing grid (Podgorica gets about 1950 mm, the station normal is about 1650 mm), so the crop model
    keeps the 1 km WorldClim pattern and only applies this change (layers.load_era5)."""
    monthly = ee.ImageCollection("ECMWF/ERA5_LAND/MONTHLY_AGGR").select("total_precipitation_sum")
    total = lambda a, b: _pixels(ee.ImageCollection([monthly.filterDate(a, b).sum()]))[0]
    new = _cached(CACHE / "precip_1991-2020.npy", lambda: total("1991-01-01", "2021-01-01"))
    old = _cached(CACHE / "precip_1961-1990.npy", lambda: total("1961-01-01", "1991-01-01"))
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(old > 0, new / old, np.nan).astype("float32")


def era5_elevation() -> np.ndarray:
    """Mean elevation (Copernicus DEM via terrain.tif) of each ERA5 cell; NaN outside the terrain grid."""
    dst = np.full((H, W), np.nan, dtype="float32")
    with rasterio.open(RASTER_DIR / "terrain.tif") as src:
        z = src.read(1)
        z[z <= 0] = np.nan  # the DEM gives the sea 0 in places; ERA5-Land cells are land, so leave the sea out
        reproject(z, dst, src_transform=src.transform, src_crs=src.crs, dst_transform=from_origin(X0, Y1, CELL, CELL),
                  dst_crs="EPSG:4326", resampling=Resampling.average, src_nodata=np.nan, dst_nodata=np.nan)
    return dst


def frost_specs(cfg: dict) -> dict[str, agroclimate.FrostSpec]:
    """{crop_id: (threshold_c, start, end, ref_elev_m, elev_shift_days_per_100m)} from the crops' "frost" blocks
    (hidden "uskoro" crops included)."""
    specs = {}
    for crop_id, crop in cfg["crops"].items():
        f = crop.get("frost")
        if f is None:
            continue
        start, end = tuple(f["start"]), tuple(f["end"])
        if not (start < end and f.get("source") and f.get("mark") in ("O", "S", "procjena")):
            raise ValueError(f"{crop_id}: frost block needs start before end, a source and mark O, S or procjena")
        for key in ("ref_elev", "elev_shift"):
            if not (f.get(f"{key}_source") and f.get(f"{key}_mark") in ("O", "S", "procjena")):
                raise ValueError(f"{crop_id}: frost block needs {key}_source and {key}_mark O, S or procjena")
        specs[crop_id] = (float(f["threshold_c"]), start, end, float(f["ref_elev_m"]), float(f["elev_shift_days_per_100m"]))
    return specs


def main() -> None:
    ee.Initialize(project=os.environ["EE_PROJECT"])
    daily, dates, winters = download()
    specs = frost_specs(load_config())
    elev = era5_elevation()
    bands = agroclimate.build(daily, dates, winters, frost_specs=specs, elev=elev)
    bands["elev_era5"] = elev
    bands["precip_ratio"] = precip_ratio()
    names = list(bands)
    arr = np.stack([bands[n] for n in names]).astype("float32")
    profile = dict(driver="GTiff", dtype="float32", count=len(names), width=W, height=H, crs="EPSG:4326",
                   transform=from_origin(X0, Y1, CELL, CELL), nodata=np.nan, compress="deflate")
    with rasterio.open(OUT, "w", **profile) as dst:
        dst.write(arr)
        for i, n in enumerate(names, 1):
            dst.set_band_description(i, n)
    print("done", OUT, arr.shape)
    mid = f"_l{agroclimate.LEVELS_M.index(0)}"  # the indices at the ERA5 cell's own elevation
    for n in names:
        if n.endswith(mid) or "_l" not in n:
            v = bands[n]
            print(f"  {n:24s} {np.nanmin(v):8.2f} .. {np.nanmax(v):8.2f}")
    land = np.isfinite(bands["elev_era5"])  # ERA5 cells with Copernicus DEM land (terrain.tif) inside
    print(f"late-frost share per crop, mean of {int(land.sum())} ERA5 cells at their own elevation (no cold-air pooling):")
    for crop_id, (t, start, end, ref, rate) in specs.items():
        v = bands[f"{agroclimate.frost_band(crop_id)}{mid}"][land]
        print(f"  {crop_id:12s} Tmin <= {t:5.1f} C, {start[1]:02d}.{start[0]:02d}.-{end[1]:02d}.{end[0]:02d}. at {ref:.0f} m,"
              f" {rate:+.1f} d/100 m: {np.nanmean(v):.3f} (min {np.nanmin(v):.2f}, max {np.nanmax(v):.2f})")


if __name__ == "__main__":
    main()

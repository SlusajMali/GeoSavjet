"""Export the raster-segment layers from Earth Engine as GeoTIFFs on a 100 m grid.

Output (DATA_DIR/raw/raster), all on the same grid, EPSG:32634 (UTM 34N, metres):
  terrain.tif    elevation, slope, northness, eastness (100 m country overview)
  landcover.tif  ESA WorldCover 2021: dominant class + share of some classes (100 m)
  ndvi_2026.tif  Sentinel-2 summer composite: ndvi, n_clear, last_day (100 m)
  ndvi_2025.tif  same for the summer one year earlier
  <name>_20m.tif the same layers at 20 m (400 m2 cells), used per municipality

Earth Engine cannot resample to this grid for us at this size, so each tile of 256x256
coarse cells is downloaded at finer detail and aggregated here in numpy. The 100 m
NDVI files are derived from the 20 m ones.
Run with an argument to do one layer only, e.g.: 02_export_raster.py terrain
"""
import io
import os
import sys
import time
import zipfile
from pathlib import Path

import ee
import geopandas as gpd
import numpy as np
import rasterio
import requests
from dotenv import load_dotenv
from rasterio.transform import from_origin
from shapely.geometry import box

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
OUT = DATA / "raw" / "raster"

CRS = "EPSG:32634"
CELL = 100
TILE = 256
CLEAR_MIN = 0.60  # CloudScore+ cs_cdf: pixel counts as clear above this
SUB = 20  # metres per fine cell for terrain and NDVI
TERRAIN_MARGIN = 5  # fine cells of extra border so edge slopes are correct

SEASONS = {2026: ("2026-06-01", "2026-09-01"), 2025: ("2025-06-01", "2025-09-01")}

LANDCOVER_CLASSES = {10: "tree", 40: "crop", 50: "built", 80: "water"}
LANDCOVER_CODES = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]


def master_grid():
    """Return the country outline in UTM and the 100 m grid covering it."""
    country = gpd.read_file(ROOT / "me.json").to_crs(CRS)
    minx, miny, maxx, maxy = country.total_bounds
    x0 = np.floor((minx - 1000) / CELL) * CELL
    y1 = np.ceil((maxy + 1000) / CELL) * CELL
    width = int(np.ceil((maxx + 1000 - x0) / CELL))
    height = int(np.ceil((y1 - (miny - 1000)) / CELL))
    return country.geometry.union_all().buffer(2000), x0, y1, width, height


def terrain_image():
    col = ee.ImageCollection("COPERNICUS/DEM/GLO30_2024_1")
    near = col.filterBounds(ee.Geometry.Rectangle([18.3, 41.7, 20.5, 43.7]))
    return near.select("DEM").mosaic().setDefaultProjection(col.first().projection()).resample("bilinear")


def landcover_image():
    return ee.Image("ESA/WorldCover/v200/2021").select("Map")


def ndvi_image(year, region):
    start, end = SEASONS[year]
    s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterDate(start, end).filterBounds(region)
    cs = ee.ImageCollection("GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED").filterDate(start, end).filterBounds(region)
    clear = s2.linkCollection(cs, ["cs_cdf"]).map(lambda im: im.updateMask(im.select("cs_cdf").gte(CLEAR_MIN)))

    def add_bands(im):
        ndvi = im.normalizedDifference(["B8", "B4"]).rename("ndvi")
        day = ee.Image.constant(im.date().millis().divide(86400000)).rename("last_day")
        return ndvi.addBands(day.updateMask(ndvi.mask())).toFloat()

    col = clear.map(add_bands)
    ndvi = col.select("ndvi").median()
    n_clear = col.select("ndvi").count().rename("n_clear")
    last_day = col.select("last_day").max()
    return ee.Image.cat(ndvi, n_clear, last_day).toFloat()


def block_reduce(a, f, func):
    """Reduce (bands, H*f, W*f) to (bands, H, W) by applying func over each f x f block."""
    b, hh, ww = a.shape
    return func(a.reshape(b, hh // f, f, ww // f, f), axis=(2, 4))


def agg_terrain(a, f):
    """a: (1, H*f+2m, W*f+2m) elevation at 20 m with a margin. Returns elevation, slope, northness, eastness."""
    m = TERRAIN_MARGIN
    z = a[0].astype("float64")
    dzdn, dzde = np.gradient(z, SUB)
    dzdn = -dzdn  # array rows run south, so flip to get "towards north"
    slope = np.degrees(np.arctan(np.hypot(dzde, dzdn)))
    norm = np.hypot(dzde, dzdn)
    flat = norm < 1e-6
    north = np.where(flat, 0, -dzdn / np.where(flat, 1, norm))  # unit vector pointing downslope
    east = np.where(flat, 0, -dzde / np.where(flat, 1, norm))
    stack = np.stack([z, slope, north, east])[:, m:-m, m:-m]
    with np.errstate(all="ignore"):
        return block_reduce(stack, f, np.nanmean)


def agg_landcover(a, f):
    cls = a[0]
    hh, ww = cls.shape
    blocks = cls.reshape(hh // f, f, ww // f, f)
    shares = np.stack([(blocks == c).mean(axis=(1, 3)) for c in LANDCOVER_CODES])
    dominant = np.array(LANDCOVER_CODES, dtype="float32")[shares.argmax(axis=0)]
    wanted = [LANDCOVER_CODES.index(c) for c in LANDCOVER_CLASSES]
    return np.concatenate([dominant[None], shares[wanted]])


def agg_ndvi(a, f):
    with np.errstate(all="ignore"):
        ndvi = block_reduce(a[0:1], f, np.nanmean)
        n_clear = block_reduce(a[1:2], f, np.nanmean)
        last_day = block_reduce(a[2:3], f, np.nanmax)
    return np.concatenate([ndvi, n_clear, last_day])


def fetch_tile(image, x0, y1, col, row, w, h, sub, margin, retries=4):
    """Download one tile at sub-cell size (CELL/sub metres) with a margin of `margin` sub-cells."""
    size = CELL / sub
    tx = float(x0 + col * TILE * CELL - margin * size)
    ty = float(y1 - row * TILE * CELL + margin * size)
    nx, ny = w * sub + 2 * margin, h * sub + 2 * margin
    region = ee.Geometry.Rectangle([tx, ty - ny * size, tx + nx * size, ty], proj=CRS, geodesic=False)
    params = {"format": "GEO_TIFF", "crs": CRS, "region": region, "scale": size}
    for attempt in range(retries):
        try:
            url = image.getDownloadURL(params)
            r = requests.get(url, timeout=900)
            r.raise_for_status()
            data = r.content
            if data[:2] == b"PK":  # zip with one tif per band
                z = zipfile.ZipFile(io.BytesIO(data))
                arrays = []
                for name in sorted(z.namelist()):
                    with rasterio.open(io.BytesIO(z.read(name))) as s:
                        arrays.append(s.read(1))
                arr = np.stack(arrays).astype("float32")
            else:
                with rasterio.open(io.BytesIO(data)) as s:
                    arr = s.read().astype("float32")
            arr[~np.isfinite(arr)] = np.nan  # EE marks masked pixels as -inf
            if arr.shape[1:] != (ny, nx):
                raise ValueError(f"tile came back {arr.shape[1:]}, expected {(ny, nx)}")
            return arr
        except Exception as e:  # noqa: BLE001 - retry any download/EE hiccup
            msg = str(e)
            if getattr(e, "response", None) is not None:
                msg += " " + e.response.text[:200]
            if attempt == retries - 1:
                raise RuntimeError(msg)
            print(f"   retry {attempt + 1} after: {msg[:120]}")
            time.sleep(5 * (attempt + 1))


def write_tif(dest, grid, band_names, x0, y1, cell):
    profile = dict(
        driver="GTiff", dtype="float32", count=len(band_names), width=grid.shape[2], height=grid.shape[1],
        crs=CRS, transform=from_origin(x0, y1, cell, cell), nodata=np.nan, compress="deflate",
    )
    with rasterio.open(dest, "w", **profile) as dst:
        dst.write(grid)
        for b, bname in enumerate(band_names, 1):
            dst.set_band_description(b, bname)
    print(f"done   {dest.name} ({dest.stat().st_size / 1e6:.1f} MB)")


def coarsen_ndvi(grid):
    """20 m -> 100 m for the country overview: mean ndvi, mean n_clear, latest date."""
    f = CELL // SUB
    with np.errstate(all="ignore"):
        return np.concatenate([
            block_reduce(grid[0:1], f, np.nanmean),
            block_reduce(grid[1:2], f, np.nanmean),
            block_reduce(grid[2:3], f, np.nanmax),
        ])


def export(name, image, band_names, fetch_sub, margin, agg, agg_f, coarse, country, x0, y1, width, height):
    """Write <name>_20m.tif (and <name>.tif at 100 m if `coarse` is given and the file is missing)."""
    dest = OUT / f"{name}_20m.tif"
    if dest.exists():
        print(f"skip   {dest.name} (already there)")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    F = CELL // SUB  # fine cells per coarse cell along one side
    grid = np.full((len(band_names), height * F, width * F), np.nan, dtype="float32")
    ncols = int(np.ceil(width / TILE))
    nrows = int(np.ceil(height / TILE))
    todo = []
    for row in range(nrows):
        for col in range(ncols):
            tx, ty = x0 + col * TILE * CELL, y1 - row * TILE * CELL
            if box(tx, ty - TILE * CELL, tx + TILE * CELL, ty).intersects(country):
                todo.append((row, col))
    print(f"{name}: {len(todo)} tiles of {nrows * ncols}")
    for i, (row, col) in enumerate(todo, 1):
        w = min(TILE, width - col * TILE)
        h = min(TILE, height - row * TILE)
        cache = OUT / "_tiles" / f"{name}_20m_{row}_{col}.npy"  # lets a failed run resume
        if cache.exists():
            out = np.load(cache)
        else:
            out = agg(fetch_tile(image, x0, y1, col, row, w, h, fetch_sub, margin), agg_f)
            cache.parent.mkdir(exist_ok=True)
            np.save(cache, out)
        grid[:, row * TILE * F : (row * TILE + h) * F, col * TILE * F : (col * TILE + w) * F] = out
        print(f"   tile {i}/{len(todo)}", end="\r", flush=True)
    print()
    write_tif(dest, grid, band_names, x0, y1, SUB)
    coarse_dest = OUT / f"{name}.tif"
    if coarse and not coarse_dest.exists():
        write_tif(coarse_dest, coarse(grid), band_names, x0, y1, CELL)


def main():
    ee.Initialize(project=os.environ["EE_PROJECT"])
    country, x0, y1, width, height = master_grid()
    print(f"grid: {width} x {height} cells of {CELL} m ({CRS})")
    region = ee.Geometry.Rectangle([18.3, 41.7, 20.5, 43.7])
    only = sys.argv[1] if len(sys.argv) > 1 else None

    ndvi_bands = ["ndvi", "n_clear", "last_day"]
    # name: (image, bands, fetch cells per 100 m, margin, aggregator, fetched cells per 20 m cell, coarse fn)
    # terrain.tif and landcover.tif (100 m) already exist, so only the 20 m files are new for them.
    jobs = {
        "terrain": (terrain_image(), ["elevation", "slope", "northness", "eastness"], CELL // SUB, TERRAIN_MARGIN, agg_terrain, 1, None),
        "landcover": (landcover_image(), ["class"] + [f"share_{n}" for n in LANDCOVER_CLASSES.values()], 10, 0, agg_landcover, 2, None),
        "ndvi_2026": (ndvi_image(2026, region), ndvi_bands, CELL // SUB, 0, agg_ndvi, 1, coarsen_ndvi),
        "ndvi_2025": (ndvi_image(2025, region), ndvi_bands, CELL // SUB, 0, agg_ndvi, 1, coarsen_ndvi),
    }
    for name, (image, bands, fetch_sub, margin, agg, agg_f, coarse) in jobs.items():
        if only and only != name:
            continue
        export(name, image, bands, fetch_sub, margin, agg, agg_f, coarse, country, x0, y1, width, height)


if __name__ == "__main__":
    main()

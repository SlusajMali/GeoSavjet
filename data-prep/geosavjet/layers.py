"""Read the exported rasters and the municipality borders."""
import os
import unicodedata
from functools import lru_cache
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from affine import Affine
from dotenv import load_dotenv
from rasterio.features import geometry_mask
from rasterio.warp import Resampling, reproject
from scipy.ndimage import distance_transform_edt
from rasterio.windows import Window, from_bounds
from rasterio.windows import transform as window_transform

from geosavjet import terrain_traps

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA_DIR = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RASTER_DIR = DATA_DIR / "raw" / "raster"
BORDERS = DATA_DIR / "raw" / "boundaries" / "geoBoundaries-MNE-ADM1.geojson"
CRS = "EPSG:32634"

# layer name in the stack -> (file stem, band description in that file)
_TERRAIN = ["elevation", "slope", "northness", "eastness"]
_LANDCOVER = ["class", "share_tree", "share_crop", "share_built", "share_water"]
_NDVI = ["ndvi", "n_clear", "last_day"]


def slugify(name: str) -> str:
    """'Nikšić Municipality' -> 'niksic'."""
    name = name.replace(" Municipality", "").strip().lower()
    name = unicodedata.normalize("NFKD", name)
    name = "".join(c for c in name if not unicodedata.combining(c))
    return name.replace(" ", "_")


def _read(stem: str, bands: list[str], window: Window | None) -> tuple[dict[str, np.ndarray], Affine]:
    with rasterio.open(RASTER_DIR / f"{stem}.tif") as src:
        names = list(src.descriptions)
        out = {b: src.read(names.index(b) + 1, window=window).astype("float32") for b in bands}
        transform = window_transform(window, src.transform) if window is not None else src.transform
    return out, transform


CLIMATE_TIF = DATA_DIR / "raw" / "climate" / "climate_1km.tif"
ELEV_MEAN_TIF = DATA_DIR / "raw" / "climate" / "elev_mean_1km.tif"
LAPSE = -0.0065  # deg C per metre of elevation
_TEMPERATURE_BANDS = ("tmin_coldest", "tmean_growing")


def _fill_nan(a: np.ndarray) -> np.ndarray:
    """Replace NaN (sea cells in the climate grids) with the nearest valid value."""
    bad = np.isnan(a)
    if not bad.any():
        return a
    idx = distance_transform_edt(bad, return_distances=False, return_indices=True)
    return a[tuple(idx)]


@lru_cache(maxsize=1)
def _climate_grids() -> tuple[dict[str, np.ndarray], np.ndarray, Affine]:
    """1 km climate bands (gaps filled) and the mean 20 m elevation inside each 1 km cell."""
    with rasterio.open(CLIMATE_TIF) as src:
        names = list(src.descriptions)
        bands = {n: _fill_nan(src.read(i + 1)) for i, n in enumerate(names)}
        transform, shape, crs = src.transform, src.shape, src.crs
    if not ELEV_MEAN_TIF.exists():
        mean = np.full(shape, np.nan, dtype="float32")
        with rasterio.open(RASTER_DIR / "terrain_20m.tif") as terr:
            reproject(rasterio.band(terr, 1), mean, dst_transform=transform, dst_crs=crs,
                      resampling=Resampling.average, dst_nodata=np.nan)
        profile = dict(driver="GTiff", dtype="float32", count=1, width=shape[1], height=shape[0],
                       crs=crs, transform=transform, nodata=np.nan, compress="deflate")
        with rasterio.open(ELEV_MEAN_TIF, "w", **profile) as dst:
            dst.write(mean, 1)
    with rasterio.open(ELEV_MEAN_TIF) as src:
        elev_mean = _fill_nan(src.read(1))
    return bands, elev_mean, transform


def load_climate(transform: Affine, elevation: np.ndarray) -> dict[str, np.ndarray]:
    """Climate on any grid: 1 km bands resampled by coordinates; temperatures corrected for local
    elevation against the mean elevation of their 1 km cell (6.5 deg C per 1000 m)."""
    bands, elev_mean, src_transform = _climate_grids()
    out = {}
    for name in (*bands, "elev_mean"):
        src = elev_mean if name == "elev_mean" else bands[name]
        dst = np.empty(elevation.shape, dtype="float32")
        reproject(src.astype("float32"), dst, src_transform=src_transform, src_crs=CRS,
                  dst_transform=transform, dst_crs=CRS, resampling=Resampling.bilinear)
        out[name] = dst
    delta = LAPSE * (elevation - out.pop("elev_mean"))
    for name in _TEMPERATURE_BANDS:
        out[name] = out[name] + delta
    return out


def load_stack(resolution: int, ndvi_year: int = 2026, window: Window | None = None,
               with_ndvi: bool = True, with_climate: bool = False) -> tuple[dict[str, np.ndarray], Affine]:
    """All layers for one grid (resolution 20 or 100 m), optionally one window of it."""
    suffix = "_20m" if resolution == 20 else ""
    stack, transform = _read(f"terrain{suffix}", _TERRAIN, window)
    stack.update(_read(f"landcover{suffix}", _LANDCOVER, window)[0])
    if with_ndvi:
        stack.update(_read(f"ndvi_{ndvi_year}{suffix}", _NDVI, window)[0])
    if with_climate:
        stack.update(load_climate(transform, stack["elevation"]))
    return stack, transform


def load_canyon(resolution: int, window: Window | None, cfg: dict) -> tuple[np.ndarray, Affine]:
    """Canyon layer (1 = canyon, 0 = open, NaN = no elevation) for one window of the 20 or 100 m grid.

    The elevation is read with a margin of cfg["radius_m"] around the window (cut at the grid edge), so a
    window gives the same values as the whole grid. `cfg` is config["canyon"]."""
    pad = max(1, round(cfg["radius_m"] / resolution))
    suffix = "_20m" if resolution == 20 else ""
    with rasterio.open(RASTER_DIR / f"terrain{suffix}.tif") as src:
        full = Window(0, 0, src.width, src.height)
        win = window if window is not None else full
        padded = Window(win.col_off - pad, win.row_off - pad, win.width + 2 * pad, win.height + 2 * pad)
        padded = padded.intersection(full)
        z = src.read(list(src.descriptions).index("elevation") + 1, window=padded).astype("float32")
        transform = window_transform(win, src.transform)
    water, _ = _read(f"landcover{suffix}", ["share_water"], padded)
    layer = terrain_traps.canyon_layer(z, resolution, cfg, share_water=water["share_water"])
    r0, c0 = int(win.row_off - padded.row_off), int(win.col_off - padded.col_off)
    return layer[r0:r0 + int(win.height), c0:c0 + int(win.width)], transform


def _borders() -> gpd.GeoDataFrame:
    gdf = gpd.read_file(BORDERS).to_crs(CRS)
    gdf["slug"] = gdf["shapeName"].map(slugify)
    return gdf


def municipality_slugs() -> dict[str, str]:
    """slug -> display name ('Bar', 'Herceg Novi')."""
    gdf = _borders()
    return {s: n.replace(" Municipality", "") for s, n in zip(gdf["slug"], gdf["shapeName"])}


def municipality_masks(shape: tuple[int, int], transform: Affine) -> dict[str, np.ndarray]:
    """Boolean mask per municipality on a whole grid (use for the 100 m grid)."""
    gdf = _borders()
    return {
        row.slug: geometry_mask([row.geometry], out_shape=shape, transform=transform, invert=True)
        for row in gdf.itertuples()
    }


def municipality_window(slug: str, resolution: int) -> tuple[Window, Affine, np.ndarray]:
    """Pixel window around one municipality plus its mask, so the 20 m grid is never loaded whole."""
    gdf = _borders()
    geom = gdf.loc[gdf["slug"] == slug, "geometry"].iloc[0]
    with rasterio.open(RASTER_DIR / f"terrain{'_20m' if resolution == 20 else ''}.tif") as src:
        full = Window(0, 0, src.width, src.height)
        window = from_bounds(*geom.bounds, transform=src.transform).round_offsets().round_lengths()
        window = window.intersection(full)
        transform = window_transform(window, src.transform)
    mask = geometry_mask([geom], out_shape=(int(window.height), int(window.width)),
                         transform=transform, invert=True)
    return window, transform, mask

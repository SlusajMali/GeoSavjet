"""Read the exported rasters and the municipality borders."""
import math
import os
import unicodedata
from functools import lru_cache
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from affine import Affine
from dotenv import load_dotenv
from pyproj import Transformer
from rasterio.features import geometry_mask
from rasterio.warp import Resampling, reproject
from scipy.ndimage import distance_transform_edt
from rasterio.windows import Window, from_bounds
from rasterio.windows import transform as window_transform

from geosavjet import agroclimate, terrain_traps

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA_DIR = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RASTER_DIR = DATA_DIR / "raw" / "raster"
BORDERS = DATA_DIR / "raw" / "boundaries" / "geoBoundaries-MNE-ADM1.geojson"  # 23 units, before Tuzi and Zeta
# 25 opštine, OSM admin_level=6 (ODbL), written by scripts/17_location_boundaries.py
BORDERS_25 = DATA_DIR / "derived" / "location" / "municipalities25.gpkg"
PLANTATIONS = DATA_DIR / "derived" / "validation" / "plantations.gpkg"  # OSM orchards and vineyards (20_validate_crops.py)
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


SOIL_TIF = DATA_DIR / "raw" / "soil" / "soil_0-30cm_100m.tif"  # scripts/24_export_soilgrids.py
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


ERA5_TIF = DATA_DIR / "raw" / "climate" / "era5_agroclimate.tif"  # scripts/23_export_era5_land.py
# levelled indices the crop model reads (geosavjet/agroclimate.py has them all)
ERA5_LEVELLED = ("late_frost_0315", "late_frost_0401", "late_frost_0415", "chill_portions_p10", "chill_hours_p10", "gdd10")
ERA5_DIRECT = ("rh_growing",)
# Cold-air pooling (owner task 2026-11-18, privremeno, čeka potvrdu agronoma): on clear spring nights cold air
# collects in hollows and valley floors, a few degrees below the open slope (Geiger, The Climate near the
# Ground). ERA5-Land at 11 km cannot see that, so the late-frost indices of a cell are read POOL_DROP_C colder
# times its cold-air index (terrain_traps.cold_air_pool, 0..1, the measure the canyon mask uses): a full pool
# reads the frost of a place about 460 m higher. Canyon cells themselves get no score at all.
POOL_DROP_C = 3.0


@lru_cache(maxsize=1)
def _era5_grids() -> tuple[dict[str, np.ndarray], Affine]:
    """All bands of the ERA5 agroclimate grid (EPSG:4326, 0.1 degree), sea cells filled from the nearest land."""
    with rasterio.open(ERA5_TIF) as src:
        bands = {n: _fill_nan(src.read(i + 1)) for i, n in enumerate(src.descriptions)}
        return bands, src.transform


def _from_era5(band: np.ndarray, src_transform: Affine, transform: Affine, shape) -> np.ndarray:
    dst = np.empty(shape, dtype="float32")
    reproject(band.astype("float32"), dst, src_transform=src_transform, src_crs="EPSG:4326",
              dst_transform=transform, dst_crs=CRS, resampling=Resampling.bilinear)
    return dst


def era5_crop_frost_bands(bands) -> tuple[str, ...]:
    """Per-crop late-frost bands (agroclimate.frost_band, 2026-12-06) present in the ERA5 grid, without the level
    suffix; frost_days is the yearly frost-day count, not a crop band."""
    return tuple(sorted(n[:-3] for n in bands if n.startswith("frost_") and n.endswith("_l0") and n != "frost_days_l0"))


def load_era5(transform: Affine, elevation: np.ndarray, cold_air: np.ndarray | None = None) -> dict[str, np.ndarray]:
    """ERA5-Land 1991-2020 on any grid, corrected for the cell's elevation against the mean elevation of its
    ERA5 cell (agroclimate.py: linear bands shifted by LAPSE, levelled indices read at the cell's offset).
    `cold_air` (0..1) makes the late-frost indices colder in hollows (POOL_DROP_C); the per-crop late-frost shares
    frost_<crop_id> come back under that name, pooled the same way."""
    bands, src_transform = _era5_grids()
    get = lambda name: _from_era5(bands[name], src_transform, transform, elevation.shape)
    offset = elevation - get("elev_era5")
    out = {name: get(name) + agroclimate.LAPSE * offset for name in agroclimate.LINEAR}
    out.update({name: get(name) for name in ERA5_DIRECT})
    # precipitation: the 1 km WorldClim 1960-1990 pattern times the ERA5-Land change to 1991-2020 (see
    # scripts/23_export_era5_land.py precip_ratio); the 11 km ERA5 rain itself is too smooth over the mountains
    wc, _, wc_transform = _climate_grids()
    precip = np.empty(elevation.shape, dtype="float32")
    reproject(wc["precip_annual"].astype("float32"), precip, src_transform=wc_transform, src_crs=CRS,
              dst_transform=transform, dst_crs=CRS, resampling=Resampling.bilinear)
    out["precip_annual"] = precip * get("precip_ratio")
    pooled = offset if cold_air is None else offset + np.nan_to_num(cold_air) * POOL_DROP_C / -agroclimate.LAPSE
    for name in ERA5_LEVELLED + era5_crop_frost_bands(bands):
        at = pooled if name.startswith(("late_frost", "frost_")) else offset
        out[name] = agroclimate.blend([get(f"{name}_l{i}") for i in range(len(agroclimate.LEVELS_M))], at)
    return out


def load_soil(transform: Affine, shape: tuple[int, int]) -> dict[str, np.ndarray]:
    """SoilGrids 0-30 cm (scripts/24_export_soilgrids.py) on any grid, bilinear from the 100 m file; NaN where
    SoilGrids has no value (water, towns), so the soil factor is then left out, not counted as 0."""
    out = {}
    with rasterio.open(SOIL_TIF) as src:
        for i, name in enumerate(src.descriptions, 1):
            dst = np.full(shape, np.nan, dtype="float32")
            reproject(rasterio.band(src, i), dst, dst_transform=transform, dst_crs=CRS,
                      resampling=Resampling.bilinear, src_nodata=np.nan, dst_nodata=np.nan)
            out[name] = dst
    return out


CHELSA_DIR = DATA_DIR / "raw" / "climate" / "chelsa"  # scripts/36_fetch_chelsa.py
CHELSA_CRS = "EPSG:4326"
_CHELSA_TEMPERATURES = ("tmin_coldest", "tmean_growing", "tmean_summer")


def _chelsa_read(name: str) -> tuple[np.ndarray, Affine]:
    with rasterio.open(CHELSA_DIR / f"chelsa_{name}.tif") as src:
        return src.read(1).astype("float32"), src.transform


@lru_cache(maxsize=1)
def _chelsa_grids() -> tuple[dict[str, np.ndarray], np.ndarray, Affine]:
    """CHELSA v2.1 1981-2010 over Montenegro (30 arc-seconds, EPSG:4326, physical units, NaN = no data) as the
    model keys, the days above 10 C (ngd10, for the gdd10 elevation shift) and the mean Copernicus DEM elevation
    per CHELSA cell. Missing values stay NaN, so a criterion without data drops out instead of reading 0."""
    get = lambda name: _chelsa_read(name)[0]
    elev_mean, transform = _chelsa_read("elev_mean")
    tas = [get(f"tas_{m:02d}") for m in range(4, 11)]
    pr = [get(f"pr_{m:02d}") for m in range(1, 13)]
    bands = {
        "tmin_coldest": get("bio6"),  # mean daily minimum of the coldest month
        "tmean_growing": np.mean(tas, axis=0),  # April-October mean
        "tmean_summer": np.mean(tas[2:5], axis=0),  # June-August mean (c2: plum summer heat, Krpina 2004)
        "gdd10": get("gdd10"),  # heat sum above 10 C, whole year
        "ngd10": get("ngd10"),  # days above 10 C
    }
    # CHELSA leaves gdd10 empty on the highest peaks (Prokletije, about 2350 m) where it counts 0 days above 10 C;
    # the heat sum there is 0, not unknown
    bands["gdd10"] = np.where(np.isnan(bands["gdd10"]) & (bands["ngd10"] == 0), 0.0, bands["gdd10"])
    bands |= {
        "precip_annual": np.sum(pr, axis=0),
        "precip_apr_oct": np.sum(pr[3:10], axis=0),
        "precip_sep": pr[8],
    }
    return bands, _fill_nan(elev_mean), transform


def load_chelsa(transform: Affine, elevation: np.ndarray) -> dict[str, np.ndarray]:
    """CHELSA climate on any grid, bilinear from the 1 km cells. Temperatures are shifted by LAPSE from the mean
    elevation of their CHELSA cell to the cell's own elevation (as load_climate); gdd10 by LAPSE times the days
    above 10 C (first order: each such day gains or loses the same degrees), never below 0. Rain is not shifted."""
    bands, elev_mean, src_transform = _chelsa_grids()
    get = lambda a: _resample(a, src_transform, CHELSA_CRS, transform, elevation.shape)
    delta = LAPSE * (elevation - get(elev_mean))
    out = {name: get(a) for name, a in bands.items()}
    for name in _CHELSA_TEMPERATURES:
        out[name] = out[name] + delta
    out["gdd10"] = np.clip(out["gdd10"] + out.pop("ngd10") * delta, 0.0, None)
    return out


def _resample(a: np.ndarray, src_transform: Affine, src_crs: str, transform: Affine, shape) -> np.ndarray:
    dst = np.full(shape, np.nan, dtype="float32")
    reproject(a.astype("float32"), dst, src_transform=src_transform, src_crs=src_crs, dst_transform=transform,
              dst_crs=CRS, resampling=Resampling.bilinear, src_nodata=np.nan, dst_nodata=np.nan)
    return dst


CORINE_TIF = DATA_DIR / "raw" / "landcover" / "corine_2018_100m.tif"  # scripts/37_fetch_corine_hwsd.py
HWSD_DIR = DATA_DIR / "raw" / "soil" / "hwsd2"
HWSD_TIF = HWSD_DIR / "hwsd_units_me.tif"  # HWSD v2 mapping unit ids, EPSG:4326, 30 arc-seconds, 65535 = none
HWSD_CSV = HWSD_DIR / "hwsd_units_me.csv"  # one row per unit in Montenegro (hwsd_unit_summary)
# HWSD v2 WRB2 codes that are not soil (D_WRB2): open water, glaciers, islands, no data. TC (Technosols) is a soil.
HWSD_NON_SOIL = ("WR", "GG", "IS", "ND")


def load_corine(transform: Affine, shape: tuple[int, int]) -> dict[str, np.ndarray]:
    """CORINE Land Cover 2018 class code (100 m) on any grid, nearest neighbour; NaN outside CORINE coverage, so
    the rock criterion drops out there instead of reading a class."""
    dst = np.full(shape, np.nan, dtype="float32")
    with rasterio.open(CORINE_TIF) as src:
        reproject(rasterio.band(src, 1), dst, dst_transform=transform, dst_crs=CRS, resampling=Resampling.nearest,
                  src_nodata=np.nan, dst_nodata=np.nan)
    return {"corine": dst}


def _mode_by_share(values: list, shares: list[float]):
    """The value whose components hold the largest summed share (first seen wins a tie); None when no value."""
    totals: dict = {}
    for v, s in zip(values, shares):
        if v is not None:
            totals[v] = totals.get(v, 0.0) + s
    return max(totals, key=totals.get) if totals else None


def hwsd_unit_summary(rows: list[dict]) -> dict[int, dict]:
    """Per HWSD v2 mapping unit, from its soil components in the top layer D1 (rows of HWSD2_LAYERS):
    leptosol_share 0..1 (share of components whose WRB reference group is LP, over the listed soil shares;
    HWSD_NON_SOIL components drop out and a unit of only those gets no summary),
    caco3_pct (TCARBON_EQ, share-weighted mean of the components that have it; HWSD writes a missing value as a
    negative number), rootable_depth_class (ROOT_DEPTH 1 deep .. 4 very shallow) and drainage_class (DRAINAGE
    code) as the class holding the largest share. The unit lists its soils without saying where each one lies."""
    units: dict[int, list[dict]] = {}
    for r in rows:
        if r.get("LAYER") == "D1" and r.get("SHARE") is not None and str(r.get("WRB2") or "") not in HWSD_NON_SOIL:
            units.setdefault(int(r["HWSD2_SMU_ID"]), []).append(r)
    out = {}
    for unit, comps in units.items():
        shares = [float(c["SHARE"]) for c in comps]
        total = sum(shares)
        if total <= 0:
            continue
        lep = sum(s for c, s in zip(comps, shares) if str(c.get("WRB2") or "").upper().startswith("LP"))
        caco3 = [(float(c["TCARBON_EQ"]), s) for c, s in zip(comps, shares)
                 if c.get("TCARBON_EQ") is not None and float(c["TCARBON_EQ"]) >= 0]
        weight = sum(s for _, s in caco3)
        valid = lambda v: v if v is not None and not (isinstance(v, (int, float)) and v < 0) and v != "" else None
        out[unit] = {
            "leptosol_share": lep / total,
            "caco3_pct": sum(v * s for v, s in caco3) / weight if weight > 0 else None,
            "rootable_depth_class": _mode_by_share([valid(c.get("ROOT_DEPTH")) for c in comps], shares),
            "drainage_class": _mode_by_share([valid(c.get("DRAINAGE")) for c in comps], shares),
        }
    return out


@lru_cache(maxsize=1)
def _hwsd_table() -> dict[int, tuple[float, float, float]]:
    """unit id -> (leptosol share, CaCO3 %, rootable depth class) from HWSD_CSV; an empty field is NaN."""
    import csv
    num = lambda s: float(s) if s not in (None, "") else np.nan
    with open(HWSD_CSV, encoding="utf-8", newline="") as f:
        return {int(r["unit"]): (num(r["leptosol_share"]), num(r["caco3_pct"]), num(r["rootable_depth_class"]))
                for r in csv.DictReader(f)}


def load_hwsd(transform: Affine, shape: tuple[int, int]) -> dict[str, np.ndarray]:
    """HWSD v2 regional soil on any grid (nearest from the 1 km unit raster): hwsd_leptosol (0..1), hwsd_caco3 (%),
    hwsd_depth_class (1 deep .. 4 very shallow). NaN where no unit, or the unit has no soil rows in the table."""
    units = np.full(shape, np.nan, dtype="float32")
    with rasterio.open(HWSD_TIF) as src:
        band = src.read(1).astype("float32")
        band[band == src.nodata] = np.nan
        reproject(band, units, src_transform=src.transform, src_crs=src.crs, dst_transform=transform, dst_crs=CRS,
                  resampling=Resampling.nearest, src_nodata=np.nan, dst_nodata=np.nan)
    table = _hwsd_table()
    out = {k: np.full(shape, np.nan, dtype="float32") for k in ("hwsd_leptosol", "hwsd_caco3", "hwsd_depth_class")}
    for unit in np.unique(units[np.isfinite(units)]):
        values = table.get(int(unit))
        if values is None:
            continue
        cells = units == unit
        for key, v in zip(("hwsd_leptosol", "hwsd_caco3", "hwsd_depth_class"), values):
            out[key][cells] = v
    return out


def _padded_elevation(resolution: int, window: Window | None, pad: int) -> tuple[np.ndarray, Window, Window, Affine]:
    """Elevation of `window` (None = whole grid) with `pad` cells around it, cut at the grid edge."""
    suffix = "_20m" if resolution == 20 else ""
    with rasterio.open(RASTER_DIR / f"terrain{suffix}.tif") as src:
        full = Window(0, 0, src.width, src.height)
        win = window if window is not None else full
        padded = Window(win.col_off - pad, win.row_off - pad, win.width + 2 * pad, win.height + 2 * pad)
        padded = padded.intersection(full)
        z = src.read(list(src.descriptions).index("elevation") + 1, window=padded).astype("float32")
        transform = window_transform(win, src.transform)
    return z, win, padded, transform


def _crop(a: np.ndarray, win: Window, padded: Window) -> np.ndarray:
    r0, c0 = int(win.row_off - padded.row_off), int(win.col_off - padded.col_off)
    return a[r0:r0 + int(win.height), c0:c0 + int(win.width)]


def load_cold_air(resolution: int, window: Window | None) -> np.ndarray:
    """Cold-air index 0..1 (terrain_traps.cold_air_pool with its default 1 km radius and 100 m depth, the
    values of config canyon) for one window, read with a 1 km margin so a window matches the whole grid."""
    pad = round(terrain_traps.RADIUS_CELLS * 20 / resolution)
    z, win, padded, _ = _padded_elevation(resolution, window, pad)
    return _crop(terrain_traps.cold_air_pool(z, resolution, pad), win, padded)


URBAN_GPKG = DATA_DIR / "derived" / "urban_landuse.gpkg"


def load_urban(transform: Affine, shape: tuple[int, int]) -> np.ndarray | None:
    """1.0 where a 20 m cell centre lies inside an OSM built-up area (landuse residential, commercial,
    industrial, retail, ... or a building footprint), else 0.0. None when scripts/04_extract_urban_landuse.py
    has not been run. Used as a hard mask: those cells score 0 for every crop."""
    if not URBAN_GPKG.exists():
        return None
    from rasterio.features import rasterize
    height, width = shape
    x0, y1 = transform.c, transform.f
    bbox = (x0, y1 + transform.e * height, x0 + transform.a * width, y1)
    df = gpd.read_file(URBAN_GPKG, bbox=bbox)
    if df.empty:
        return np.zeros(shape, dtype="float32")
    mask = rasterize(((g, 1) for g in df.geometry if g is not None and not g.is_empty), out_shape=shape,
                     transform=transform, fill=0, dtype="uint8", all_touched=False)
    return mask.astype("float32")


def load_plantations(transform: Affine, shape: tuple[int, int]) -> np.ndarray | None:
    """True where a cell centre lies inside an OSM landuse=orchard or landuse=vineyard area (olive groves are
    orchards with trees=olive_trees), from PLANTATIONS. None when that file does not exist. Used for the label
    "Postojeći zasad (OSM)" and, in the era5 stack, to exempt plantations from the forest cap (owner 2026-12-07)."""
    if not PLANTATIONS.exists():
        return None
    from rasterio.features import rasterize
    height, width = shape
    x0, y1 = transform.c, transform.f
    bbox = (x0, y1 + transform.e * height, x0 + transform.a * width, y1)
    df = gpd.read_file(PLANTATIONS, bbox=bbox)
    geoms = [g for g in df.geometry if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros(shape, dtype=bool)
    return rasterize(((g, 1) for g in geoms), out_shape=shape, transform=transform, fill=0,
                     dtype="uint8").astype(bool)


MASK_V2_DIR = DATA_DIR / "derived" / "mask_v2"  # scripts/35_build_mask_v2.py: reason_20m.tif, label_20m.tif


def _mask_v2_path(name: str) -> Path:
    path = MASK_V2_DIR / name
    if not path.exists():
        raise FileNotFoundError(f"{path} is missing: run data-prep/scripts/35_build_mask_v2.py first (mask v2, plan "
                                "2026-12-06 Task A3); the crop build never runs without the mask")
    return path


def load_mask_v2(transform: Affine, window: Window | None) -> dict[str, np.ndarray]:
    """Mask v2 for one window of the 20 m grid: mask_reason (uint8, 0 = not masked, else mask_v2.REASONS code) and
    mask_label (uint8, 0 = none, else mask_v2.LABELS code; a label never masks). `transform` must be the window's
    transform on the mask grid (the terrain_20m.tif grid), else ValueError: a shifted mask would cut the wrong cells."""
    out = {}
    for key, name in (("mask_reason", "reason_20m.tif"), ("mask_label", "label_20m.tif")):
        with rasterio.open(_mask_v2_path(name)) as src:
            win = window if window is not None else Window(0, 0, src.width, src.height)
            expected = window_transform(win, src.transform)
            if not expected.almost_equals(transform, precision=1e-6):
                raise ValueError(f"{name}: window transform {tuple(transform)[:6]} is not on the mask grid "
                                 f"{tuple(expected)[:6]}")
            arr = src.read(1, window=win).astype("uint8")
            if arr.shape != (int(win.height), int(win.width)):
                raise ValueError(f"{name}: read {arr.shape} cells for a window of {(int(win.height), int(win.width))}; "
                                 "the mask grid is smaller than the 20 m grid")
            out[key] = arr
    return out


def overview_mask(window: Window | None = None, band_rows: int = 160) -> np.ndarray:
    """100 m cells that mask v2 removes on the overview map: True when at least 13 of the 25 cells of 20 m inside
    the 100 m cell have a mask reason (the 13-of-25 rule of the canyon overview, terrain_traps.block_canyon).

    `window` is in cells of the 100 m grid (None = the whole country); the mask grid has the 100 m grid's origin
    and 5 times its cells (ValueError otherwise, as in overview_canyon). Read `band_rows` rows of 100 m cells at a
    time."""
    with rasterio.open(RASTER_DIR / "terrain.tif") as coarse, rasterio.open(_mask_v2_path("reason_20m.tif")) as src:
        aligned = (coarse.transform.c == src.transform.c and coarse.transform.f == src.transform.f
                   and src.width == 5 * coarse.width and src.height == 5 * coarse.height)
        if not aligned:
            raise ValueError("the mask v2 grid must have the origin of the 100 m grid and 5 times its cells")
        full = Window(0, 0, coarse.width, coarse.height)
        win = window if window is not None else full
        out = np.zeros((int(win.height), int(win.width)), dtype=bool)
        for r in range(0, int(win.height), band_rows):
            h = min(band_rows, int(win.height) - r)
            band = Window(5 * int(win.col_off), 5 * (int(win.row_off) + r), 5 * int(win.width), 5 * h)
            masked = (src.read(1, window=band) > 0).astype("float32")
            out[r:r + h] = terrain_traps.block_canyon(masked)
    return out


def load_stack(resolution: int, ndvi_year: int = 2026, window: Window | None = None,
               with_ndvi: bool = True, with_climate: bool = False, era5: bool = False) -> tuple[dict[str, np.ndarray], Affine]:
    """All layers for one grid (resolution 20 or 100 m), optionally one window of it. With era5=True the climate
    is ERA5-Land 1991-2020 with frost, chill and warmth (load_era5) plus SoilGrids (load_soil), as the crop model
    uses since 2026-11-18; without it WorldClim 1960-1990 (load_climate, still used by the solar model). At 20 m the
    stack also holds mask_reason and mask_label (load_mask_v2)."""
    suffix = "_20m" if resolution == 20 else ""
    stack, transform = _read(f"terrain{suffix}", _TERRAIN, window)
    stack.update(_read(f"landcover{suffix}", _LANDCOVER, window)[0])
    if with_ndvi:
        stack.update(_read(f"ndvi_{ndvi_year}{suffix}", _NDVI, window)[0])
    if with_climate and era5:
        stack.update(load_soil(transform, stack["elevation"].shape))
        stack.update(load_era5(transform, stack["elevation"], load_cold_air(resolution, window)))
        # CHELSA 1981-2010 at 1 km is the base climate (plan 2026-12-06); ERA5-Land keeps frost and chill. The
        # mean yearly minimum moves with the CHELSA - ERA5 coldest-month difference (spec 10.4, procjena).
        chelsa = load_chelsa(transform, stack["elevation"])
        stack["abs_min"] = stack["abs_min"] + (chelsa["tmin_coldest"] - stack["tmin_coldest"])
        stack.update(chelsa)
        # rock (CORINE 2018 classes 332/333) and the regional soil mix (HWSD v2), Task B3
        stack.update(load_corine(transform, stack["elevation"].shape))
        stack.update(load_hwsd(transform, stack["elevation"].shape))
        plantation = load_plantations(transform, stack["elevation"].shape)
        if plantation is not None:
            stack["plantation"] = plantation  # exempts OSM plantations from the forest cap (owner 2026-12-07)
    elif with_climate:
        stack.update(load_climate(transform, stack["elevation"]))
    if resolution == 20:
        urban = load_urban(transform, stack["elevation"].shape)
        if urban is not None:
            stack["urban"] = urban
        # mask v2 (Task B7): scoring.score_cells_v2 gives no index where mask_reason > 0; the 100 m overview uses
        # overview_mask instead
        stack.update(load_mask_v2(transform, window))
    return stack, transform


@lru_cache(maxsize=4)
def _reservoir_cells(resolution: int, seed_lon: float, seed_lat: float, water_share: float) -> tuple[np.ndarray, np.ndarray]:
    """(rows, columns) on the whole grid of the water cells of the reservoir that holds the seed point.

    The water is found by reading a window around the seed and doubling it until the water no longer touches
    a window edge (or the window is the whole grid), so a window of any size later sees the same water, also
    the part that is 40 km from the seed. Raises ValueError when the seed is not water."""
    suffix = "_20m" if resolution == 20 else ""
    with rasterio.open(RASTER_DIR / f"landcover{suffix}.tif") as src:
        band = list(src.descriptions).index("share_water") + 1
        full = Window(0, 0, src.width, src.height)
        x, y = Transformer.from_crs("EPSG:4326", CRS, always_xy=True).transform(seed_lon, seed_lat)
        col, row = ~src.transform @ (x, y)
        col, row = int(col), int(row)
        half = max(50, round(10_000 / resolution))  # 10 km
        while True:
            win = Window(col - half, row - half, 2 * half + 1, 2 * half + 1).intersection(full)
            share = src.read(band, window=win).astype("float32")
            water = terrain_traps.reservoir_water(share, (row - int(win.row_off), col - int(win.col_off)), water_share)
            touches = ((win.row_off > 0 and water[0].any()) or (win.col_off > 0 and water[:, 0].any())
                       or (win.row_off + win.height < full.height and water[-1].any())
                       or (win.col_off + win.width < full.width and water[:, -1].any()))
            if not touches:
                break
            half *= 2
    rows, cols = np.nonzero(water)
    return rows + int(win.row_off), cols + int(win.col_off)


def load_canyon(resolution: int, window: Window | None, cfg: dict) -> tuple[np.ndarray, Affine]:
    """Canyon layer (1 = canyon, 0 = open, NaN = no elevation) for one window of the 20 m grid, or of the 100 m
    grid when cfg["reservoirs"] is empty (the reservoir banks are only supported on the 20 m grid).

    The elevation is read with a margin of cfg["radius_m"] around the window (cut at the grid edge), so a
    window gives the same values as the whole grid. After the terrain rule, every land cell within
    buffer_m of the water of each reservoir in cfg["reservoirs"] (the Piva reservoir) is canyon too; the
    water itself stays open. `cfg` is config["canyon"]."""
    reservoirs = cfg.get("reservoirs", [])
    if reservoirs and resolution != 20:
        raise ValueError("canyon reservoirs are only supported on the 20 m grid (the dam cell is not reliably "
                         f"water at {resolution} m), got resolution {resolution}")
    margin_m = max([cfg["radius_m"], *(r["buffer_m"] for r in reservoirs)])
    pad = max(1, math.ceil(margin_m / resolution))
    suffix = "_20m" if resolution == 20 else ""
    z, win, padded, transform = _padded_elevation(resolution, window, pad)
    water, _ = _read(f"landcover{suffix}", ["share_water"], padded)
    share = water["share_water"]
    layer = terrain_traps.canyon_layer(z, resolution, cfg, share_water=share)
    for res in reservoirs:
        rows, cols = _reservoir_cells(resolution, res["seed_lon"], res["seed_lat"], res["water_share"])
        rows, cols = rows - int(padded.row_off), cols - int(padded.col_off)
        inside = (rows >= 0) & (rows < z.shape[0]) & (cols >= 0) & (cols < z.shape[1])
        lake = np.zeros(z.shape, dtype=bool)
        lake[rows[inside], cols[inside]] = True
        land = ~np.isnan(z) & ~(np.nan_to_num(share) > res["water_share"])
        layer[terrain_traps.buffer_land(lake, land, resolution, res["buffer_m"])] = 1.0
    return _crop(layer, win, padded), transform


def overview_canyon(cfg: dict, window: Window | None = None, band_rows: int = 160) -> np.ndarray:
    """100 m cells that are canyon (inaccessible) on the overview map: True when at least 13 of the 25 cells
    of 20 m inside the 100 m cell are canyon (owner ruling 2026-10-30; terrain_traps.block_canyon).

    `window` is in cells of the 100 m grid (None = the whole country); the 20 m grid has the same origin and
    5 times as many cells. The 20 m canyon layer (with the Piva banks) is made `band_rows` rows of 100 m
    cells at a time, so the 20 m grid is never held whole. `cfg` is config["canyon"]."""
    with rasterio.open(RASTER_DIR / "terrain.tif") as coarse, rasterio.open(RASTER_DIR / "terrain_20m.tif") as fine:
        full = Window(0, 0, coarse.width, coarse.height)
        aligned = (coarse.transform.c == fine.transform.c and coarse.transform.f == fine.transform.f
                   and fine.width == 5 * coarse.width and fine.height == 5 * coarse.height)
    if not aligned:
        raise ValueError("the 20 m grid must have the origin of the 100 m grid and 5 times its cells")
    win = window if window is not None else full
    out = np.zeros((int(win.height), int(win.width)), dtype=bool)
    for r in range(0, int(win.height), band_rows):
        h = min(band_rows, int(win.height) - r)
        band = Window(5 * int(win.col_off), 5 * (int(win.row_off) + r), 5 * int(win.width), 5 * h)
        canyon, _ = load_canyon(20, band, cfg)
        out[r:r + h] = terrain_traps.block_canyon(canyon)
    return out


@lru_cache(maxsize=2)
def _read_borders(source: str) -> gpd.GeoDataFrame:
    if source == "geoboundaries":
        gdf = gpd.read_file(BORDERS).to_crs(CRS)
        gdf["slug"] = gdf["shapeName"].map(slugify)
        gdf["name"] = gdf["shapeName"].str.replace(" Municipality", "", regex=False).str.strip()
        return gdf
    gdf = gpd.read_file(BORDERS_25).to_crs(CRS)
    if len(gdf) != 25:
        raise ValueError(f"{BORDERS_25} has {len(gdf)} units, expected 25 (run scripts/17_location_boundaries.py)")
    return gdf


def _borders() -> gpd.GeoDataFrame:
    """Municipality borders in CRS with columns slug and name. Since 2026-11-10 the 25 current opštine from OSM
    (BORDERS_25, incl. Tuzi and Zeta); GEOSAVJET_BORDERS=geoboundaries gives the older 23-unit file."""
    source = "geoboundaries" if os.environ.get("GEOSAVJET_BORDERS") == "geoboundaries" or not BORDERS_25.exists() \
        else "osm25"
    return _read_borders(source).copy()


def municipality_slugs() -> dict[str, str]:
    """slug -> display name ('Bar', 'Herceg Novi')."""
    gdf = _borders()
    return dict(zip(gdf["slug"], gdf["name"]))


def municipality_geometries() -> dict:
    """slug -> shapely geometry in the raster CRS (EPSG:32634)."""
    gdf = _borders()
    return dict(zip(gdf["slug"], gdf.geometry))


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

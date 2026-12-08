"""Turn the raster layers into a 0..100 suitability index for one crop (model v2, plan 2026-12-06 Task B4).

FAO land evaluation (Sys et al. 1991/1993), limitation + square-root method:
1. Each criterion the crop gives class limits for is rated 0..100 by `rate`: 100 inside the ideal range, 85 at the
   S1/S2 limit, 60 at S2/S3, 40 at S3/N, 0 at the outer N limit (scale of Yossif et al. 2021 Table 1).
2. Climate criteria form the climate index CI = Rmin x sqrt(product of the other ratings / 100) (`sqrt_index`).
3. The land index is the same formula over [CI] + terrain criteria + soil criteria.
A criterion whose layer is missing for a cell drops out of the formula (never counts as 0); `missing_count` tells
how many dropped, for the confidence. The criterion with the lowest rating is the cell's limiting factor.

Kept outside the index: hard masks (hard_mask, mask v2 `mask_reason`), canyon (no score) and the forest cap of the
crops that carry `forest_cap` (every crop since owner decision 2026-12-07; OSM plantations, CORINE permanent crops
and CORINE 242/243 are exempt). Masked cells are NaN, never 0.
Removed in v2: the weighted mean and its weights, the elevation/slope/cold/warmth min-cap, late_frost_cap, the NDVI
factor and the old land-cover factor (owner decision 2026-11-10 already took land cover out of the score).
"""
import numpy as np

EXCLUDE_SHARE = 0.15  # built-up + water share above this removes the cell (was 0.30; mixed town-edge cells slipped through)
# hard mask by the dominant ESA WorldCover class: no crop grows there physically.
# 70 snow and ice, 90 herbaceous wetland, 95 mangroves. Built-up (50) and water (80) are masked by their
# share (EXCLUDE_SHARE) and the OSM urban layer. Tree cover (10), shrubland (20), grassland (30), cropland (40),
# bare / sparse vegetation (60) and moss and lichen (100) are NOT masked: climate and terrain decide there.
HARD_MASK_CLASSES = (70, 90, 95)
FLAT_DEG = 2.0  # below this slope the sun direction means nothing: aspect is left out there
# HWSD v2 is used as a soft rating only where the soil unit is at least 80 % Leptosol (spec 6.2)
LEPTOSOL_MIN = 0.8
# CORINE 2018: 332 bare rocks = N, 333 sparsely vegetated areas = S3 (spec 6.2); every other class 100
ROCK_CLASSES = {"332": 0, "333": 40}

# criterion id -> (stack key, group). "<crop>" in a key is replaced by the crop id (per-crop late-frost band, Task B1).
CRITERIA: dict[str, tuple[str, str]] = {
    "cold": ("tmin_coldest", "climate"),
    "abs_min": ("abs_min", "climate"),
    "warmth": ("tmean_growing", "climate"),
    "gdd": ("gdd10", "climate"),
    "frost": ("frost_<crop>", "climate"),
    "chill": ("chill_portions_p10", "climate"),
    "precip": ("precip_annual", "climate"),
    "precip_season": ("precip_apr_oct", "climate"),
    "precip_sep": ("precip_sep", "climate"),
    "humidity": ("rh_growing", "climate"),
    "slope": ("slope", "terrain"),
    "elevation": ("elevation", "terrain"),
    "aspect": ("northness", "terrain"),
    "rock": ("corine", "soil"),
    "leptosol": ("hwsd_leptosol", "soil"),
    "ph": ("ph_h2o", "soil"),
    # added in c2 (2026-12-06), after ph so the codes 1-16 of the earlier builds keep their meaning
    "chill_hours": ("chill_hours_p10", "climate"),  # hours 0-7.2 C, 1 Nov-28 Feb, 9 winters in 10 (ERA5-Land)
    "summer": ("tmean_summer", "climate"),  # June-August mean (CHELSA)
}
FOREST_CODE = 17  # forest: tree cover needs clearing (limiting code where the forest cap binds)
# 0 = none; the criteria in CRITERIA order, skipping FOREST_CODE (17 was taken before chill_hours and summer came)
CRITERION_CODES: dict[str, int] = {cid: i if i < FOREST_CODE else i + 1 for i, cid in enumerate(CRITERIA, start=1)}
S1_RATING = 85.0  # a cell whose lowest rating is at or above this has no class-relevant limit

# rating at each class edge from the inside out: ideal, S1/S2, S2/S3, S3/N, outer N
_EDGES = (("ideal", 100.0), ("s1", 85.0), ("s2", 60.0), ("s3", 40.0), ("n", 0.0))


def _excluded(shares: dict[str, np.ndarray], urban: np.ndarray | None = None) -> np.ndarray:
    """Built-up or water cell; `urban` (1 = inside an OSM residential/commercial/industrial area or a building
    footprint, see layers.load_urban) removes the cell even when WorldCover still sees gardens in it."""
    out = (shares["share_built"] + shares["share_water"]) > EXCLUDE_SHARE
    if urban is not None:
        out = out | (np.nan_to_num(urban) >= 1.0)
    return out


def hard_mask(layers: dict[str, np.ndarray]) -> np.ndarray:
    """True where no crop can grow: built-up or water share above EXCLUDE_SHARE, inside an OSM built-up area,
    or a dominant WorldCover class in HARD_MASK_CLASSES. These cells get no index (NaN) and never form zones."""
    shares = {k: layers[k] for k in ("share_tree", "share_crop", "share_built", "share_water")}
    return _excluded(shares, layers.get("urban")) | np.isin(layers["class"], HARD_MASK_CLASSES)


def rate(x: np.ndarray, lim: dict) -> np.ndarray:
    """FAO rating 0..100 of `x` against nested class limits `lim` (`ideal`, `s1`, `s2`, `s3`, `n`, each [lo, hi]):
    100 inside ideal, linear to 85 at the s1 edge, 60 at s2, 40 at s3, 0 at n, 0 outside n; NaN stays NaN.
    With `classes` in `lim` (rock), x is a class code: the map gives the rating, every other class 100.
    With `floor` in `lim`, no rating falls below it (plum frost, owner decision 2026-12-06: frost alone never makes
    land N; owner 2026-12-07 raised that floor to 60, the S2/S3 edge)."""
    x = np.asarray(x, dtype="float64")
    if "classes" in lim:
        out = np.full(x.shape, 100.0)
        for code, value in lim["classes"].items():
            out[x == float(code)] = value
        out[np.isnan(x)] = np.nan
        return out
    out = np.zeros(x.shape)
    lo = [float(lim[k][0]) for k, _ in _EDGES]
    hi = [float(lim[k][1]) for k, _ in _EDGES]
    vals = [v for _, v in _EDGES]
    out[(x >= lo[0]) & (x <= hi[0])] = 100.0
    for i in range(1, len(_EDGES)):  # segment between edge i (outer) and edge i-1 (inner) on each side
        if lo[i] < lo[i - 1]:
            m = (x >= lo[i]) & (x < lo[i - 1])
            out[m] = vals[i] + (x[m] - lo[i]) / (lo[i - 1] - lo[i]) * (vals[i - 1] - vals[i])
        if hi[i] > hi[i - 1]:
            m = (x > hi[i - 1]) & (x <= hi[i])
            out[m] = vals[i] + (hi[i] - x[m]) / (hi[i] - hi[i - 1]) * (vals[i - 1] - vals[i])
    if "floor" in lim:
        out = np.maximum(out, float(lim["floor"]))
    out[np.isnan(x)] = np.nan
    return out


def sqrt_index(ratings: list[np.ndarray]) -> np.ndarray:
    """Square-root index per cell: Rmin x sqrt(product of the other ratings / 100 each). NaN ratings drop out;
    one rating gives itself, none gives NaN. A tied minimum is taken out of the product once."""
    r = np.stack([np.asarray(a, dtype="float64") for a in ratings])
    valid = ~np.isnan(r)
    any_valid = valid.any(axis=0)
    with np.errstate(invalid="ignore", divide="ignore", all="ignore"):
        rmin = np.where(any_valid, np.nanmin(np.where(valid, r, np.inf), axis=0), np.nan)
        prod_all = np.prod(np.where(valid, r / 100.0, 1.0), axis=0)
        others = np.where(rmin > 0, prod_all / (rmin / 100.0), 0.0)
        out = rmin * np.sqrt(others)
    return np.where(any_valid, out, np.nan)


def _layer(cid: str, crop_id: str | None) -> str:
    key = CRITERIA[cid][0]
    if "<crop>" in key:
        if not crop_id:
            raise ValueError(f"criterion {cid!r} reads a per-crop band: pass crop_id (or 'id' in the crop)")
        key = key.replace("<crop>", crop_id)
    return key


def _applies(cid: str, lim: dict, stack: dict) -> np.ndarray | None:
    """Where the criterion applies at all (None = everywhere). Outside, it is left out, not rated and not missing:
    aspect on flat ground, a criterion with `above_m` below / `below_m` above that elevation, HWSD below LEPTOSOL_MIN
    Leptosol."""
    where = None
    if cid == "aspect" and "slope" in stack:
        where = np.asarray(stack["slope"]) >= FLAT_DEG
    if "above_m" in lim:
        high = np.asarray(stack["elevation"]) > lim["above_m"]
        where = high if where is None else where & high
    if "below_m" in lim:
        low = np.asarray(stack["elevation"]) < lim["below_m"]
        where = low if where is None else where & low
    if cid == "leptosol" and "hwsd_leptosol" in stack:
        mostly = np.asarray(stack["hwsd_leptosol"]) >= LEPTOSOL_MIN
        where = mostly if where is None else where & mostly
    return where


def criterion_layers(crop: dict, crop_id: str | None = None) -> dict[str, str]:
    """{criterion id: stack key} the crop's criteria read (frost -> frost_<crop_id>). The build checks every key is in
    the stack before scoring, because score_cells_v2 itself treats an absent layer as missing data."""
    crop_id = crop_id or crop.get("id")
    return {cid: _layer(cid, crop_id) for cid in _criteria(crop)}


def _criteria(crop: dict) -> dict:
    crit = crop.get("criteria", {})
    unknown = set(crit) - set(CRITERIA)
    if unknown:
        raise ValueError(f"unknown criterion ids {sorted(unknown)}, known: {list(CRITERIA)}")
    return crit


def _rate_all(stack: dict, crop: dict, crop_id: str | None) -> dict[str, np.ndarray]:
    shape = np.shape(stack["elevation"])
    ratings = {}
    for cid, lim in _criteria(crop).items():
        key = _layer(cid, crop_id)
        if key not in stack:
            ratings[cid] = np.full(shape, np.nan)
            continue
        r = rate(stack[key], {"classes": ROCK_CLASSES, **lim} if cid == "rock" else lim)
        where = _applies(cid, lim, stack)
        ratings[cid] = r if where is None else np.where(where, r, np.nan)
    return ratings


def missing_count(stack: dict, crop: dict, crop_id: str | None = None) -> np.ndarray:
    """Per cell, how many of the crop's criteria dropped out for missing data (layer NaN or absent), for the
    confidence (spec 10.6). A criterion left out by design (flat aspect, above_m, below_m, little Leptosol) is not missing."""
    crop_id = crop_id or crop.get("id")
    out = np.zeros(np.shape(stack["elevation"]), dtype="uint8")
    for cid, lim in _criteria(crop).items():
        key = _layer(cid, crop_id)
        if key not in stack:
            out += 1
            continue
        gone = np.isnan(np.asarray(stack[key], dtype="float64"))
        where = _applies(cid, lim, stack)
        if cid == "leptosol":
            where = None  # a NaN Leptosol share is exactly the unknown case; the gate cannot exclude it
        out += (gone if where is None else gone & where).astype("uint8")
    return out


def score_cells_v2(stack: dict, crop: dict, crop_id: str | None = None):
    """Return (index float32 0..100, {criterion: rating 0..100}, limiting uint8 code).

    index is NaN where hard_mask, mask v2 (`mask_reason` > 0) or canyon (`canyon` == 1) removes the cell, and
    where no criterion has data. limiting is the CRITERION_CODES code of the lowest rating over all criteria used
    (single climate criteria, not CI); 0 where nothing was rated, the cell is masked, or its lowest rating is
    >= 85 (FAO S1: no class-relevant limit); FOREST_CODE where the forest cap lowers the index. `crop_id` (or `id` in the
    crop) names the per-crop late-frost band frost_<crop_id>."""
    crop_id = crop_id or crop.get("id")
    ratings = _rate_all(stack, crop, crop_id)
    shape = np.shape(stack["elevation"])
    groups = {"climate": [], "terrain": [], "soil": []}
    for cid, r in ratings.items():
        groups[CRITERIA[cid][1]].append(r)
    land = ([sqrt_index(groups["climate"])] if groups["climate"] else []) + groups["terrain"] + groups["soil"]
    index = sqrt_index(land) if land else np.full(shape, np.nan)

    forest = crop.get("forest_cap")
    if forest is not None:
        # owner 2026-12-07: WorldCover calls olive groves and orchards trees; OSM plantations and CORINE permanent
        # crops (221 vineyards, 222 orchards, 223 olive groves) keep their grade; owner 2026-12-07 (later): so do 242
        # mixed small plots and 243 farmland with natural vegetation (old overgrown olive terraces and orchards)
        corine = stack.get("corine", np.nan)
        planted = (np.nan_to_num(stack.get("plantation", 0.0)) > 0) | np.isin(corine, (221, 222, 223, 242, 243))
        capped = (stack["class"] == forest["class"]) & (index > forest["max_score"]) & ~planted
        index = np.where(capped, forest["max_score"], index)

    masked = hard_mask(stack)
    if "mask_reason" in stack:
        masked = masked | (np.nan_to_num(stack["mask_reason"]) > 0)
    if "canyon" in stack:
        masked = masked | (stack["canyon"] == 1.0)
    index = np.where(masked, np.nan, index)

    limiting = np.zeros(shape, dtype="uint8")
    if forest is not None:
        limiting = np.where(capped, FOREST_CODE, 0).astype("uint8")
    if ratings:
        ids = sorted(ratings, key=CRITERION_CODES.get)  # a tie goes to the first criterion in CRITERIA order
        r = np.stack([ratings[c] for c in ids])
        codes = np.array([CRITERION_CODES[c] for c in ids], dtype="uint8")
        lowest = codes[np.argmin(np.where(np.isnan(r), np.inf, r), axis=0)]
        none = np.isnan(r).all(axis=0) | masked | (np.nanmin(np.where(np.isnan(r), np.inf, r), axis=0) >= S1_RATING)
        limiting = np.where((limiting == FOREST_CODE) & ~masked, FOREST_CODE, np.where(none, 0, lowest)).astype("uint8")
    return index.astype("float32"), ratings, limiting


# FAO classes (Sys 1991 via Azadi & Baghernejad 2018): on the index S1 > 75, S2 50-75, S3 25-50, N < 25;
# on a single rating S1 >= 85, S2 >= 60, S3 >= 40, N below (the class edges of `rate`)
CLASS_INDEX_EDGES = (75.0, 50.0, 25.0)
CLASS_RATING_EDGES = (85.0, 60.0, 40.0)


def fao_class(index: np.ndarray, ratings: dict[str, np.ndarray]) -> np.ndarray:
    """FAO class per cell, uint8: 1 S1, 2 S2, 3 S3, 4 N, 0 no data (NaN index: masked, outside, nothing rated).

    Limitation method: the worst factor sets the class, so the class is the worse of the class of the index and the
    class of the lowest rating. The index is rounded to a whole number first (as written to the .bin file), so the
    browser's score and the class agree. NaN ratings drop out; a cell with no rating is classed by its index alone."""
    idx = np.rint(np.asarray(index, dtype="float64"))
    s1, s2, s3 = CLASS_INDEX_EDGES
    with np.errstate(invalid="ignore"):
        by_index = np.where(idx > s1, 1, np.where(idx >= s2, 2, np.where(idx >= s3, 3, 4)))
    out = by_index
    if ratings:
        r = np.stack([np.asarray(a, dtype="float64") for a in ratings.values()])
        lowest = np.min(np.where(np.isnan(r), np.inf, r), axis=0)
        e1, e2, e3 = CLASS_RATING_EDGES
        by_rating = np.where(lowest >= e1, 1, np.where(lowest >= e2, 2, np.where(lowest >= e3, 3, 4)))
        out = np.maximum(by_index, by_rating)
    return np.where(np.isnan(idx), 0, out).astype("uint8")

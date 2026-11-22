"""Turn the raster layers into a 0..100 suitability score for one crop.

Every factor becomes a 0..1 value; the score is the weighted mean of the factors that
exist for that cell (a missing factor is dropped, not counted as zero).

Owner decision 2026-11-10: land cover is no longer a factor and no longer caps the score
(M = min(elevation, slope, cold, warmth)). From the satellite an olive grove or orchard looks like
forest (92 % of OSM olive-grove cells are WorldCover tree cover), so the old tree-cover factor 0.35
held them down. Land cover now only removes cells where no crop can grow (hard_mask); tree cover
is shown as a label on the zone ("provjeri na terenu"), see zones.find_zones (tree_share).
Owner decision 2026-11-20: a dominant tree-cover cell scores at most forest_cap.max_score, only for the crops
that carry forest_cap in crops.json (the 7 new crops, which have no mapped plantations in Montenegro).
"""
import numpy as np

EXCLUDE_SHARE = 0.15  # built-up + water share above this removes the cell (was 0.30; mixed town-edge cells slipped through)
# hard mask by the dominant ESA WorldCover class: no crop grows there physically.
# 70 snow and ice, 90 herbaceous wetland, 95 mangroves. Built-up (50) and water (80) are masked by their
# share (EXCLUDE_SHARE) and the OSM urban layer. Tree cover (10), shrubland (20), grassland (30), cropland (40),
# bare / sparse vegetation (60) and moss and lichen (100) are NOT masked: climate and terrain decide there.
HARD_MASK_CLASSES = (70, 90, 95)
# ---- old model, kept only for the validation comparison (20_validate_crops.py, landcover_cap=True) ----
# land cover factor of tree cover in the old cap (until 2026-11-10)
TREE_SCORE = 0.35
FROST_KEYS = ("late_frost_0315", "late_frost_0401", "late_frost_0415")  # a crop names the late-frost window that fits its bloom
FLAT_DEG = 2.0  # below this slope the sun direction means nothing
# score of the land that is neither tree nor crop, by the cell's dominant class
OTHER_LAND = {30: 0.9, 20: 0.7, 60: 0.4}
OTHER_DEFAULT = 0.2


def trapezoid(x: np.ndarray, ideal: tuple[float, float], ok: tuple[float, float]) -> np.ndarray:
    """1.0 inside `ideal`, linear down to 0.0 at the edges of `ok`, 0.0 outside, NaN stays NaN."""
    x = np.asarray(x, dtype="float64")
    out = np.zeros_like(x)
    out[(x >= ideal[0]) & (x <= ideal[1])] = 1.0
    if ideal[0] > ok[0]:
        m = (x >= ok[0]) & (x < ideal[0])
        out[m] = (x[m] - ok[0]) / (ideal[0] - ok[0])
    if ok[1] > ideal[1]:
        m = (x > ideal[1]) & (x <= ok[1])
        out[m] = (ok[1] - x[m]) / (ok[1] - ideal[1])
    out[np.isnan(x)] = np.nan
    return out


def _excluded(shares: dict[str, np.ndarray], urban: np.ndarray | None = None) -> np.ndarray:
    """Built-up or water cell; `urban` (1 = inside an OSM residential/commercial/industrial area or a building
    footprint, see layers.load_urban) removes the cell even when WorldCover still sees gardens in it."""
    out = (shares["share_built"] + shares["share_water"]) > EXCLUDE_SHARE
    if urban is not None:
        out = out | (np.nan_to_num(urban) >= 1.0)
    return out


def hard_mask(layers: dict[str, np.ndarray]) -> np.ndarray:
    """True where no crop can grow: built-up or water share above EXCLUDE_SHARE, inside an OSM built-up area,
    or a dominant WorldCover class in HARD_MASK_CLASSES. These cells score 0 and never form zones."""
    shares = {k: layers[k] for k in ("share_tree", "share_crop", "share_built", "share_water")}
    return _excluded(shares, layers.get("urban")) | np.isin(layers["class"], HARD_MASK_CLASSES)


def landcover_score(shares: dict[str, np.ndarray], dominant: np.ndarray, urban: np.ndarray | None = None) -> np.ndarray:
    """Cropland 1.0, tree cover TREE_SCORE, other land by dominant class; built or water cell -> 0.0."""
    land = 1.0 - shares["share_built"] - shares["share_water"]
    other = np.clip(land - shares["share_tree"] - shares["share_crop"], 0.0, None)
    other_score = np.full(np.shape(dominant), OTHER_DEFAULT)
    for code, value in OTHER_LAND.items():
        other_score[dominant == code] = value
    with np.errstate(invalid="ignore", divide="ignore"):
        raw = (shares["share_crop"] * 1.0 + shares["share_tree"] * TREE_SCORE + other * other_score) / land
    raw = np.where(land > 0, raw, 0.0)
    return np.where(_excluded(shares, urban), 0.0, np.clip(raw, 0.0, 1.0))


def score_cells(layers: dict[str, np.ndarray], crop: dict, weights: dict, landcover_cap: bool = False):
    """Return (score 0..100 float32, {factor: 0..1 array}). Hard-masked cells (hard_mask) score 0.

    If `layers` has a "canyon" layer (1 = canyon, 0 = open, NaN = unknown), canyon cells get NaN: no score at
    all ("nepristupačno", Vasilije's rule), so they never form zones or count as good land.
    landcover_cap=True gives the OLD model (until 2026-11-10: land cover factor in the cap, only built-up and
    water masked); it exists only so 20_validate_crops.py can compare old and new."""
    shares = {k: layers[k] for k in ("share_tree", "share_crop", "share_built", "share_water")}
    missing = np.full(np.shape(layers["elevation"]), np.nan)

    def opt(key: str) -> np.ndarray:
        """the factor of an optional range; NaN (left out of the mean and the cap) without the range or the layer"""
        return trapezoid(layers[key], crop[key]["ideal"], crop[key]["ok"]) if key in crop and key in layers else missing

    cold_key = "abs_min" if "abs_min" in crop else "tmin_coldest"
    factors = {
        "elevation": opt("elevation"),
        "slope": trapezoid(layers["slope"], crop["slope"]["ideal"], crop["slope"]["ok"]),
        "ndvi": np.clip((layers["ndvi"] - 0.2) / 0.4, 0.0, 1.0),
        "cold": opt(cold_key),
        "warmth": trapezoid(layers["tmean_growing"], crop["tmean_growing"]["ideal"], crop["tmean_growing"]["ok"]),
        "precip": trapezoid(layers["precip_annual"], crop["precip_annual"]["ideal"], crop["precip_annual"]["ok"]),
        "humidity": opt("rh_growing"),
    }
    # added 2026-11-18 (ERA5-Land 1991-2020 and SoilGrids, layers.load_era5 / load_soil): weighted only, never in
    # the cap. A crop without a range for one of them, or a cell without the layer, leaves that factor out.
    frost_key = next((k for k in FROST_KEYS if k in crop), None)
    for name, key in (("frost", frost_key), ("chill", "chill_portions_p10"), ("gdd", "gdd10"), ("soil", "ph_h2o")):
        factors[name] = opt(key) if key else missing
    if crop["sun"] == "south":
        sun = (-layers["northness"] + 1.0) / 2.0
        factors["aspect"] = np.where(layers["slope"] < FLAT_DEG, 0.5, sun)
    else:
        factors["aspect"] = np.full(np.shape(layers["elevation"]), np.nan)

    w = dict(weights)
    if crop["sun"] != "south":
        w["aspect"] = 0.0
    num = np.zeros(np.shape(layers["elevation"]))
    den = np.zeros(np.shape(layers["elevation"]))
    for name, weight in w.items():
        f = factors[name]
        valid = ~np.isnan(f) & (weight > 0)
        num += np.where(valid, weight * np.nan_to_num(f), 0.0)
        den += np.where(valid, weight, 0.0)
    with np.errstate(invalid="ignore", divide="ignore"):
        score = np.where(den > 0, num / den * 100.0, np.nan)
    # the most limiting of elevation, slope, cold and warmth caps the score: a factor that is out of
    # range cannot be made up for by good values elsewhere (sea-level apples, cliffs, frost)
    caps = ["elevation", "slope", "cold", "warmth"]
    if landcover_cap:
        factors["landcover"] = landcover_score(shares, layers["class"], layers.get("urban"))
        caps.append("landcover")
    limiting = np.fmin.reduce([factors[k] for k in caps])  # fmin skips a cap the crop has no range for
    score = score * limiting
    # late-frost cap (owner decision 2026-11-19): a bloom-sensitive crop scores at most max_score where late frost
    # hits in at least min_share of the years; the weighted frost factor alone let such valleys score 70 to 84
    cap = crop.get("late_frost_cap")
    if cap is not None and cap["key"] in layers:
        with np.errstate(invalid="ignore"):
            score = np.where(layers[cap["key"]] >= cap["min_share"], np.fmin(score, cap["max_score"]), score)
    # forest cap (owner decision 2026-11-20): dominant tree cover needs clearing first, so at most "manje pogodno";
    # only crops with forest_cap in crops.json; not in the old model (landcover_cap), which held tree cover down with its own factor
    forest = crop.get("forest_cap")
    if forest is not None and not landcover_cap:
        score = np.where(layers["class"] == forest["class"], np.fmin(score, forest["max_score"]), score)
    masked = _excluded(shares, layers.get("urban")) if landcover_cap else hard_mask(layers)
    score = np.where(masked, 0.0, score)
    if "canyon" in layers:
        score = np.where(layers["canyon"] == 1.0, np.nan, score)
    return score.astype("float32"), factors

"""Turn the raster layers into a 0..100 suitability score for one crop.

Every factor becomes a 0..1 value; the score is the weighted mean of the factors that
exist for that cell (a missing factor is dropped, not counted as zero).
"""
import numpy as np

EXCLUDE_SHARE = 0.15  # built-up + water share above this removes the cell (was 0.30; mixed town-edge cells slipped through)
# land cover factor of tree cover: forest is not farmland, but WorldCover also labels many orchards and
# hillside gardens as tree cover, so it is a heavy penalty, not zero (privremeno, čeka potvrdu agronoma)
TREE_SCORE = 0.35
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


def score_cells(layers: dict[str, np.ndarray], crop: dict, weights: dict):
    """Return (score 0..100 float32, {factor: 0..1 array}). Excluded cells score 0.

    If `layers` has a "canyon" layer (1 = canyon, 0 = open, NaN = unknown), canyon cells get NaN: no score at
    all ("nepristupačno", Vasilije's rule), so they never form zones or count as good land."""
    shares = {k: layers[k] for k in ("share_tree", "share_crop", "share_built", "share_water")}
    factors = {
        "elevation": trapezoid(layers["elevation"], crop["elevation"]["ideal"], crop["elevation"]["ok"]),
        "slope": trapezoid(layers["slope"], crop["slope"]["ideal"], crop["slope"]["ok"]),
        "landcover": landcover_score(shares, layers["class"], layers.get("urban")),
        "ndvi": np.clip((layers["ndvi"] - 0.2) / 0.4, 0.0, 1.0),
        "cold": trapezoid(layers["tmin_coldest"], crop["tmin_coldest"]["ideal"], crop["tmin_coldest"]["ok"]),
        "warmth": trapezoid(layers["tmean_growing"], crop["tmean_growing"]["ideal"], crop["tmean_growing"]["ok"]),
        "precip": trapezoid(layers["precip_annual"], crop["precip_annual"]["ideal"], crop["precip_annual"]["ok"]),
        "humidity": trapezoid(layers["rh_growing"], crop["rh_growing"]["ideal"], crop["rh_growing"]["ok"]),
    }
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
    # the most limiting of elevation, slope and land cover caps the score: a factor that is out of
    # range cannot be made up for by good values elsewhere (forest, sea-level apples, cliffs)
    limiting = np.fmin.reduce([factors[k] for k in ("elevation", "slope", "landcover", "cold", "warmth")])
    score = score * limiting
    score = np.where(_excluded(shares, layers.get("urban")), 0.0, score)
    if "canyon" in layers:
        score = np.where(layers["canyon"] == 1.0, np.nan, score)
    return score.astype("float32"), factors

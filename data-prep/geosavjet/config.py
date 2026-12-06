"""Load and validate the crop configuration.

Config v2 (plan 2026-12-06 Task B5): each crop gives "criteria", {criterion id: FAO class limits}, read by
scoring.rate: nested ranges ideal in s1 in s2 in s3 in n (each [lo, hi]), or "classes" for rock, plus a "source"
(author year, table/page) and a "mark" (O read in the original, S seen in a summary, procjena our estimate); optional
"above_m" (the criterion applies only above that elevation). The crop also names its "source_family" and carries a
"kako_znamo" text. The global weights are gone (no weighted mean in v2).
Mark rule (one rule for every crop group, B5 review 2026-12-06): a block's "mark" is the weakest mark of its three
class edges, s1 (85, S1/S2), s2 (60, S2/S3) and s3 (40, S3/N), ranked O > S > procjena; for a one-sided block only the
edges on the limiting side count. The ideal edge (100) and the outer n edge (0) do not set the mark; when one of them
is ours, the source or "note" says so. A number read in a source but placed in a class by our own reading (beyond
the class maps fixed in spec 6.3: Keserović povoljno / delimično / nepovoljno, Bienes VF to VU), or moved onto a
different metric (an event value on a mean layer, a station metric on the ERA5 layer), is procjena. A rock class map
is always procjena (the CORINE 332 = 0 / 333 = 40 ratings are the project's choice, spec 6.2). The same rule stands
in docs/research/2026-12-06-limits-{fruit,coast,vine}.md.
Winter cold is one criterion per crop: "cold" (CHELSA bio6) or "abs_min" (mean yearly minimum), never both, since both
enter the climate index and a cold site would be counted twice. "criteria.frost" needs the crop's "frost" block (it
names the frost_<crop> band); a frost block without the criterion is allowed.
Transition: a crop without "criteria" is still checked on the v1 shape below (ideal/ok ranges) until every crop
group is converted; Task B7 makes "criteria" required and removes the v1 checks.
"""
import json
import math
from pathlib import Path

from geosavjet import scoring

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "crops.json"
CLASS_RANGES = ("ideal", "s1", "s2", "s3", "n")  # inside out, each range inside the next
MARKS = {"O", "S", "procjena"}
SOURCE_FAMILIES = {"FAO-Sys", "regional", "mixed"}
MAX_SLOTS = 8  # terrain + soil criteria + one slot for the climate index (spec 6.1 rule 7)
LIMIT_KEYS = set(CLASS_RANGES) | {"source", "mark", "above_m", "note"}
ROCK_KEYS = {"classes", "source", "mark", "note"}
# v1 (until B7)
RANGE_KEYS = ("slope", "tmean_growing", "precip_annual")
# optional per crop (2026-11-18): late frost (one of the windows in FROST_KEYS; 15 March added 2026-11-19 for kajsija), safe winter chill, warmth sum, soil pH;
# elevation, humidity and cold became optional for the FAO ECOCROP crops, which give no source for them; cold is
# either the coldest-month mean minimum (tmin_coldest) or the yearly absolute minimum against a sourced hardiness
# (abs_min), never both
OPTIONAL_RANGE_KEYS = ("elevation", "tmin_coldest", "abs_min", "rh_growing",
                       "late_frost_0315", "late_frost_0401", "late_frost_0415", "chill_portions_p10", "gdd10", "ph_h2o")
FROST_KEYS = ("late_frost_0315", "late_frost_0401", "late_frost_0415")
REGIONS = {"north", "south", "all"}
SUN = {"south", "neutral"}
CELL_M2 = 20 * 20  # one 20 m x 20 m cell; a zone cannot be smaller than this
MAX_RESERVOIR_BUFFER_M = 1000  # the window margin grows with the buffer; 1 km is the canyon radius used today
RESERVOIR_KEYS = {"name", "seed_lon", "seed_lat", "buffer_m", "water_share"}
PROVISIONAL = "privremene težine, čeka potvrdu agronoma"


def _check_range(crop_id: str, name: str, spec: dict) -> None:
    ideal, ok = spec["ideal"], spec["ok"]
    if not (ok[0] <= ideal[0] <= ideal[1] <= ok[1]):
        raise ValueError(f"{crop_id}.{name}: ideal {ideal} must lie inside ok {ok}")


def _number(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _check_limit(where: str, cid: str, lim) -> None:
    """One criterion's class limits (see the module text)."""
    if not isinstance(lim, dict):
        raise ValueError(f"{where} must be an object, got {lim!r}")
    allowed = ROCK_KEYS if cid == "rock" else LIMIT_KEYS
    if set(lim) - allowed:
        raise ValueError(f"{where} has unknown keys {sorted(set(lim) - allowed)}, allowed: {sorted(allowed)}")
    for key in ("source", "mark"):
        if key not in lim:
            raise ValueError(f"{where} needs a {key}")
    if not isinstance(lim["source"], str) or not lim["source"].strip():
        raise ValueError(f"{where}.source must be a non-empty text (author year, table/page), got {lim['source']!r}")
    if lim["mark"] not in MARKS:
        raise ValueError(f"{where}.mark must be one of {sorted(MARKS)}, got {lim['mark']!r}")
    if cid == "rock":
        classes = lim.get("classes")
        if not isinstance(classes, dict) or not classes:
            raise ValueError(f"{where}.classes must be a non-empty map of CORINE class -> rating, got {classes!r}")
        for code, value in classes.items():
            if not _number(value) or not 0 <= value <= 100:
                raise ValueError(f"{where}.classes[{code!r}] must be a rating 0..100, got {value!r}")
        return
    prev = None
    for name in CLASS_RANGES:
        if name not in lim:
            raise ValueError(f"{where} needs the range {name}")
        r = lim[name]
        if not (isinstance(r, list) and len(r) == 2 and all(_number(v) for v in r) and r[0] <= r[1]):
            raise ValueError(f"{where}.{name} must be [lo, hi] with finite numbers and lo <= hi, got {r!r}")
        if prev is not None and not (r[0] <= prev[1][0] and prev[1][1] <= r[1]):
            raise ValueError(f"{where}: {prev[0]} {prev[1]} must lie inside {name} {r}")
        prev = (name, r)
    if "above_m" in lim and not _number(lim["above_m"]):
        raise ValueError(f"{where}.above_m must be a number of metres, got {lim['above_m']!r}")


def _check_criteria(crop_id: str, crop: dict) -> None:
    crit = crop["criteria"]
    if not isinstance(crit, dict) or not crit:
        raise ValueError(f"{crop_id}.criteria must be a non-empty object")
    unknown = set(crit) - set(scoring.CRITERIA)
    if unknown:
        raise ValueError(f"{crop_id}: unknown criterion ids {sorted(unknown)}, known: {list(scoring.CRITERIA)}")
    for cid, lim in crit.items():
        _check_limit(f"{crop_id}.criteria.{cid}", cid, lim)
    if "cold" in crit and "abs_min" in crit:
        raise ValueError(f"{crop_id}: give one winter-cold criterion (cold or abs_min), not both")
    if "frost" in crit and not isinstance(crop.get("frost"), dict):
        raise ValueError(f"{crop_id}: criteria.frost needs the crop's frost block (threshold and window of frost_{crop_id})")
    groups = [scoring.CRITERIA[cid][1] for cid in crit]
    slots = sum(g != "climate" for g in groups) + ("climate" in groups)
    if slots > MAX_SLOTS:
        raise ValueError(f"{crop_id}: {slots} rated slots (terrain + soil + 1 climate index), at most {MAX_SLOTS}")
    stale = set(crop) & (set(RANGE_KEYS) | set(OPTIONAL_RANGE_KEYS))
    if stale:
        raise ValueError(f"{crop_id}: v1 ranges {sorted(stale)} next to criteria; the v2 crop keeps only criteria")
    if crop.get("source_family") not in SOURCE_FAMILIES:
        raise ValueError(f"{crop_id}.source_family must be one of {sorted(SOURCE_FAMILIES)}, "
                         f"got {crop.get('source_family')!r}")
    text = crop.get("kako_znamo")
    if not isinstance(text, str) or not text.strip():
        raise ValueError(f"{crop_id}.kako_znamo must be a non-empty Bosnian text")


def _check_v1(crop_id: str, crop: dict) -> None:
    """v1 shape (ideal/ok ranges), kept for crops not yet converted; removed in Task B7."""
    for key in RANGE_KEYS:
        _check_range(crop_id, key, crop[key])
    for key in OPTIONAL_RANGE_KEYS:
        if key in crop:
            _check_range(crop_id, key, crop[key])
    if sum(k in crop for k in FROST_KEYS) > 1:
        raise ValueError(f"{crop_id}: give one late-frost window, not both")
    if "tmin_coldest" in crop and "abs_min" in crop:
        raise ValueError(f"{crop_id}: give one cold range (tmin_coldest or abs_min), not both")


def _check_canyon(canyon) -> None:
    """Thresholds of the canyon mask (see terrain_traps.py): canyon cells get no score."""
    if not isinstance(canyon, dict):
        raise ValueError("config needs a 'canyon' section (canyon detection thresholds)")
    if canyon.get("status") != PROVISIONAL:
        raise ValueError(f"canyon.status must be {PROVISIONAL!r} until an agronomist confirms the thresholds")
    for key in ("radius_m", "cold_air_depth_m"):
        if not _number(canyon.get(key)) or canyon[key] <= 0:
            raise ValueError(f"canyon.{key} must be a positive number, got {canyon.get(key)!r}")
    for key in ("sky_view_max", "cold_air_min"):
        if not _number(canyon.get(key)) or not 0 < canyon[key] < 1:
            raise ValueError(f"canyon.{key} must be a number between 0 and 1, got {canyon.get(key)!r}")
    water = canyon.get("water_share_max")
    if not _number(water) or not 0 < water <= 1:
        raise ValueError(f"canyon.water_share_max must be a number above 0 and at most 1, got {water!r}")
    area = canyon.get("min_area_m2")
    if not isinstance(area, int) or isinstance(area, bool) or area < 0:
        raise ValueError(f"canyon.min_area_m2 must be a whole number of at least 0, got {area!r}")
    _check_reservoirs(canyon.get("reservoirs"))


def _check_reservoirs(reservoirs) -> None:
    """Reservoirs whose banks are canyon (see layers.load_canyon): a list of {name, seed_lon, seed_lat,
    buffer_m, water_share}. The seed is a point on the water (the dam); the water body is the connected
    cells with a water share above water_share that contain it."""
    if not isinstance(reservoirs, list):
        raise ValueError(f"canyon.reservoirs must be a list (may be empty), got {reservoirs!r}")
    names = set()
    for i, r in enumerate(reservoirs):
        where = f"canyon.reservoirs[{i}]"
        if not isinstance(r, dict):
            raise ValueError(f"{where} must be an object, got {r!r}")
        if set(r) - RESERVOIR_KEYS:
            raise ValueError(f"{where} has unknown keys {sorted(set(r) - RESERVOIR_KEYS)}, allowed: {sorted(RESERVOIR_KEYS)}")
        if not isinstance(r.get("name"), str) or not r["name"].strip():
            raise ValueError(f"{where}.name must be a non-empty text, got {r.get('name')!r}")
        if r["name"].strip().casefold() in names:
            raise ValueError(f"{where}.name {r['name']!r} is used twice")
        names.add(r["name"].strip().casefold())
        for key, limit in (("seed_lon", 180), ("seed_lat", 90)):
            if not _number(r.get(key)) or not -limit <= r[key] <= limit:
                raise ValueError(f"{where}.{key} must be a number between -{limit} and {limit}, got {r.get(key)!r}")
        if not _number(r.get("buffer_m")) or not 0 < r["buffer_m"] <= MAX_RESERVOIR_BUFFER_M:
            raise ValueError(f"{where}.buffer_m must be a number of metres above 0 and at most "
                             f"{MAX_RESERVOIR_BUFFER_M}, got {r.get('buffer_m')!r}")
        if not _number(r.get("water_share")) or not 0 < r["water_share"] < 1:
            raise ValueError(f"{where}.water_share must be a number above 0 and below 1, got {r.get('water_share')!r}")


def load_config(path: Path | None = None) -> dict:
    cfg = json.loads((path or CONFIG_PATH).read_text(encoding="utf-8"))
    if "weights" in cfg:
        raise ValueError("top-level 'weights' are gone in config v2 (no weighted mean); give per-crop criteria")
    min_zone = cfg.get("min_zone_m2")
    if not isinstance(min_zone, int) or isinstance(min_zone, bool) or min_zone < CELL_M2:
        raise ValueError(f"min_zone_m2 must be a whole number of at least {CELL_M2} (one cell), got {min_zone!r}")
    _check_canyon(cfg.get("canyon"))
    for crop_id, crop in cfg["crops"].items():
        if crop["region"] not in REGIONS or crop["sun"] not in SUN:
            raise ValueError(f"{crop_id}: bad region or sun value")
        if "criteria" in crop:
            _check_criteria(crop_id, crop)
        else:
            _check_v1(crop_id, crop)
        if crop.get("status", "aktivno") not in ("aktivno", "uskoro"):
            raise ValueError(f"{crop_id}: status must be 'aktivno' or 'uskoro'")
        forest = crop.get("forest_cap")
        if forest is not None and not 0 <= forest.get("max_score", -1) < 100:
            raise ValueError(f"{crop_id}: forest_cap needs 0 <= max_score < 100")
    return cfg


def visible_crops(cfg: dict) -> list[str]:
    """Crops that are built and shown; "status": "uskoro" keeps a profile in the config without data on the site."""
    return [k for k, v in cfg["crops"].items() if v.get("status") != "uskoro"]

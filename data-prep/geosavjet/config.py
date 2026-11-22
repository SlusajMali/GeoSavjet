"""Load and validate the crop configuration (weights and ranges)."""
import json
import math
from pathlib import Path

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "crops.json"
# land cover, elevation, slope, cold and warmth also cap the score (see scoring.py)
WEIGHT_KEYS = {"elevation", "slope", "aspect", "ndvi", "precip", "humidity", "frost", "chill", "gdd", "soil"}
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
    weights = cfg["weights"]
    if set(weights) != WEIGHT_KEYS:
        raise ValueError(f"weights must be exactly {sorted(WEIGHT_KEYS)}, got {sorted(weights)}")
    if abs(sum(weights.values()) - 1.0) > 1e-9:
        raise ValueError(f"weights must sum to 1, got {sum(weights.values())}")
    min_zone = cfg.get("min_zone_m2")
    if not isinstance(min_zone, int) or isinstance(min_zone, bool) or min_zone < CELL_M2:
        raise ValueError(f"min_zone_m2 must be a whole number of at least {CELL_M2} (one cell), got {min_zone!r}")
    _check_canyon(cfg.get("canyon"))
    for crop_id, crop in cfg["crops"].items():
        if crop["region"] not in REGIONS or crop["sun"] not in SUN:
            raise ValueError(f"{crop_id}: bad region or sun value")
        for key in RANGE_KEYS:
            _check_range(crop_id, key, crop[key])
        for key in OPTIONAL_RANGE_KEYS:
            if key in crop:
                _check_range(crop_id, key, crop[key])
        if sum(k in crop for k in FROST_KEYS) > 1:
            raise ValueError(f"{crop_id}: give one late-frost window, not both")
        if "tmin_coldest" in crop and "abs_min" in crop:
            raise ValueError(f"{crop_id}: give one cold range (tmin_coldest or abs_min), not both")
        if crop.get("status", "aktivno") not in ("aktivno", "uskoro"):
            raise ValueError(f"{crop_id}: status must be 'aktivno' or 'uskoro'")
        cap = crop.get("late_frost_cap")
        if cap is not None and (cap.get("key") not in FROST_KEYS
                                or not 0 < cap.get("min_share", -1) <= 1 or not 0 <= cap.get("max_score", -1) < 100):
            raise ValueError(f"{crop_id}: late_frost_cap needs key late_frost_0315/0401/0415, 0 < min_share <= 1, "
                             "0 <= max_score < 100")
        if cap is not None and cap["key"] not in crop:
            raise ValueError(f"{crop_id}: late_frost_cap key {cap['key']} must be the crop's own late-frost window")
        forest = crop.get("forest_cap")
        if forest is not None and not 0 <= forest.get("max_score", -1) < 100:
            raise ValueError(f"{crop_id}: forest_cap needs 0 <= max_score < 100")
    return cfg


def visible_crops(cfg: dict) -> list[str]:
    """Crops that are built and shown; "status": "uskoro" keeps a profile in the config without data on the site."""
    return [k for k, v in cfg["crops"].items() if v.get("status") != "uskoro"]

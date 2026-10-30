"""Load and validate the crop configuration (weights and ranges)."""
import json
from pathlib import Path

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "crops.json"
# land cover, elevation, slope, cold and warmth also cap the score (see scoring.py)
WEIGHT_KEYS = {"elevation", "slope", "aspect", "ndvi", "precip", "humidity"}
RANGE_KEYS = ("elevation", "slope", "tmin_coldest", "tmean_growing", "precip_annual", "rh_growing")
REGIONS = {"north", "south", "all"}
SUN = {"south", "neutral"}
CELL_M2 = 20 * 20  # one 20 m x 20 m cell; a zone cannot be smaller than this
PROVISIONAL = "privremene težine, čeka potvrdu agronoma"


def _check_range(crop_id: str, name: str, spec: dict) -> None:
    ideal, ok = spec["ideal"], spec["ok"]
    if not (ok[0] <= ideal[0] <= ideal[1] <= ok[1]):
        raise ValueError(f"{crop_id}.{name}: ideal {ideal} must lie inside ok {ok}")


def _number(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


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
    return cfg

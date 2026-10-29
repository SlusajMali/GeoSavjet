"""Load and validate the crop configuration (weights and ranges)."""
import json
from pathlib import Path

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "crops.json"
# land cover, elevation, slope, cold and warmth also cap the score (see scoring.py)
WEIGHT_KEYS = {"elevation", "slope", "aspect", "ndvi", "precip", "humidity"}
RANGE_KEYS = ("elevation", "slope", "tmin_coldest", "tmean_growing", "precip_annual", "rh_growing")
REGIONS = {"north", "south", "all"}
SUN = {"south", "neutral"}


def _check_range(crop_id: str, name: str, spec: dict) -> None:
    ideal, ok = spec["ideal"], spec["ok"]
    if not (ok[0] <= ideal[0] <= ideal[1] <= ok[1]):
        raise ValueError(f"{crop_id}.{name}: ideal {ideal} must lie inside ok {ok}")


def load_config(path: Path | None = None) -> dict:
    cfg = json.loads((path or CONFIG_PATH).read_text(encoding="utf-8"))
    weights = cfg["weights"]
    if set(weights) != WEIGHT_KEYS:
        raise ValueError(f"weights must be exactly {sorted(WEIGHT_KEYS)}, got {sorted(weights)}")
    if abs(sum(weights.values()) - 1.0) > 1e-9:
        raise ValueError(f"weights must sum to 1, got {sum(weights.values())}")
    for crop_id, crop in cfg["crops"].items():
        if crop["region"] not in REGIONS or crop["sun"] not in SUN:
            raise ValueError(f"{crop_id}: bad region or sun value")
        for key in RANGE_KEYS:
            _check_range(crop_id, key, crop[key])
    return cfg

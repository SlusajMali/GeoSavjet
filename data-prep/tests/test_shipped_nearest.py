import json
import re
from pathlib import Path

from geosavjet.config import load_config

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "web" / "public" / "data" / "suitability"


def _has_headline_zone(crop, slug, min_m2):
    d = json.loads((DATA / crop / f"{slug}.json").read_text(encoding="utf-8"))
    return any(z["area_m2"] >= min_m2 for z in d["zones"])


def test_nearest_with_zones_points_to_municipalities_with_a_headline_zone():
    cfg = load_config()
    min_m2 = cfg["headline_min_zone_m2"]
    checked = 0
    for crop in cfg["crops"]:
        for path in (DATA / crop).glob("*.json"):
            near = json.loads(path.read_text(encoding="utf-8"))["nearest_with_zones"]
            if near is not None:
                checked += 1
                assert _has_headline_zone(crop, near, min_m2), (crop, path.stem, near)
    assert checked > 0


def test_headline_threshold_matches_browser_constant():
    src = (ROOT / "web" / "src" / "ui" / "result.ts").read_text(encoding="utf-8")
    m = re.search(r"MIN_HEADLINE_ZONE_M2\s*=\s*([\d_]+)", src)
    assert int(m.group(1).replace("_", "")) == load_config()["headline_min_zone_m2"]

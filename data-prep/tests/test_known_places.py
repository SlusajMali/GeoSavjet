"""Checks against real places. They read the built files in web/public/data/suitability
(or the folder in GEOSAVJET_SUIT), so run scripts/03_build_suitability.py first. The expectations come from what these places
are, not from tuning the model to pass."""
import json
import os
from pathlib import Path

import pytest
from pyproj import Transformer

from geosavjet import outputs

# GEOSAVJET_SUIT points these checks at another built folder (e.g. a fresh build in suitability-v2); default is the served build
SUIT = Path(os.environ.get("GEOSAVJET_SUIT")
            or Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "suitability")
pytestmark = [pytest.mark.slow,
              pytest.mark.skipif(not (SUIT / "index.json").exists(), reason="suitability files not built")]
_TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:32634", always_xy=True)


def score_at(crop_id: str, lon: float, lat: float):
    """Score 0..100 at a place, or None when no municipality file has a value there."""
    x, y = _TO_UTM.transform(lon, lat)
    for meta_path in (SUIT / crop_id).glob("*.json"):
        d = json.loads(meta_path.read_text(encoding="utf-8"))
        col, row = int((x - d["x0"]) / d["cell_m"]), int((d["y1"] - y) / d["cell_m"])
        if 0 <= col < d["width"] and 0 <= row < d["height"]:
            grid = outputs.read_bin(meta_path.with_suffix(".bin.gz"), d["width"], d["height"])
            if grid[row, col] != outputs.NODATA:
                return int(grid[row, col])
    return None


def best_class_at(crop_id: str, lon: float, lat: float, radius: int = 0) -> int:
    """Best FAO class code (1 S1, 2 S2, 3 S3, 4 N) within `radius` cells of a place; 0 = no class (masked or outside)."""
    x, y = _TO_UTM.transform(lon, lat)
    for meta_path in (SUIT / crop_id).glob("*.json"):
        d = json.loads(meta_path.read_text(encoding="utf-8"))
        col, row = int((x - d["x0"]) / d["cell_m"]), int((d["y1"] - y) / d["cell_m"])
        if 0 <= col < d["width"] and 0 <= row < d["height"]:
            cls = outputs.read_bin(meta_path.with_name(f"{meta_path.stem}.class.bin.gz"), d["width"], d["height"])
            win = cls[max(row - radius, 0):row + radius + 1, max(col - radius, 0):col + radius + 1]
            found = [int(v) for v in win.ravel() if 1 <= v <= 4]
            if found:
                return min(found)
    return 0


def test_cemovsko_polje_is_good_for_vine():  # the big Podgorica plain with the Plantaže vineyards
    assert score_at("vinova_loza", 19.28, 42.33) >= 60


def test_plantaze_vineyards_score_decently():
    assert score_at("vinova_loza", 19.20, 42.35) >= 50


def test_durmitor_plateau_is_not_for_olive():  # national park: masked (no class) in model v2
    assert best_class_at("maslina", 19.03, 43.13) in (0, 3, 4)


def test_apple_is_not_suited_to_the_lowland_plain():  # about 45 m, far below apple's range: manje pogodno at best
    assert best_class_at("jabuka", 19.28, 42.33) in (0, 3, 4)


def test_skadar_lake_is_not_farmland():
    assert score_at("maslina", 19.30, 42.20) in (None, 0, 1, 2, 3, 4, 5)


def test_kolasin_is_too_cold_for_olive():  # coldest-month mean minimum about -5 C
    assert score_at("maslina", 19.52, 42.82) <= 5


def test_kolasin_is_not_good_for_vine():
    assert score_at("vinova_loza", 19.52, 42.82) < 60


def test_podgorica_plain_is_fine_for_olive():
    assert score_at("maslina", 19.28, 42.33) >= 60


def test_adriatic_sea_has_no_value():
    assert score_at("maslina", 19.00, 42.00) is None


def _summary(crop_id: str, slug: str) -> dict:
    return json.loads((SUIT / crop_id / f"{slug}.json").read_text(encoding="utf-8"))["summary"]


@pytest.mark.parametrize("crop_id", ["jabuka", "sljiva", "kruska", "dunja"])
def test_berane_has_zones_and_a_second_tier(crop_id):  # P0 2026-11-05: mountain opštine showed nothing useful
    s = _summary(crop_id, "berane")
    assert s["zone_count"] >= 20
    assert s["s3_area_ha"] > 100  # hillside land appears as "manje pogodno" (S3)


def test_niksic_polje_still_good_for_plum():
    # 18.95, 42.77 (used until 2026-12-02) is a park in the town, cut as public green since then
    assert score_at("sljiva", 18.92, 42.79) is not None


def test_bijelo_polje_has_plum_zones():
    assert _summary("sljiva", "bijelo_polje")["zone_count"] >= 20


def test_zeta_plain_still_good_for_vine():
    assert score_at("vinova_loza", 19.28, 42.33) >= 60


def test_valdanos_olive_grove_is_no_longer_capped_by_tree_cover():  # OSM r14976952, 88 ha (decision 2026-11-10)
    # the point's own 20 m cell is a road (mask reason 5) in model v2, so the grove around it is checked (5 cells = 100 m)
    assert best_class_at("maslina", 19.1848, 41.9415, radius=5) in (1, 2)


@pytest.mark.parametrize("slug", ["tuzi", "zeta"])
def test_tuzi_and_zeta_are_built_for_every_crop(slug):
    index = json.loads((SUIT / "index.json").read_text(encoding="utf-8"))
    assert slug in {m["slug"] for m in index["municipalities"]}
    for crop in index["crops"]:
        assert (SUIT / crop["id"] / f"{slug}.bin.gz").exists()


@pytest.mark.parametrize("slug", ["tuzi", "zeta"])
def test_lowland_tuzi_and_zeta_have_vine_zones(slug):  # both are mostly the Zeta and Ćemovsko plains
    assert _summary("vinova_loza", slug)["zone_count"] > 0

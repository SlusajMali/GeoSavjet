"""Rewrite nearest_with_zones in the shipped suitability JSON files without rebuilding rasters.
A municipality "has zones" when it has a zone of at least headline_min_zone_m2 (config/crops.json)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geosavjet import outputs  # noqa: E402
from geosavjet.config import load_config  # noqa: E402
from geosavjet.zones import nearest_municipality_with_zones  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "suitability"


def main() -> None:
    cfg = load_config()
    min_m2 = cfg["headline_min_zone_m2"]
    for crop_id in cfg["crops"]:
        counts, centroids = {}, {}
        for path in sorted((OUT / crop_id).glob("*.json")):
            d = json.loads(path.read_text(encoding="utf-8"))
            slug = d["municipality"]
            counts[slug] = sum(1 for z in d["zones"] if z["area_m2"] >= min_m2)
            centroids[slug] = (d["x0"] + d["cell_m"] * d["width"] / 2, d["y1"] - d["cell_m"] * d["height"] / 2)
        outputs.update_nearest(OUT, crop_id, nearest_municipality_with_zones(counts, centroids))
        print(crop_id, sum(1 for v in counts.values() if v == 0), "without a 1 ha zone")


if __name__ == "__main__":
    main()

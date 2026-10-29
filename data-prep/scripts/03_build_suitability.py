"""Build the suitability files for the web app: 7 crops x 23 municipalities at 20 m,
plus a 100 m country overview per crop. Default output: web/public/data/suitability-v2/.

The output folder must not exist or must be empty: a build never writes into (or over) an earlier one.
Zones smaller than min_zone_m2 (config/crops.json) are left out of the zone lists and counts.

Examples:
  03_build_suitability.py                                   everything, into web/public/data/suitability-v2
  03_build_suitability.py --out ../web/public/data/test1     everything, into another new folder
  03_build_suitability.py --crop maslina --municipality bar one pair
  03_build_suitability.py --force                           rebuild existing files
"""
import argparse
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import layers, outputs  # noqa: E402
from geosavjet.config import load_config  # noqa: E402
from geosavjet.scoring import score_cells  # noqa: E402
from geosavjet.zones import find_zones, nearest_municipality_with_zones  # noqa: E402

DEFAULT_OUT = ROOT / "web" / "public" / "data" / "suitability-v2"


def build_overview(cfg: dict, crops: list[str], force: bool, out: Path) -> None:
    """100 m score per crop, cells outside every municipality are 'no data'."""
    stack, transform = layers.load_stack(100, with_climate=True)
    masks = layers.municipality_masks(stack["elevation"].shape, transform)
    inside = np.any(list(masks.values()), axis=0)
    for crop_id in crops:
        path = out / "overview" / f"{crop_id}.bin.gz"
        if path.exists() and not force:
            continue
        score, _ = score_cells(stack, cfg["crops"][crop_id], cfg["weights"])
        score[~inside] = np.nan
        outputs.write_bin(path, score)
        print(f"overview {crop_id}")
    outputs._dump(out / "overview" / "meta.json", {
        "crs": layers.CRS, "x0": transform.c, "y1": transform.f, "cell_m": 100,
        "width": stack["elevation"].shape[1], "height": stack["elevation"].shape[0],
    })


def build_municipalities(cfg: dict, crops: list[str], slugs: list[str], force: bool, out: Path) -> None:
    centroids = {}
    for crop_id in crops:
        counts = {}
        for slug in slugs:
            done = (out / crop_id / f"{slug}.json").exists()
            window, transform, mask = layers.municipality_window(slug, 20)
            centroids[slug] = (transform.c + transform.a * window.width / 2,
                               transform.f + transform.e * window.height / 2)
            if done and not force:
                counts[slug] = None
                continue
            stack, _ = layers.load_stack(20, window=window, with_climate=True)
            score, factors = score_cells(stack, cfg["crops"][crop_id], cfg["weights"])
            score[~mask] = np.nan
            zones = find_zones(score, factors, stack["n_clear"], stack["last_day"], mask, transform,
                               min_area_m2=cfg["min_zone_m2"])
            outputs.write_municipality(crop_id, slug, score, zones, transform, out)
            counts[slug] = len(zones)
            print(f"{crop_id:12s} {slug:14s} zones={len(zones):5d}"
                  + (f" best={zones[0]['mean_score']} {zones[0]['area_m2'] / 10000:.1f} ha" if zones else ""))
        known = {k: v for k, v in counts.items() if v is not None}
        if len(known) == len(slugs):
            outputs.update_nearest(out, crop_id, nearest_municipality_with_zones(known, centroids))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--crop")
    ap.add_argument("--municipality")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--no-overview", action="store_true")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT,
                    help="new or empty folder to write into (default: web/public/data/suitability-v2)")
    args = ap.parse_args()

    try:
        outputs.check_output_folder(args.out)
    except FileExistsError as err:
        sys.exit(f"error: {err}")  # message to stderr, exit code 1

    cfg = load_config()
    crops = [args.crop] if args.crop else list(cfg["crops"])
    slugs = [args.municipality] if args.municipality else sorted(layers.municipality_slugs())
    outputs.write_index(args.out, cfg)
    if not args.no_overview and not args.municipality:
        build_overview(cfg, crops, args.force, args.out)
    build_municipalities(cfg, crops, slugs, args.force, args.out)


if __name__ == "__main__":
    main()

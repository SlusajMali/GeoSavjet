"""Build the suitability files for the web app: 14 crops x 25 municipalities (OSM, since 2026-11-10) at 20 m,
plus a 100 m country overview per crop. Default output: web/public/data/suitability/.

The output folder must not exist or must be empty: a build never writes into (or over) an earlier one, unless
--overwrite is given (files are replaced in place, nothing is deleted).
Model (owner decision 2026-11-10): land cover does not cap the score; only hard-masked cells (scoring.hard_mask)
score 0. Each zone carries tree_share and osm_plantation_share for the labels in the result popup.
Zones smaller than min_zone_m2 (config/crops.json) are left out of the zone lists and counts.
Canyon cells (config "canyon", geosavjet/terrain_traps.py) get no score ("nepristupačno"); each
municipality also gets <slug>/canyon.bin.gz (0 open, 1 canyon, 255 no data) and summary.canyon_area_ha.
Each municipality also gets <slug>/all.bin.gz (uint8, height x width x crops, 255 = no data; canyon cells
are 255 in every layer) and <slug>/all.json {crops, width, height}. With --crop it holds only that crop.
The 100 m overview gets no score in a 100 m cell when at least 13 of its 25 cells of 20 m are canyon
(layers.overview_canyon; this makes the overview step compute the 20 m canyon layer of the whole country).
The Piva reservoir banks (config canyon.reservoirs) are canyon at 20 m, so they follow into all of this.

Examples:
  03_build_suitability.py                                   everything, into web/public/data/suitability
  03_build_suitability.py --out ../web/public/data/test1     everything, into another new folder
  03_build_suitability.py --crop maslina --municipality bar one pair
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import allcrops, layers, outputs  # noqa: E402
from geosavjet.config import load_config, visible_crops  # noqa: E402
from geosavjet.scoring import score_cells  # noqa: E402
from geosavjet.zones import TO_UTM, find_zones, nearest_zone_from_border  # noqa: E402

DEFAULT_OUT = ROOT / "web" / "public" / "data" / "suitability"


def build_overview(cfg: dict, crops: list[str], out: Path) -> None:
    """100 m score per crop; cells outside every municipality and canyon cells (13 of 25 cells of 20 m) are 'no data'."""
    stack, transform = layers.load_stack(100, with_climate=True, era5=True)
    masks = layers.municipality_masks(stack["elevation"].shape, transform)
    inside = np.any(list(masks.values()), axis=0)
    canyon = layers.overview_canyon(cfg["canyon"])
    print(f"overview canyon cells: {int(canyon.sum())}")
    for crop_id in crops:
        score, _ = score_cells(stack, cfg["crops"][crop_id], cfg["weights"])
        score[~inside | canyon] = np.nan
        for slug in cfg["crops"][crop_id].get("exclude_municipalities", []):
            score[masks[slug] & ~canyon] = 0.0  # same rule as the 20 m build
        outputs.write_bin(out / "overview" / f"{crop_id}.bin.gz", score)
        print(f"overview {crop_id}")
    outputs._dump(out / "overview" / "meta.json", {
        "crs": layers.CRS, "x0": transform.c, "y1": transform.f, "cell_m": 100,
        "width": stack["elevation"].shape[1], "height": stack["elevation"].shape[0],
    })


def build_municipalities(cfg: dict, crops: list[str], slugs: list[str], out: Path) -> None:
    """One municipality at a time: load its rasters and canyon mask once, score every crop, then write the
    per-crop files and <slug>/all.bin.gz (all crops of the municipality, built from the grids just scored)."""
    block_cells = int(cfg.get("zone_block_m", 0)) // 20  # 20 m cells
    for slug in slugs:
        window, transform, mask = layers.municipality_window(slug, 20)
        stack, _ = layers.load_stack(20, window=window, with_climate=True, era5=True)
        canyon, _ = layers.load_canyon(20, window, cfg["canyon"])
        canyon_ha = outputs.write_canyon(slug, canyon, mask, out)
        stack["canyon"] = canyon.astype("float16").astype("float32")
        # labels only, never a score change (owner decision 2026-11-10): WorldCover tree cover (class 10) and
        # OSM orchards / vineyards; each zone gets the share of its cells with the flag
        flags = {"tree_share": stack["class"] == 10}
        plantations = layers.load_plantations(transform, mask.shape)
        if plantations is not None:
            flags["osm_plantation_share"] = plantations
        scores = []
        for crop_id in crops:
            score, factors = score_cells(stack, cfg["crops"][crop_id], cfg["weights"])
            score[~mask] = np.nan
            if slug in cfg["crops"][crop_id].get("exclude_municipalities", []):
                score[mask] = 0.0  # research 2026-11-19: not growable here
            cap = cfg["crops"][crop_id].get("late_frost_cap")
            if cap:  # where the cap lowered the score, for the reason in the point card
                plain = {k: v for k, v in cfg["crops"][crop_id].items() if k != "late_frost_cap"}
                uncapped, _ = score_cells(stack, plain, cfg["weights"])
                with np.errstate(invalid="ignore"):
                    lowered = mask & (uncapped > score + 0.5)
                outputs.write_frost_cap(crop_id, slug, stack[cap["key"]], lowered, out)
            zones = find_zones(score, factors, stack["n_clear"], stack["last_day"], mask, transform,
                               min_area_m2=cfg["min_zone_m2"], flags=flags, block_cells=block_cells,
                               values={"chill_cp_p10": stack["chill_portions_p10"],  # variety check in the popup
                                       "late_frost_0315_pct": stack["late_frost_0315"] * 100,
                                       "late_frost_0401_pct": stack["late_frost_0401"] * 100,  # frost line in the popup
                                       "late_frost_0415_pct": stack["late_frost_0415"] * 100})
            outputs.write_municipality(crop_id, slug, score, zones, transform, out, canyon_area_ha=canyon_ha,
                                       zone_block_cells=block_cells)
            scores.append(score)
            print(f"{crop_id:12s} {slug:14s} zones={len(zones):5d}"
                  + (f" best={zones[0]['mean_score']} {zones[0]['area_m2'] / 10000:.1f} ha" if zones else ""))
        allcrops.write_all(slug, crops, scores, out)  # canyon cells are NaN for every crop, so 255 in every layer
        del scores
    write_nearest(cfg, crops, out)


def write_nearest(cfg: dict, crops: list[str], out: Path) -> None:
    """For each municipality without zones of a crop: the closest zone of at least headline_min_zone_m2 (the 1 ha
    rule of the browser) in any other municipality, measured from this municipality's border to the zone centre.
    Reads the written <crop>/<slug>.json files, so it also runs alone (--nearest-only) after a build."""
    borders = layers.municipality_geometries()
    for crop_id in crops:
        points = {}
        for slug in borders:
            path = out / crop_id / f"{slug}.json"
            if not path.exists():
                continue
            zones = json.loads(path.read_text(encoding="utf-8"))["zones"]
            points[slug] = [TO_UTM.transform(*z["centroid_lonlat"]) for z in zones
                            if z["area_m2"] >= cfg["headline_min_zone_m2"]]
        outputs.update_nearest(out, crop_id, nearest_zone_from_border(points, borders))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--crop")
    ap.add_argument("--municipality")
    ap.add_argument("--no-overview", action="store_true")
    ap.add_argument("--nearest-only", action="store_true",
                    help="only rewrite nearest_with_zones / nearest_zone_km in the existing files of --out")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT,
                    help="new or empty folder to write into; a relative path is resolved against the current "
                         "working directory (default: web/public/data/suitability in the repo)")
    ap.add_argument("--overwrite", action="store_true",
                    help="write into a non-empty folder, replacing files of the same name in place (nothing is "
                         "deleted; files of municipalities or crops no longer built stay as they are)")
    args = ap.parse_args()

    if not args.overwrite and not args.nearest_only:
        try:
            outputs.check_output_folder(args.out)
        except FileExistsError as err:
            sys.exit(f"error: {err}")  # message to stderr, exit code 1

    cfg = load_config()
    crops = [args.crop] if args.crop else visible_crops(cfg)  # "status": "uskoro" crops are not built
    if args.nearest_only:
        write_nearest(cfg, crops, args.out)
        return
    slugs = [args.municipality] if args.municipality else sorted(layers.municipality_slugs())
    outputs.write_index(args.out, cfg)
    if not args.no_overview and not args.municipality:
        build_overview(cfg, crops, args.out)
    build_municipalities(cfg, crops, slugs, args.out)


if __name__ == "__main__":
    main()

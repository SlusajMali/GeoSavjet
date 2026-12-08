"""Build the suitability files for the web app, model v2 (plan 2026-12-06 Task B7): 14 crops x 25 municipalities
(OSM, since 2026-11-10) at 20 m, plus a 100 m country overview per crop. Default output: web/public/data/suitability-v2/
(a new folder; the shipped web/public/data/suitability is never written, the orchestrator swaps the folders after the
owner's preview).

The output folder must not exist or must be empty: a build never writes into (or over) an earlier one, unless
--overwrite is given (files are replaced in place, nothing is deleted).
Model v2 (scoring.score_cells_v2): FAO rating per criterion and the square-root index; the FAO class of each cell
(scoring.fao_class, worst factor) is computed once and used both for the zones and for <crop>/<slug>.class.bin.gz.
No index (255) where mask v2 (layers.load_mask_v2, scripts/35_build_mask_v2.py), the WorldCover hard mask or a canyon
removes the cell. Each municipality gets <slug>/mask_reason.bin.gz and <slug>/mask_label.bin.gz (outputs.write_reasons):
a cell the hard mask removes without a mask v2 reason gets reason 8 ("satelit_voda_izgradjeno").
Each crop and municipality gets <crop>/<slug>.bin.gz (index), .limiting.bin.gz (criterion code of the lowest rating),
.class.bin.gz and .json (zones of class S1/S2, S1 first, with limiting factor, confidence and rating means; the zone
"values" hold chill_cp_p10 and, for crops with a frost block, late_frost_pct from the crop's own frost_<crop> band;
chill_hours_p10 and summer_c for crops rated on chill_hours or summer).
The build stops (exit code 1, nothing written for that municipality) when a layer a crop needs is not in the stack, e.g.
frost_<crop> missing from the ERA5 file because scripts/23_export_era5_land.py was not re-run.
Zones smaller than min_zone_m2 (config/crops.json) are left out of the zone lists and counts.
Canyon cells (config "canyon", geosavjet/terrain_traps.py) get no score ("nepristupačno"); each
municipality also gets <slug>/canyon.bin.gz (0 open, 1 canyon, 255 no data) and summary.canyon_area_ha.
Each municipality also gets <slug>/all.bin.gz (uint8, height x width x crops, 255 = no data; canyon cells
are 255 in every layer) and <slug>/all.json {crops, width, height}. With --crop it holds only that crop.
The 100 m overview gets no score in a 100 m cell when at least 13 of its 25 cells of 20 m are canyon
(layers.overview_canyon) or carry a mask v2 reason (layers.overview_mask).
The Piva reservoir banks (config canyon.reservoirs) are canyon at 20 m, so they follow into all of this.

Examples:
  03_build_suitability.py                                   everything, into web/public/data/suitability-v2
  03_build_suitability.py --out ../web/public/data/test1     everything, into another new folder
  03_build_suitability.py --crop maslina --municipality bar one pair
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import allcrops, layers, outputs, scoring  # noqa: E402
from geosavjet.config import load_config, visible_crops  # noqa: E402
from geosavjet.zones import find_zones, nearest_zone_from_border, target_mask  # noqa: E402

SHIPPED = ROOT / "web" / "public" / "data" / "suitability"  # the live v1 grids: never written by this build
DEFAULT_OUT = ROOT / "web" / "public" / "data" / "suitability-v2"
HARD_MASK_REASON = 8  # mask_v2.REASONS[8] "satelit_voda_izgradjeno": hard_mask without a mask v2 reason


def needed_layers(crop_id: str, crop: dict) -> set[str]:
    """Stack keys the build reads for one crop: its criteria, plus the frost band of a crop with a frost block (popup
    value), chill (popup value) and the HWSD Leptosol share (zone confidence)."""
    keys = set(scoring.criterion_layers(crop, crop_id).values()) | {"chill_portions_p10", "hwsd_leptosol"}
    if crop.get("frost"):
        keys.add(f"frost_{crop_id}")
    return keys


def check_layers(stack: dict, cfg: dict, crops: list[str], where: str, inside: np.ndarray | None = None) -> None:
    """Stop the build (exit code 1) when a crop needs a layer the stack does not have, or has only as NaN everywhere
    inside `inside` (the municipality mask; a band a failed export left empty). score_cells_v2 would treat it as
    missing data and score without it, which must never happen silently for a whole layer."""
    for crop_id in crops:
        needed = needed_layers(crop_id, cfg["crops"][crop_id])
        absent = sorted(needed - set(stack))
        if absent:
            sys.exit(f"error: {where}: crop {crop_id} needs layer(s) {absent} that the stack does not have; nothing "
                     "more was written. A frost_<crop> band comes from data-prep/scripts/23_export_era5_land.py: "
                     "re-run it after a crop's frost block changes.")
        if inside is not None and inside.any():
            empty = sorted(k for k in needed
                           if np.issubdtype(np.asarray(stack[k]).dtype, np.floating)
                           and np.isnan(np.asarray(stack[k])[inside]).all())
            if empty:
                sys.exit(f"error: {where}: crop {crop_id}: layer(s) {empty} have no data (all NaN) inside the "
                         "municipality; nothing more was written. Re-run the export that makes them "
                         "(e.g. data-prep/scripts/23_export_era5_land.py).")


def build_overview(cfg: dict, crops: list[str], out: Path) -> None:
    """100 m score per crop; cells outside every municipality, canyon cells and mask v2 cells (13 of 25 cells of
    20 m each) are 'no data'."""
    stack, transform = layers.load_stack(100, with_ndvi=False, with_climate=True, era5=True)
    masks = layers.municipality_masks(stack["elevation"].shape, transform)
    inside = np.any(list(masks.values()), axis=0)
    check_layers(stack, cfg, crops, "overview", inside)
    canyon = layers.overview_canyon(cfg["canyon"])
    masked = layers.overview_mask()
    print(f"overview canyon cells: {int(canyon.sum())}, mask v2 cells: {int(masked.sum())}")
    for crop_id in crops:
        score, _, _ = scoring.score_cells_v2(stack, cfg["crops"][crop_id], crop_id=crop_id)
        score[~inside | canyon | masked] = np.nan
        for slug in cfg["crops"][crop_id].get("exclude_municipalities", []):
            score[masks[slug] & ~np.isnan(score)] = 0.0  # same rule as the 20 m build
        outputs.write_bin(out / "overview" / f"{crop_id}.bin.gz", score)
        print(f"overview {crop_id}")
    outputs._dump(out / "overview" / "meta.json", {
        "crs": layers.CRS, "x0": transform.c, "y1": transform.f, "cell_m": 100,
        "width": stack["elevation"].shape[1], "height": stack["elevation"].shape[0],
    })


def mask_reasons(stack: dict, inside: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(reason, label) for <slug>/mask_reason.bin.gz and mask_label.bin.gz: the mask v2 codes, reason 8 where the
    hard mask removes a cell that has no mask v2 reason, both 0 outside the municipality."""
    reason = np.asarray(stack["mask_reason"], dtype="uint8").copy()
    reason[(reason == 0) & scoring.hard_mask(stack)] = HARD_MASK_REASON
    label = np.asarray(stack["mask_label"], dtype="uint8").copy()
    reason[~inside] = 0
    label[~inside] = 0
    return reason, label


def score_crop(stack: dict, cfg: dict, crop_id: str, slug: str, mask: np.ndarray, transform, flags: dict,
               block_cells: int):
    """Index, limiting code, FAO classes and zones of one crop in one municipality."""
    crop = cfg["crops"][crop_id]
    score, ratings, limiting = scoring.score_cells_v2(stack, crop, crop_id=crop_id)
    score[~mask] = np.nan
    if slug in crop.get("exclude_municipalities", []):
        excluded = mask & ~np.isnan(score)
        score[excluded] = 0.0  # research 2026-11-19: not growable here (class N, no zones)
        limiting[excluded] = 0  # the exclusion is the reason, not a soil or terrain factor ("isključeno za ovu kulturu")
    classes = scoring.fao_class(score, ratings)  # once: the zones and the class file use the same grid
    values = {"chill_cp_p10": stack["chill_portions_p10"]}  # variety check in the popup
    if crop.get("frost"):
        values["late_frost_pct"] = stack[f"frost_{crop_id}"] * 100  # the crop's own frost window, popup line
    criteria = crop.get("criteria", {})
    if "chill_hours" in criteria:
        values["chill_hours_p10"] = stack["chill_hours_p10"]  # winter chill hours, 9 winters in 10 (popup)
    if "summer" in criteria:
        values["summer_c"] = stack["tmean_summer"]  # June-August mean, C (popup)
    zones = find_zones(score, ratings, limiting, mask, transform, min_area_m2=cfg["min_zone_m2"],
                       block_cells=block_cells, flags=flags, values=values,
                       missing=scoring.missing_count(stack, crop, crop_id), leptosol=stack["hwsd_leptosol"],
                       classes=classes)
    return score, limiting, classes, zones


def build_municipalities(cfg: dict, crops: list[str], slugs: list[str], out: Path) -> None:
    """One municipality at a time: load its rasters (with mask v2) and canyon mask once, score every crop, then write
    the per-crop files, the mask reasons and <slug>/all.bin.gz (all crops of the municipality)."""
    block_cells = int(cfg.get("zone_block_m", 0)) // 20  # 20 m cells
    for slug in slugs:
        window, transform, mask = layers.municipality_window(slug, 20)
        stack, _ = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
        if "plantation" not in stack:  # without it the forest cap would quietly cap every OSM orchard and vineyard
            sys.exit(f"error: {slug}: {layers.PLANTATIONS} is missing (run 20_validate_crops.py); nothing more was written.")
        check_layers(stack, cfg, crops, slug, mask)
        canyon, _ = layers.load_canyon(20, window, cfg["canyon"])
        canyon_ha = outputs.write_canyon(slug, canyon, mask, out)
        stack["canyon"] = canyon.astype("float16").astype("float32")
        outputs.write_reasons(slug, *mask_reasons(stack, mask), out)
        # zone labels: WorldCover tree cover (class 10) and OSM orchards / vineyards; each zone gets the share of
        # its cells with the flag
        flags = {"tree_share": stack["class"] == 10}
        flags["osm_plantation_share"] = stack["plantation"]  # load_stack read it for the forest cap
        scores = []
        for crop_id in crops:
            score, limiting, classes, zones = score_crop(stack, cfg, crop_id, slug, mask, transform, flags, block_cells)
            outputs.write_municipality(crop_id, slug, score, zones, transform, out, canyon_area_ha=canyon_ha,
                                       zone_block_cells=block_cells, limiting=limiting, classes=classes)
            scores.append(score)
            print(f"{crop_id:12s} {slug:14s} zones={len(zones):5d}"
                  + (f" best={zones[0]['class']} {zones[0]['mean_score']} {zones[0]['area_m2'] / 10000:.1f} ha"
                     if zones else ""))
        allcrops.write_all(slug, crops, scores, out)  # masked and canyon cells are NaN for every crop: 255
        del scores
    write_nearest(cfg, crops, out)


def write_nearest(cfg: dict, crops: list[str], out: Path) -> None:
    """For each municipality without any S1 or S2 headline zone of a crop (zone of at least headline_min_zone_m2, the
    1 ha rule of the browser): the closest target zone in any other municipality, measured from this municipality's
    border to the zone's nearest cell. Targets are S1 zones; S2 zones only when no municipality has an S1 zone
    (spec 10.3). A municipality with only S2 zones lists them and gets no nearest. Zones come from the written
    .class.bin.gz / .bin.gz grids (zones.target_mask), not the JSON zone list, which stops at MAX_ZONES_IN_JSON;
    so it also runs alone (--nearest-only) after a build."""
    borders = layers.municipality_geometries()
    for crop_id in crops:
        s1, anyzone = {}, {}
        for slug in borders:
            path = out / crop_id / f"{slug}.json"
            if not path.exists():
                continue
            meta = json.loads(path.read_text(encoding="utf-8"))
            w, h, cell = meta["width"], meta["height"], meta["cell_m"]
            classes = outputs.read_bin(out / crop_id / f"{slug}.class.bin.gz", w, h)
            score = outputs.read_bin(out / crop_id / f"{slug}.bin.gz", w, h)
            kw = {"block_cells": meta["zone_block_cells"],
                  "min_cells": math.ceil(cfg["headline_min_zone_m2"] / cell**2)}
            for targets, s1_only in ((s1, True), (anyzone, False)):
                zone = target_mask(classes, score, s1_only=s1_only, **kw)
                rows, cols = np.nonzero(zone & ~ndimage.binary_erosion(zone))  # the edge cells hold the nearest point
                targets[slug] = np.column_stack([meta["x0"] + (cols + 0.5) * cell, meta["y1"] - (rows + 0.5) * cell])
        has_zones = {k for k, v in anyzone.items() if len(v)}
        any_s1 = any(len(v) for v in s1.values())
        outputs.update_nearest(out, crop_id, nearest_zone_from_border(s1 if any_s1 else anyzone, borders, has_zones),
                               kind="S1" if any_s1 else "S2")


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--crop")
    ap.add_argument("--municipality")
    ap.add_argument("--no-overview", action="store_true")
    ap.add_argument("--nearest-only", action="store_true",
                    help="only rewrite nearest_with_zones / nearest_zone_km in the existing files of --out")
    ap.add_argument("--index-only", action="store_true",
                    help="only rewrite the criteria list in the existing index.json of --out (no grids are built)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT,
                    help="new or empty folder to write into; a relative path is resolved against the current "
                         "working directory (default: web/public/data/suitability-v2 in the repo; the shipped "
                         "web/public/data/suitability is refused)")
    ap.add_argument("--overwrite", action="store_true",
                    help="write into a non-empty folder, replacing files of the same name in place (nothing is "
                         "deleted; files of municipalities or crops no longer built stay as they are)")
    args = ap.parse_args(argv)

    out = args.out.resolve()
    if out == SHIPPED.resolve() or out.is_relative_to(SHIPPED.resolve()):
        sys.exit(f"error: {args.out} holds the shipped grids; the v2 build writes into a new folder such as "
                 f"{DEFAULT_OUT} (the orchestrator swaps the folders after the owner's preview)")

    if args.index_only:
        if not (args.out / "index.json").exists():
            sys.exit(f"error: {args.out / 'index.json'} does not exist; --index-only updates a built folder")
        outputs.update_index_criteria(args.out)
        return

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
    if not args.no_overview and not args.municipality:
        build_overview(cfg, crops, args.out)
    build_municipalities(cfg, crops, slugs, args.out)
    outputs.write_index(args.out, cfg)  # last: a run that stops on a missing layer leaves no index.json behind


if __name__ == "__main__":
    main()

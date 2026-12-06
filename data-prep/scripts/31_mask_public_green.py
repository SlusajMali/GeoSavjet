"""RETIRED for v2 (2026-12-06): do not run. public_green.recut_zones and move_centres now use the v2 classes (zones from 50,
S1 before S2), so this v1 cut of the shipped 60/40 grids no longer matches their zone JSONs; in v2 public green is part of
the mask built by 35_build_mask_v2.py. Kept until the swap (task B10).

Cut the finished suitability results with the public green mask (geosavjet/public_green.py). Nothing is scored again.

Reads the copy made before the first cut (BACKUP, made here when it does not exist, never overwritten) and writes
into web/public/data/suitability in place; nothing is deleted, so a second run gives the same files.
Since task 11 (2026-12-02) the cut also takes buildings and built-up land use (public_green.built_mask); the mask
is the union of both, applied to the same first backup, so the result is the same as cutting one after the other.
Each municipality also gets <slug>/public.bin.gz and <slug>/built.bin.gz (uint8, same grid as the scores:
1 = public green, 1 = building or built-up land; a cell can be both).
After it: node web/scripts/best-areas.ts rewrites best.json.
  31_mask_public_green.py            cut
  31_mask_public_green.py --verify   only compare the shipped files with BACKUP
"""
import argparse
import gzip
import json
import shutil
import sys
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import allcrops, layers, outputs, public_green as pg  # noqa: E402
from geosavjet.config import load_config, visible_crops  # noqa: E402
from geosavjet.zones import TO_UTM, nearest_zone_from_border  # noqa: E402
GOOD_THRESHOLD, WEAK_THRESHOLD = 60.0, 40.0  # v1 bands of the shipped grids; zones.py moved to v2 classes (B6)

OUT = ROOT / "web" / "public" / "data" / "suitability"
BACKUP = layers.DATA_DIR / "derived" / "suitability-before-public-green-2026-12-02"
# the shipped state after the public green cut, before buildings were cut (task 11)
BEFORE_BUILT = layers.DATA_DIR / "derived" / "suitability-before-buildings-2026-12-02"


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def ha(cells: int, cell_m: int = 20) -> float:
    return round(int(cells) * cell_m * cell_m / 10000, 2)


def country_masks() -> tuple[np.ndarray, np.ndarray]:
    """(public green, built-up) on the whole 20 m grid."""
    with rasterio.open(layers.RASTER_DIR / "terrain_20m.tif") as src:
        shape, transform = (src.height, src.width), src.transform
    df = pg.read_osm()
    classes = pg.classify(df)
    print({k: len(v) for k, v in classes.items()}, flush=True)
    return pg.build_mask(classes, shape, transform), pg.built_mask(df, shape, transform)


def municipality_mask(mask: np.ndarray, slug: str) -> tuple[np.ndarray, Affine]:
    window, transform, inside = layers.municipality_window(slug, 20)
    r, c = int(window.row_off), int(window.col_off)
    return mask[r:r + inside.shape[0], c:c + inside.shape[1]] & inside, transform


def cut_overview(mask: np.ndarray, crops: list[str]) -> None:
    meta = read_json(BACKUP / "overview" / "meta.json")
    coarse = pg.block_majority(mask)
    for crop in crops:
        q = outputs.read_bin(BACKUP / "overview" / f"{crop}.bin.gz", meta["width"], meta["height"])
        outputs.write_bin(OUT / "overview" / f"{crop}.bin.gz", pg.as_scores(pg.cut(q, coarse)))


def write_flag(path: Path, flag: np.ndarray) -> None:
    path.write_bytes(gzip.compress(flag.astype("uint8").tobytes(), compresslevel=9, mtime=0))


def cut_municipality(slug: str, mask: np.ndarray, transform: Affine, cfg: dict) -> None:
    crops = read_json(BACKUP / slug / "all.json")["crops"]
    scores = []
    for crop in crops:
        data = read_json(BACKUP / crop / f"{slug}.json")
        if (data["x0"], data["y1"], data["height"], data["width"]) != (transform.c, transform.f, *mask.shape):
            raise ValueError(f"{crop}/{slug}: the mask grid is not the grid of the scores")
        old = outputs.read_bin(BACKUP / crop / f"{slug}.bin.gz", data["width"], data["height"])
        new = pg.cut(old, mask)
        block = data["zone_block_cells"]
        zones, total = pg.recut_zones(old, new, data["zones"], transform, cfg["min_zone_m2"], block)
        moved = pg.move_centres(zones, mask, new, transform, block)
        before, summary = data["summary"]["zone_count"], data["summary"]
        good = (new != outputs.NODATA) & (new >= GOOD_THRESHOLD)
        summary["zone_count"] = total
        summary["good_area_ha"] = ha(np.count_nonzero(good))
        summary["less_suitable_area_ha"] = ha(np.count_nonzero((new >= WEAK_THRESHOLD) & (new < GOOD_THRESHOLD)))
        summary["best_area_ha"] = round(zones[0]["area_m2"] / 10000, 1) if zones else None
        summary["best_score"] = zones[0]["mean_score"] if zones else None
        data["zones"] = zones
        outputs.write_bin(OUT / crop / f"{slug}.bin.gz", pg.as_scores(new))
        outputs._dump(OUT / crop / f"{slug}.json", data)
        frost = BACKUP / crop / f"{slug}.frost.bin.gz"
        if frost.exists():  # 0 = not capped, as on every cell without a score
            pct = np.where(mask, np.uint8(0), outputs.read_bin(frost, data["width"], data["height"]))
            (OUT / crop / frost.name).write_bytes(gzip.compress(pct.tobytes(), compresslevel=9, mtime=0))
        scores.append(pg.as_scores(new))
        print(f"{crop:12s} {slug:14s} zones {before:5d} -> {total:5d}  centres moved {moved}", flush=True)
    allcrops.write_all(slug, crops, scores, OUT)


def write_nearest(crops: list[str], cfg: dict) -> None:
    """Same rule as write_nearest in 03_build_suitability.py, on the cut zones."""
    borders = layers.municipality_geometries()
    for crop in crops:
        points = {s: [TO_UTM.transform(*z["centroid_lonlat"]) for z in read_json(OUT / crop / f"{s}.json")["zones"]
                      if z["area_m2"] >= cfg["headline_min_zone_m2"]] for s in borders}
        outputs.update_nearest(OUT, crop, nearest_zone_from_border(points, borders))


def verify(mask: np.ndarray, crops: list[str], slugs: list[str], cfg: dict,
           green: np.ndarray, built: np.ndarray) -> int:
    """Prints hectares and zones before and after per crop; returns the number of broken rules."""
    bad = 0

    def rule(ok: bool, text: str) -> None:
        nonlocal bad
        if not ok:
            bad += 1
            print("BROKEN", text, flush=True)

    meta = read_json(BACKUP / "overview" / "meta.json")
    coarse = pg.block_majority(mask)
    local = {s: municipality_mask(mask, s) for s in slugs}
    print(f"mask inside the municipalities: {ha(sum(np.count_nonzero(m) for m, _ in local.values()))} ha", flush=True)
    grids: dict[str, list[np.ndarray]] = {s: [] for s in slugs}
    for crop in crops:
        sums = np.zeros(8)
        lost = near = 0
        for slug in slugs:
            m, transform = local[slug]
            a, b = read_json(BACKUP / crop / f"{slug}.json"), read_json(OUT / crop / f"{slug}.json")
            h, w = m.shape
            p = outputs.read_bin(BACKUP / crop / f"{slug}.bin.gz", w, h)
            q = outputs.read_bin(OUT / crop / f"{slug}.bin.gz", w, h)
            grids[slug].append(q)
            rule(np.array_equal(p[~m], q[~m]), f"{crop}/{slug}: a cell outside the mask changed")
            rule(bool((q[m] == outputs.NODATA).all()), f"{crop}/{slug}: a masked cell still has a score")
            frost = BACKUP / crop / f"{slug}.frost.bin.gz"
            if frost.exists():
                f0, f1 = outputs.read_bin(frost, w, h), outputs.read_bin(OUT / crop / frost.name, w, h)
                rule(np.array_equal(f0[~m], f1[~m]) and not f1[m].any(), f"{crop}/{slug}: frost grid")
            found = {(z["cells"], tuple(z["bbox_lonlat"]))
                     for z in pg.zones_of(q, transform, cfg["min_zone_m2"], b["zone_block_cells"])}
            rule(len(found) == b["summary"]["zone_count"], f"{crop}/{slug}: zone_count and grid differ")
            mine = [(z["cells"], tuple(z["bbox_lonlat"])) for z in b["zones"]]
            rule(set(mine) <= found and len(mine) == len(set(mine)), f"{crop}/{slug}: zones and grid differ")
            rule([z["id"] for z in b["zones"]] == list(range(1, len(b["zones"]) + 1)), f"{crop}/{slug}: ranks")
            rule(not any(m[pg.cell_of(z["centroid_lonlat"], transform)] for z in b["zones"]),
                 f"{crop}/{slug}: zone centre on public green")
            good = [np.count_nonzero((g != outputs.NODATA) & (g >= GOOD_THRESHOLD)) for g in (p, q)]
            rule(b["summary"]["good_area_ha"] == ha(good[1]), f"{crop}/{slug}: good area")
            sums += [ha(good[0]), ha(good[1]), a["summary"]["zone_count"], b["summary"]["zone_count"],
                     a["summary"]["less_suitable_area_ha"], b["summary"]["less_suitable_area_ha"],
                     len(a["zones"]), len(b["zones"])]
            lost += bool(a["zones"]) and not b["zones"]
            near += a["nearest_with_zones"] != b["nearest_with_zones"]
        p = outputs.read_bin(BACKUP / "overview" / f"{crop}.bin.gz", meta["width"], meta["height"])
        q = outputs.read_bin(OUT / "overview" / f"{crop}.bin.gz", meta["width"], meta["height"])
        rule(np.array_equal(p[~coarse], q[~coarse]) and bool((q[coarse] == outputs.NODATA).all()), f"overview {crop}")
        print(f"{crop:12s} good ha {sums[0]:.2f} -> {sums[1]:.2f} (-{sums[0] - sums[1]:.2f}), weak ha -{sums[4] - sums[5]:.2f}, "
              f"zones {sums[2]:.0f} -> {sums[3]:.0f}, listed {sums[6]:.0f} -> {sums[7]:.0f}, "
              f"municipalities that lost every zone {lost}, nearest changed {near}", flush=True)
    for slug in slugs:
        order = read_json(OUT / slug / "all.json")["crops"]
        rule(np.array_equal(allcrops.read_all(OUT, slug), np.stack([grids[slug][crops.index(c)] for c in order], axis=-1)),
             f"{slug}: all.bin.gz differs from the crop grids")
        m, _ = local[slug]
        for name, flag in (("public", green), ("built", built)):
            f, _ = municipality_mask(flag, slug)
            got = outputs.read_bin(OUT / slug / f"{name}.bin.gz", m.shape[1], m.shape[0]).astype(bool)
            rule(np.array_equal(got, f), f"{slug}: {name}.bin.gz")
        if BEFORE_BUILT.exists():  # the built-up cut changed nothing outside the buildings and built-up land
            b, _ = municipality_mask(built, slug)
            h, w = m.shape
            for crop in crops:
                p = outputs.read_bin(BEFORE_BUILT / crop / f"{slug}.bin.gz", w, h)
                q = outputs.read_bin(OUT / crop / f"{slug}.bin.gz", w, h)
                rule(np.array_equal(p[~b], q[~b]), f"{crop}/{slug}: a cell outside the built-up mask changed since the green cut")
        rule((OUT / slug / "canyon.bin.gz").read_bytes() == (BACKUP / slug / "canyon.bin.gz").read_bytes(), f"{slug}: canyon")
    print("rules broken:", bad)
    return bad


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true", help="only compare the shipped files with the backup")
    args = ap.parse_args()
    cfg = load_config()
    crops, slugs = visible_crops(cfg), sorted(layers.municipality_slugs())
    green, built = country_masks()
    mask = green | built
    if not args.verify:
        if not BACKUP.exists():
            shutil.copytree(OUT, BACKUP)
            print("backup", BACKUP, flush=True)
        if not BEFORE_BUILT.exists():
            shutil.copytree(OUT, BEFORE_BUILT)
            print("backup", BEFORE_BUILT, flush=True)
        cut_overview(mask, crops)
        for slug in slugs:
            write_flag(OUT / slug / "public.bin.gz", municipality_mask(green, slug)[0])
            write_flag(OUT / slug / "built.bin.gz", municipality_mask(built, slug)[0])
            cut_municipality(slug, *municipality_mask(mask, slug), cfg)
        write_nearest(crops, cfg)
    sys.exit(1 if verify(mask, crops, slugs, cfg, green, built) else 0)


if __name__ == "__main__":
    main()

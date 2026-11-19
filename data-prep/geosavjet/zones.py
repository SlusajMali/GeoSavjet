"""Group good cells into zones, rank them and say how sure we are."""
import math

import numpy as np
from affine import Affine
from pyproj import Transformer
from scipy import ndimage

LEVELS = ["visoka", "srednja", "niska"]
GOOD_THRESHOLD = 60.0  # a cell with at least this score is "good"
WEAK_THRESHOLD = 40.0  # 40 to 59.9: "manje pogodno" (second tier, drawn paler, never listed as a zone)
_TO_LONLAT = Transformer.from_crs("EPSG:32634", "EPSG:4326", always_xy=True)
TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:32634", always_xy=True)


def _confidence(cells: int, mean_n_clear: float) -> str:
    step = 0
    if cells < 25:
        step += 1
    if cells < 5:
        step += 1
    if mean_n_clear < 5:
        step += 1
    return LEVELS[min(step, 2)]


def label_blocks(good: np.ndarray, block_cells: int = 0) -> tuple[np.ndarray, int]:
    """4-neighbour connected groups of `good` cells. With block_cells > 0 a group never crosses the edge of a
    block_cells x block_cells block counted from row 0 / col 0 of the grid, so one large good area becomes several
    small, selectable zones (web/src/analysis/grid.ts labelZones does exactly the same with zone_block_cells)."""
    if block_cells <= 0:
        return ndimage.label(good)
    h, w = good.shape
    # put a False row/column after every block, label, then drop them again: neighbours across a block edge never touch
    rows = np.arange(block_cells, h, block_cells)
    cols = np.arange(block_cells, w, block_cells)
    gapped = np.insert(np.insert(good, rows, False, axis=0), cols, False, axis=1)
    lab, n = ndimage.label(gapped)
    keep_r = np.ones(gapped.shape[0], bool)
    keep_r[rows + np.arange(len(rows))] = False
    keep_c = np.ones(gapped.shape[1], bool)
    keep_c[cols + np.arange(len(cols))] = False
    return lab[keep_r][:, keep_c], n


def find_zones(score, factors, n_clear, last_day, mask, transform: Affine,
               threshold: float = GOOD_THRESHOLD, cell_m: int = 20, min_area_m2: int = 0,
               flags: dict[str, np.ndarray] | None = None, block_cells: int = 0,
               values: dict[str, np.ndarray] | None = None) -> list[dict]:
    """Connected cells (4-neighbour) inside `mask` with score >= threshold, best first.

    A cell is good when its score ROUNDED to a whole number (as written to the .bin file) reaches the threshold, so
    the browser finds exactly the same zones from the file. block_cells > 0 splits zones at block edges (label_blocks).
    Zones smaller than `min_area_m2` are left out (ids and ranks count only the zones that stay).
    `flags` (name -> boolean grid) adds, per zone, the share 0..1 of its cells where the flag is set, under that
    name (e.g. tree_share: WorldCover tree cover; osm_plantation_share: inside an OSM orchard or vineyard).
    `values` (name -> raw layer) adds the zone mean of each layer under "values", NaN cells left out (e.g. chill_cp_p10
    for the variety check in the popup, web/src/explain/varieties.ts)."""
    good = mask & ~np.isnan(score) & (np.rint(np.nan_to_num(score, nan=-1.0)) >= threshold)
    labels, n = label_blocks(good, block_cells)
    if n == 0:
        return []
    idx = np.arange(1, n + 1)
    ones = np.ones(score.shape)
    cells = ndimage.sum(ones, labels, idx)
    mean_score = ndimage.mean(np.nan_to_num(score), labels, idx)
    max_score = ndimage.maximum(np.nan_to_num(score), labels, idx)
    mean_clear = ndimage.mean(np.nan_to_num(n_clear), labels, idx)
    newest = ndimage.maximum(np.nan_to_num(last_day), labels, idx)
    rc = np.array(ndimage.center_of_mass(ones, labels, idx))
    xs = transform.c + (rc[:, 1] + 0.5) * transform.a
    ys = transform.f + (rc[:, 0] + 0.5) * transform.e
    lon, lat = _TO_LONLAT.transform(xs, ys)
    boxes = ndimage.find_objects(labels)

    def means(grids: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
        out = {}
        for name, f in grids.items():
            valid = (~np.isnan(f)).astype(float)
            total = ndimage.sum(np.nan_to_num(f), labels, idx)
            count = ndimage.sum(valid, labels, idx)
            with np.errstate(invalid="ignore", divide="ignore"):
                out[name] = np.where(count > 0, total / count, np.nan)
        return out

    fmeans = means(factors)
    vmeans = means(values or {})
    fshares = {name: ndimage.sum(np.asarray(f, dtype=float), labels, idx) / cells for name, f in (flags or {}).items()}

    zones = []
    for i in range(n):
        if int(cells[i]) * cell_m * cell_m < min_area_m2:
            continue
        r, c = boxes[i]
        x_west, x_east = transform.c + c.start * transform.a, transform.c + c.stop * transform.a
        y_north, y_south = transform.f + r.start * transform.e, transform.f + r.stop * transform.e
        west, south = _TO_LONLAT.transform(x_west, y_south)
        east, north = _TO_LONLAT.transform(x_east, y_north)
        zones.append({
            "cells": int(cells[i]),
            "area_m2": int(cells[i]) * cell_m * cell_m,
            "mean_score": round(float(mean_score[i]), 1),
            "max_score": round(float(max_score[i]), 1),
            "centroid_lonlat": [round(float(lon[i]), 5), round(float(lat[i]), 5)],
            "bbox_lonlat": [round(west, 5), round(south, 5), round(east, 5), round(north, 5)],
            "confidence": _confidence(int(cells[i]), float(mean_clear[i])),
            "newest_image_day": float(newest[i]) if newest[i] > 0 else None,
            "mean_n_clear": round(float(mean_clear[i]), 1),
            "factor_means": {k: (None if math.isnan(v[i]) else round(float(v[i]), 3)) for k, v in fmeans.items()},
            **{k: round(float(v[i]), 2) for k, v in fshares.items()},
            **({"values": {k: (None if math.isnan(v[i]) else round(float(v[i]), 1)) for k, v in vmeans.items()}}
               if values else {}),
        })
    zones.sort(key=lambda z: z["mean_score"] * z["area_m2"], reverse=True)
    for rank, z in enumerate(zones, 1):
        z["id"] = rank
    return zones


def nearest_zone_from_border(zone_points: dict[str, list[tuple[float, float]]],
                             borders: dict) -> dict[str, tuple[str | None, float | None]]:
    """For each municipality without zones: the municipality that holds the zone closest to its border, and that
    distance in km (straight line, from the border to the zone centre; 0 never happens, a zone lies in its own
    municipality). zone_points: slug -> zone centres (EPSG:32634 metres) of the zones that count (1 ha rule);
    borders: slug -> shapely geometry in the same CRS. (None, None) for a municipality with zones, and for every
    municipality when no one has zones."""
    import shapely  # local import: only the build needs it

    with_zones = {k: np.asarray(v, dtype=float) for k, v in zone_points.items() if len(v)}
    out: dict[str, tuple[str | None, float | None]] = {}
    for slug in zone_points:
        if slug in with_zones or not with_zones:
            out[slug] = (None, None)
            continue
        best: tuple[str | None, float] = (None, math.inf)
        for other, pts in with_zones.items():
            d = float(np.min(shapely.distance(borders[slug], shapely.points(pts))))
            if d < best[1]:
                best = (other, d)
        out[slug] = (best[0], round(best[1] / 1000, 1))  # km to the zone centre, not its edge
    return out

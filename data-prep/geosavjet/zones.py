"""Group S1 and S2 cells into zones, give each a class and its limiting factor, rank them and say how sure we are
(model v2, plan 2026-12-06 Task B6)."""
import math

import numpy as np
from affine import Affine
from pyproj import Transformer
from scipy import ndimage

from geosavjet.scoring import CRITERION_CODES, FOREST_CODE, fao_class

LEVELS = ["visoka", "srednja", "niska"]
# FAO classes on the final index (Sys 1991 via Azadi & Baghernejad 2018): S1 > 75, S2 50-75, S3 25-50, N < 25.
# Zones are cells of class S1 or S2 (scoring.fao_class: the worst factor counts too), so they start at 50.
S1_THRESHOLD = 75.0
S2_THRESHOLD = 50.0
S3_THRESHOLD = 25.0
LEPTOSOL_CAP = 0.8  # a zone whose HWSD unit is at least this share Leptosol is at most "srednja" (spec 10.6)
CODE_NAMES = {**{code: cid for cid, code in CRITERION_CODES.items()}, FOREST_CODE: "forest"}
_TO_LONLAT = Transformer.from_crs("EPSG:32634", "EPSG:4326", always_xy=True)
TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:32634", always_xy=True)


def _confidence(cells: int, missing_mean: float, leptosol_share: float) -> str:
    """The lowest of three (spec 10.6): zone size (under 25 cells srednja, under 5 niska), criteria dropped for
    missing data (zone mean rounded: 0 visoka, 1 srednja, 2 or more niska), and a mostly-Leptosol HWSD unit (at
    most srednja). n_clear no longer counts: it belongs to NDVI, which left the score."""
    size = (cells < 25) + (cells < 5)
    missing = min(math.floor(float(missing_mean or 0.0) + 0.5), 2)
    lept = 1 if (leptosol_share is not None and not math.isnan(leptosol_share) and leptosol_share >= LEPTOSOL_CAP) else 0
    return LEVELS[min(max(size, missing, lept), 2)]


def zone_order(z: dict) -> tuple:
    """Sort key: S1 zones before S2, then mean index x area, largest first."""
    return (0 if z.get("class") == "S1" else 1, -z["mean_score"] * z["area_m2"])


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


def find_zones(score, ratings, limiting, mask, transform: Affine, *, min_area_m2: int = 0, block_cells: int = 0,
               flags: dict[str, np.ndarray] | None = None, values: dict[str, np.ndarray] | None = None,
               missing: np.ndarray | None = None, leptosol: np.ndarray | None = None,
               cell_m: int = 20, classes: np.ndarray | None = None) -> list[dict]:
    """Connected cells (4-neighbour) inside `mask` of FAO class S1 or S2, S1 zones first.

    A cell belongs to a zone when scoring.fao_class(score, ratings) is 1 or 2: its index ROUNDED to a whole number (as
    written to the .bin file) is at least 50 and none of its ratings is below 60. Each zone gets `class` "S1" when
    its mean index is above 75 and at least half its cells are S1, else "S2"; `limiting`, the criterion id of the
    most frequent limiting code in the zone (0 = no limit is never counted; an S2 zone with no coded cell names its lowest mean rating; None only for S1 zones without a limit; "forest" for the forest cap);
    `confidence` (_confidence) from its size, `missing` (per-cell count of criteria dropped for missing data) and
    `leptosol` (HWSD unit Leptosol share, zone mean). `rating_means` holds the zone mean of each rating (0..100).
    block_cells > 0 splits zones at block edges (label_blocks). Zones smaller than `min_area_m2` are left out (ids
    and ranks count only the zones that stay).
    `flags` (name -> boolean grid) adds, per zone, the share 0..1 of its cells where the flag is set, under that
    name (e.g. tree_share: WorldCover tree cover; osm_plantation_share: inside an OSM orchard or vineyard).
    `values` (name -> raw layer) adds the zone mean of each layer under "values", NaN cells left out (e.g. chill_cp_p10
    for the variety check in the popup, web/src/explain/varieties.ts).
    `classes` (uint8 grid of scoring.fao_class) is used as given when passed, so the build computes the classes once
    and the class file it writes holds exactly the cells these zones were found on; otherwise it is computed here."""
    if classes is None:
        classes = fao_class(score, ratings)
    elif np.shape(classes) != np.shape(score):
        raise ValueError(f"classes shape {np.shape(classes)} differs from the score shape {np.shape(score)}")
    good = mask & ((classes == 1) | (classes == 2))
    labels, n = label_blocks(good, block_cells)
    if n == 0:
        return []
    idx = np.arange(1, n + 1)
    ones = np.ones(score.shape)
    cells = ndimage.sum(ones, labels, idx)
    mean_score = ndimage.mean(np.nan_to_num(score), labels, idx)
    max_score = ndimage.maximum(np.nan_to_num(score), labels, idx)
    s1_share = ndimage.sum((classes == 1).astype(float), labels, idx) / cells
    rc = np.array(ndimage.center_of_mass(ones, labels, idx))
    xs = transform.c + (rc[:, 1] + 0.5) * transform.a
    ys = transform.f + (rc[:, 0] + 0.5) * transform.e
    lon, lat = _TO_LONLAT.transform(xs, ys)
    boxes = ndimage.find_objects(labels)

    def means(grids: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
        out = {}
        for name, f in grids.items():
            f = np.asarray(f, dtype="float64")
            valid = (~np.isnan(f)).astype(float)
            total = ndimage.sum(np.nan_to_num(f), labels, idx)
            count = ndimage.sum(valid, labels, idx)
            with np.errstate(invalid="ignore", divide="ignore"):
                out[name] = np.where(count > 0, total / count, np.nan)
        return out

    rmeans = means(ratings)
    vmeans = means(values or {})
    extra = means({k: v for k, v in (("missing", missing), ("leptosol", leptosol)) if v is not None})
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
        code = None
        if limiting is not None:
            inside = labels[r, c] == i + 1
            counts = np.bincount(np.asarray(limiting)[r, c][inside].astype(np.int64), minlength=1)
            counts[0] = 0  # 0 = no limit below S1: never outvotes a real limit
            code = int(counts.argmax()) if counts.any() else None  # most frequent real code; tie -> lower code
        zone_class = "S1" if mean_score[i] > S1_THRESHOLD and s1_share[i] >= 0.5 else "S2"
        lim_name = CODE_NAMES.get(code) if code else None
        if lim_name is None and zone_class == "S2":  # S2 by the product of many near-S1 ratings: name the lowest one
            low = {k: v[i] for k, v in rmeans.items() if not math.isnan(v[i])}
            lim_name = min(low, key=low.get) if low else None
        miss = float(extra["missing"][i]) if "missing" in extra else 0.0
        lept = float(extra["leptosol"][i]) if "leptosol" in extra else math.nan
        zones.append({
            "cells": int(cells[i]),
            "area_m2": int(cells[i]) * cell_m * cell_m,
            "mean_score": round(float(mean_score[i]), 1),
            "max_score": round(float(max_score[i]), 1),
            "class": zone_class,
            "limiting": lim_name,
            "centroid_lonlat": [round(float(lon[i]), 5), round(float(lat[i]), 5)],
            "bbox_lonlat": [round(west, 5), round(south, 5), round(east, 5), round(north, 5)],
            "confidence": _confidence(int(cells[i]), 0.0 if math.isnan(miss) else miss, lept),
            "rating_means": {k: (None if math.isnan(v[i]) else round(float(v[i]), 1)) for k, v in rmeans.items()},
            **{k: round(float(v[i]), 2) for k, v in fshares.items()},
            **({"values": {k: (None if math.isnan(v[i]) else round(float(v[i]), 1)) for k, v in vmeans.items()}}
               if values else {}),
        })
    zones.sort(key=zone_order)
    for rank, z in enumerate(zones, 1):
        z["id"] = rank
    return zones


def target_mask(classes: np.ndarray, score: np.ndarray, *, block_cells: int, min_cells: int, s1_only: bool
                ) -> np.ndarray:
    """Cells of the zones "nearest" can point at (spec 10.3), rebuilt from the written .class.bin.gz and .bin.gz
    grids, because the zone list in the JSON stops at MAX_ZONES_IN_JSON: zones as find_zones cuts them (classes 1
    or 2, label_blocks) of at least min_cells (headline_min_zone_m2, the 1 ha rule); with s1_only, only zones of
    class S1 by find_zones' rule (mean index above S1_THRESHOLD, at least half the cells S1). score holds the
    rounded index as written to the .bin file, so a zone whose mean sits within 0.5 of the threshold can differ."""
    labels, n = label_blocks((classes == 1) | (classes == 2), block_cells)
    if n == 0:
        return np.zeros(classes.shape, bool)
    idx = np.arange(1, n + 1)
    cells = ndimage.sum(np.ones(classes.shape), labels, idx)
    keep = cells >= min_cells
    if s1_only:
        mean = ndimage.mean(score.astype(float), labels, idx)
        keep &= (mean > S1_THRESHOLD) & (ndimage.sum(classes == 1, labels, idx) / cells >= 0.5)
    return np.concatenate([[False], keep])[labels]


def nearest_zone_from_border(zone_points: dict[str, list[tuple[float, float]]],
                             borders: dict, has_zones: set[str] | None = None
                             ) -> dict[str, tuple[str | None, float | None]]:
    """For each municipality without zones: the municipality that holds the zone closest to its border, and that
    distance in km (straight line, from the border to the nearest of the points). zone_points: slug -> target points
    (EPSG:32634 metres; the build passes the edge cell centres of the target zones, see target_mask); borders:
    slug -> shapely geometry in the same CRS; has_zones: municipalities that count as having zones (default: those
    with a point in zone_points). (None, None) for a municipality with zones, and for every municipality when there
    is no target."""
    import shapely  # local import: only the build needs it

    with_zones = {k: np.asarray(v, dtype=float) for k, v in zone_points.items() if len(v)}
    if has_zones is None:
        has_zones = set(with_zones)
    out: dict[str, tuple[str | None, float | None]] = {}
    for slug in zone_points:
        if slug in has_zones or not with_zones:
            out[slug] = (None, None)
            continue
        best: tuple[str | None, float] = (None, math.inf)
        for other, pts in with_zones.items():
            d = float(np.min(shapely.distance(borders[slug], shapely.points(pts))))
            if d < best[1]:
                best = (other, d)
        out[slug] = (best[0], round(best[1] / 1000, 1))
    return out

"""Canyon detection: a canyon bottom gets little sky and sits well below close rims on several sides.

Vasilije's rule (2026-10-29): canyon land is not farmland ("nepristupačno"), so canyon cells get no score,
no zones and no crop data. The two measures below only DETECT canyons; they are not scoring factors.

Both look along 8 directions (N, NE, E, SE, S, SW, W, NW) up to `radius_cells` cells from each cell.
Cells beyond the edge of the array count as unknown and are skipped (never wrapped around), so read a
margin of `radius_cells` around a window to get the same values as on the whole grid. NaN elevation
(no data) gives NaN in both measures and is never a canyon.

The thresholds live in config/crops.json under "canyon" (provisional, like the weights). The defaults
below are the same values; a test keeps them equal.
"""
import math

import numpy as np
from scipy import ndimage

# (row step, column step); direction i and i + 4 point opposite ways. Rows run south.
DIRECTIONS = ((-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1))
RADIUS_CELLS = 50  # 1 km at 20 m (1.4 km along the diagonals)
FULL_DEPTH_M = 100.0  # a rim this much higher than the cell on both sides counts in full for cold air


def _scan(padded: np.ndarray, z: np.ndarray, step: tuple[int, int], cell_m: float, r: int):
    """Along one direction: tangent of the highest horizon angle and the highest rise above each cell
    (both at least 0, so ground that only falls away gives 0)."""
    h, w = z.shape
    dr, dc = step
    run = cell_m * math.hypot(dr, dc)
    best_tan = np.zeros(z.shape, dtype="float32")
    best_rise = np.zeros(z.shape, dtype="float32")
    for k in range(1, r + 1):
        other = padded[r + k * dr: r + k * dr + h, r + k * dc: r + k * dc + w]
        rise = other - z
        np.fmax(best_rise, rise, out=best_rise)  # fmax skips NaN: unknown ground beyond the edge or a hole
        np.fmax(best_tan, rise * np.float32(1.0 / (k * run)), out=best_tan)
    return best_tan, best_rise


def _sin_of(tan: np.ndarray) -> np.ndarray:
    return tan / np.sqrt(1.0 + tan * tan)


def terrain_traps(elevation: np.ndarray, cell_m: float, radius_cells: int = RADIUS_CELLS,
                  full_depth_m: float = FULL_DEPTH_M) -> tuple[np.ndarray, np.ndarray]:
    """(sky_view, cold_air_pool) in one pass over the terrain; see those two functions."""
    z = np.asarray(elevation, dtype="float32")
    r = int(radius_cells)
    padded = np.pad(z, r, mode="constant", constant_values=np.nan)
    sky = np.zeros(z.shape, dtype="float32")
    pool = np.zeros(z.shape, dtype="float32")
    for i in range(4):
        tan_a, rise_a = _scan(padded, z, DIRECTIONS[i], cell_m, r)
        tan_b, rise_b = _scan(padded, z, DIRECTIONS[i + 4], cell_m, r)
        sky += (1.0 - _sin_of(tan_a)) + (1.0 - _sin_of(tan_b))
        # enclosed along this axis only as much as the LOWER of the two opposite sides
        depth = np.clip(np.minimum(rise_a, rise_b) / np.float32(full_depth_m), 0.0, 1.0)
        pool += _sin_of(np.minimum(tan_a, tan_b)) * depth
    sky /= 8.0
    pool /= 4.0
    nodata = np.isnan(z)
    sky[nodata] = np.nan
    pool[nodata] = np.nan
    return sky, pool


def sky_view(elevation: np.ndarray, cell_m: float, radius_cells: int = RADIUS_CELLS) -> np.ndarray:
    """0..1, 1 = open sky: mean over 8 directions of 1 minus the sine of the highest horizon angle.
    A flat plain or a hilltop gives 1; a cell on an even 25 degree slope about 0.87; the bottom of a
    200 m deep, 150 m wide canyon about 0.3."""
    return terrain_traps(elevation, cell_m, radius_cells)[0]


def cold_air_pool(elevation: np.ndarray, cell_m: float, radius_cells: int = RADIUS_CELLS,
                  full_depth_m: float = FULL_DEPTH_M) -> np.ndarray:
    """0..1, high only where the cell sits well below a close rim on several sides.

    For each of the 4 axes (N-S, NE-SW, E-W, SE-NW) take the lower of the two opposite sides: the sine of
    its horizon angle (a close, steep rim), times its rise above the cell divided by `full_depth_m`
    (capped at 1). The result is the mean over the 4 axes. Ground open on one side (a valley floor with
    the far wall more than `radius_cells` away, a slope, a coast) gives 0 on that axis."""
    return terrain_traps(elevation, cell_m, radius_cells, full_depth_m)[1]


def canyon_mask(elevation: np.ndarray, cell_m: float, cfg: dict, share_water: np.ndarray | None = None) -> np.ndarray:
    """True = canyon: narrow, deep and enclosed. A cell is a canyon when its sky view is at most
    cfg["sky_view_max"] AND its cold-air index is at least cfg["cold_air_min"]. Cells whose water share is
    above cfg["water_share_max"] (river, reservoir) are removed first; then connected patches (8 neighbours)
    smaller than cfg["min_area_m2"] are dropped, so a strip of bank beside a river is not left as a fragment.
    Broad valley floors and plains have an open side within the radius, so their cold-air index is about 0
    and they are never True."""
    radius = max(1, round(cfg["radius_m"] / cell_m))
    sky, pool = terrain_traps(elevation, cell_m, radius, cfg["cold_air_depth_m"])
    with np.errstate(invalid="ignore"):
        mask = (sky <= cfg["sky_view_max"]) & (pool >= cfg["cold_air_min"])  # NaN compares False
    if share_water is not None:
        mask &= ~(np.nan_to_num(share_water) > cfg["water_share_max"])
    if mask.any() and cfg["min_area_m2"] > cell_m * cell_m:
        labels, n = ndimage.label(mask, structure=np.ones((3, 3), dtype=bool))
        cells = np.bincount(labels.ravel(), minlength=n + 1)
        keep = cells * cell_m * cell_m >= cfg["min_area_m2"]
        keep[0] = False
        mask = keep[labels]
    return mask


def canyon_layer(elevation: np.ndarray, cell_m: float, cfg: dict, share_water: np.ndarray | None = None) -> np.ndarray:
    """canyon_mask as float32: 1 = canyon, 0 = open, NaN = no elevation data. Water cells are 0."""
    z = np.asarray(elevation, dtype="float32")
    out = canyon_mask(z, cell_m, cfg, share_water=share_water).astype("float32")
    out[np.isnan(z)] = np.nan
    return out


# ---- Reservoir banks (owner, 2026-10-30): land near the Piva reservoir is canyon ----

def reservoir_water(share_water: np.ndarray, seed_rc: tuple[int, int], water_share: float) -> np.ndarray:
    """Water cells of one reservoir: the connected cells (4 neighbours) with a water share above
    `water_share` that contain the cell `seed_rc` (row, column). The seed must lie in the array and be water,
    so a seed that falls on land (wrong coordinates, wrong grid) is an error and never silently ignored."""
    water = np.nan_to_num(np.asarray(share_water, dtype="float32")) > water_share
    row, col = seed_rc
    if not (0 <= row < water.shape[0] and 0 <= col < water.shape[1]):
        raise ValueError(f"reservoir seed cell {seed_rc} lies outside the array {water.shape}")
    if not water[row, col]:
        raise ValueError(f"reservoir seed cell {seed_rc} is not water (share {share_water[row, col]!r})")
    labels, _ = ndimage.label(water)
    return labels == labels[row, col]


def buffer_land(water: np.ndarray, land: np.ndarray, cell_m: float, buffer_m: float) -> np.ndarray:
    """True for land cells whose centre is at most `buffer_m` metres (straight line) from the centre of a
    water cell. Water cells and cells that are not land are False."""
    if not water.any():
        return np.zeros(water.shape, dtype=bool)
    dist = ndimage.distance_transform_edt(~water, sampling=cell_m)
    return (dist <= buffer_m) & land & ~water


# ---- 100 m overview (owner, 2026-10-30): a 100 m cell is canyon when 13 of its 25 20 m cells are ----

OVERVIEW_MIN_CELLS = 13  # more than half of the 25 cells of 20 m in one 100 m cell


def block_canyon(canyon: np.ndarray, factor: int = 5, min_cells: int = OVERVIEW_MIN_CELLS) -> np.ndarray:
    """Coarse canyon mask: True for each block of factor x factor cells with at least `min_cells` canyon cells
    (value 1; NaN and 0 do not count). Blocks start at the array origin, so the array must start on the coarse
    grid. A short edge block is counted on the cells it has."""
    h, w = canyon.shape
    bh, bw = -(-h // factor), -(-w // factor)
    is_canyon = np.zeros((bh * factor, bw * factor), dtype="int32")
    is_canyon[:h, :w] = canyon == 1.0
    counts = is_canyon.reshape(bh, factor, bw, factor).sum(axis=(1, 3))
    return counts >= min_cells

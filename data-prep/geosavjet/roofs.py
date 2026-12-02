"""Pure helpers for the roof calculator data (scripts/32_build_roofs.py): building tags, footprint azimuth,
yield lookup, place names. No file access here, so everything is unit-testable."""
from __future__ import annotations

import math
import re

import numpy as np

HOUSE = {"house", "detached", "semidetached_house", "terrace", "residential", "bungalow", "villa", "farm",
         "cabin", "hut", "static_caravan"}
APARTMENTS = {"apartments", "dormitory", "block"}

_CYR = dict(zip(
    "АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШабвгдђежзијклљмнњопрстћуфхцчџш",
    ["A", "B", "V", "G", "D", "Đ", "E", "Ž", "Z", "I", "J", "K", "L", "Lj", "M", "N", "Nj", "O", "P", "R", "S", "T",
     "Ć", "U", "F", "H", "C", "Č", "Dž", "Š",
     "a", "b", "v", "g", "d", "đ", "e", "ž", "z", "i", "j", "k", "l", "lj", "m", "n", "nj", "o", "p", "r", "s", "t",
     "ć", "u", "f", "h", "c", "č", "dž", "š"]))


def to_latin(text: str) -> str:
    """Serbian Cyrillic to Latin (OSM names in Montenegro are mixed); Latin text passes through."""
    return "".join(_CYR.get(c, c) for c in text)


def place_name(tags) -> str:
    """Latin name of a place: name:sr-Latn, then name (transliterated if Cyrillic)."""
    return to_latin((tags.get("name:sr-Latn") or tags.get("name") or tags.get("name:sr") or "").strip())


def parse_number(value) -> float | None:
    """'12', '12 m', '12,5' -> float; anything else -> None."""
    if value is None:
        return None
    m = re.match(r"^\s*(\d+(?:[.,]\d+)?)", str(value))
    return float(m.group(1).replace(",", ".")) if m else None


def building_kind(tags, drop: set[str]) -> str | None:
    """'house', 'apartments' or 'other' from the building tag only; None for the dropped types (ruins,
    construction, greenhouse, shed, roof, church, mosque) and for anything that is not a building."""
    b = tags.get("building")
    if not b or b == "no" or b in drop:
        return None
    if tags.get("ruins") == "yes" or tags.get("disused") == "yes":
        return None
    if b in HOUSE:
        return "house"
    if b in APARTMENTS:
        return "apartments"
    return "other"


def longest_edge_azimuth(xy) -> int:
    """Direction of the longest footprint edge, degrees clockwise from grid north, folded to 0..179
    (a ridge has no front or back). xy: exterior ring in metres (x east, y north). This is the footprint
    direction, not the slope direction of the roof."""
    best, az = -1.0, 0.0
    for (x1, y1), (x2, y2) in zip(xy[:-1], xy[1:]):
        d = math.hypot(x2 - x1, y2 - y1)
        if d > best:
            best, az = d, math.degrees(math.atan2(x2 - x1, y2 - y1))
    return int(round(az)) % 180


def yield_at(grid: np.ndarray, meta: dict, x: float, y: float, search: int = 2) -> float | None:
    """kWh per kWp and year at UTM (x, y) from yield_100m, nearest valid cell within `search` cells, else None."""
    col, row = int((x - meta["x0"]) // meta["cell_m"]), int((meta["y1"] - y) // meta["cell_m"])
    best = None
    for dr in range(-search, search + 1):
        for dc in range(-search, search + 1):
            r, c = row + dr, col + dc
            if 0 <= r < meta["height"] and 0 <= c < meta["width"] and grid[r, c] != meta["nodata"]:
                d = dr * dr + dc * dc
                if best is None or d < best[0]:
                    best = (d, float(meta["base"] + meta["step"] * grid[r, c]))
    return None if best is None else best[1]


def kwh_per_m2(yield_kwh_kwp: float | None, kwp_per_m2: float, usable_share: float) -> float | None:
    """Yearly kWh per m2 of building footprint: yield per kWp x kWp per m2 of panel x usable share of the roof."""
    return None if yield_kwh_kwp is None else yield_kwh_kwp * kwp_per_m2 * usable_share

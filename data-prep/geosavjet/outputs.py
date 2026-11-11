"""Write the small files the web app loads."""
import gzip
import json
from pathlib import Path

import numpy as np
from affine import Affine

from geosavjet import layers
from geosavjet.zones import GOOD_THRESHOLD, WEAK_THRESHOLD

NODATA = 255
MAX_ZONES_IN_JSON = 1500  # zone_count still reports the true total (of the zones that pass the minimum size)


def check_output_folder(out_dir: Path) -> None:
    """A build writes into a new or empty folder only, so it never overwrites an earlier build."""
    if out_dir.exists() and (not out_dir.is_dir() or any(out_dir.iterdir())):
        raise FileExistsError(f"output folder {out_dir} exists and is not empty; nothing was written. "
                              "The script never removes or overwrites it, also not a folder left by an interrupted "
                              "build: Vasilije decides what to do with it. Choose a new folder with --out "
                              "or ask him to remove the old one")


def encode_scores(score: np.ndarray) -> np.ndarray:
    """Scores 0..100 (NaN = none) to uint8, 255 = none. One encoding for every .bin file."""
    out = np.full(score.shape, NODATA, dtype="uint8")
    ok = ~np.isnan(score)
    out[ok] = np.clip(np.rint(score[ok]), 0, 100).astype("uint8")
    return out


def write_bin(path: Path, score: np.ndarray) -> None:
    """uint8 scores, gzip-compressed (the browser unpacks it with DecompressionStream)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(encode_scores(score).tobytes(), compresslevel=9, mtime=0))


def read_bin(path: Path, width: int, height: int) -> np.ndarray:
    return np.frombuffer(gzip.decompress(path.read_bytes()), dtype="uint8").reshape(height, width)


def _dump(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def write_canyon(slug: str, canyon: np.ndarray, inside: np.ndarray, out_dir: Path, cell_m: int = 20) -> float:
    """<slug>/canyon.bin.gz, uint8: 0 = open, 1 = canyon ("nepristupačno"), 255 = no data or outside the
    municipality. Returns the canyon area inside the municipality in hectares."""
    out = np.full(canyon.shape, NODATA, dtype="uint8")
    known = inside & ~np.isnan(canyon)
    out[known] = (canyon[known] == 1.0).astype("uint8")
    path = out_dir / slug / "canyon.bin.gz"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(out.tobytes(), compresslevel=9, mtime=0))
    return int(np.count_nonzero(out == 1)) * cell_m * cell_m / 10000


def write_municipality(crop_id: str, slug: str, score: np.ndarray, zones: list[dict],
                       transform: Affine, out_dir: Path, cell_m: int = 20,
                       canyon_area_ha: float | None = None, zone_block_cells: int = 0) -> None:
    """<crop>/<slug>.bin.gz (uint8 scores, 255 = none) and <crop>/<slug>.json (grid info, zones, summary).

    `zones` are the zones that pass the minimum size; good_area_ha counts every good cell, also those in smaller zones.
    good_area_ha uses GOOD_THRESHOLD and assumes the caller already set `score` to NaN outside the municipality.
    canyon_area_ha (from write_canyon) is the land marked "nepristupačno"; None when no canyon layer was built."""
    height, width = score.shape
    write_bin(out_dir / crop_id / f"{slug}.bin.gz", score)
    best = zones[0] if zones else None
    q = encode_scores(score)  # the same whole numbers the browser reads, so both count the same cells
    good_cells = int(np.count_nonzero((q != NODATA) & (q >= GOOD_THRESHOLD)))
    weak_cells = int(np.count_nonzero((q != NODATA) & (q >= WEAK_THRESHOLD) & (q < GOOD_THRESHOLD)))
    _dump(out_dir / crop_id / f"{slug}.json", {
        "crop": crop_id, "municipality": slug, "crs": layers.CRS,
        "x0": transform.c, "y1": transform.f, "cell_m": cell_m, "width": width, "height": height,
        "zone_block_cells": zone_block_cells,
        "summary": {
            "zone_count": len(zones),
            "good_area_ha": round(good_cells * cell_m * cell_m / 10000, 2),
            "less_suitable_area_ha": round(weak_cells * cell_m * cell_m / 10000, 2),
            "best_area_ha": round(best["area_m2"] / 10000, 1) if best else None,
            "best_score": best["mean_score"] if best else None,
            "canyon_area_ha": None if canyon_area_ha is None else round(canyon_area_ha, 2),
        },
        "nearest_with_zones": None,
        "zones": zones[:MAX_ZONES_IN_JSON],
    })


def update_nearest(out_dir: Path, crop_id: str, nearest: dict[str, str | None]) -> None:
    for slug, other in nearest.items():
        path = out_dir / crop_id / f"{slug}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data["nearest_with_zones"] = other
        _dump(path, data)


def write_index(out_dir: Path, config: dict) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    _dump(out_dir / "index.json", {
        "status": config["status"],
        "crops": [{"id": k, "label": v["label"], "region": v["region"]} for k, v in config["crops"].items()],
        "municipalities": [{"slug": s, "name": n} for s, n in sorted(layers.municipality_slugs().items())],
    })

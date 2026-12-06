"""Write the small files the web app loads."""
import gzip
import json
from pathlib import Path

import numpy as np
from affine import Affine

from geosavjet import layers
from geosavjet.scoring import CRITERION_CODES, FOREST_CODE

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


def _write_uint8(path: Path, grid: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(np.asarray(grid, dtype="uint8").tobytes(), compresslevel=9, mtime=0))


def write_reasons(slug: str, reason: np.ndarray, label: np.ndarray, out_dir: Path) -> None:
    """<slug>/mask_reason.bin.gz and <slug>/mask_label.bin.gz (uint8, same grid as the scores): why a cell is
    masked (0 = not masked) and which label applies to a cell that stays (0 = none), so a click on a cell without a
    score can say why. They replace public.bin.gz and built.bin.gz of the v1 public-green cut."""
    _write_uint8(out_dir / slug / "mask_reason.bin.gz", reason)
    _write_uint8(out_dir / slug / "mask_label.bin.gz", label)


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
                       canyon_area_ha: float | None = None, zone_block_cells: int = 0, *,
                       limiting: np.ndarray, classes: np.ndarray) -> None:
    """<crop>/<slug>.bin.gz (uint8 scores, 255 = none), <crop>/<slug>.limiting.bin.gz (uint8 scoring.CRITERION_CODES
    code of the lowest rating, 0 = none or no index), <crop>/<slug>.class.bin.gz (uint8 FAO class from
    scoring.fao_class: 1 S1, 2 S2, 3 S3, 4 N, 0 no data) and <crop>/<slug>.json (grid info, zones, summary).

    The class file lets the browser draw and label zones exactly as the build found them: a zone cell is S1 or S2 by
    the worst factor, which the score file alone cannot tell. `zones` are the zones that pass the minimum size;
    s1/s2/s3_area_ha count every cell of that class, also those in smaller zones, and assume the caller already set
    `score` to NaN outside the municipality. canyon_area_ha (from write_canyon) is the land marked "nepristupačno";
    None when no canyon layer was built."""
    height, width = score.shape
    write_bin(out_dir / crop_id / f"{slug}.bin.gz", score)
    known = ~np.isnan(score)
    _write_uint8(out_dir / crop_id / f"{slug}.limiting.bin.gz", np.where(known, limiting, 0))
    cls = np.where(known, classes, 0).astype("uint8")
    _write_uint8(out_dir / crop_id / f"{slug}.class.bin.gz", cls)
    best = zones[0] if zones else None
    ha = cell_m * cell_m / 10000
    _dump(out_dir / crop_id / f"{slug}.json", {
        "crop": crop_id, "municipality": slug, "crs": layers.CRS,
        "x0": transform.c, "y1": transform.f, "cell_m": cell_m, "width": width, "height": height,
        "zone_block_cells": zone_block_cells,
        "summary": {
            "zone_count": len(zones),
            "zone_count_s1": sum(z.get("class") == "S1" for z in zones),
            "zone_count_s2": sum(z.get("class") == "S2" for z in zones),
            "s1_area_ha": round(int(np.count_nonzero(cls == 1)) * ha, 2),
            "s2_area_ha": round(int(np.count_nonzero(cls == 2)) * ha, 2),
            "s3_area_ha": round(int(np.count_nonzero(cls == 3)) * ha, 2),
            "best_area_ha": round(best["area_m2"] / 10000, 1) if best else None,
            "best_score": best["mean_score"] if best else None,
            "canyon_area_ha": None if canyon_area_ha is None else round(canyon_area_ha, 2),
        },
        "nearest_with_zones": None,
        "nearest_zone_km": None,
        "zones": zones[:MAX_ZONES_IN_JSON],
    })


def update_nearest(out_dir: Path, crop_id: str, nearest: dict[str, tuple[str | None, float | None]],
                   kind: str | None = None) -> None:
    """nearest: slug -> (municipality with the closest zone, km from this municipality's border to that zone).
    kind: class of the target zones ("S1", or "S2" when no municipality has an S1 zone); written as nearest_kind,
    None where there is no nearest."""
    for slug, (other, km) in nearest.items():
        path = out_dir / crop_id / f"{slug}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data["nearest_with_zones"] = other
        data["nearest_zone_km"] = km
        data["nearest_kind"] = kind if other is not None else None
        # true only when no opština has a zone of this crop (then "nijedna opština" may be said)
        data["no_zones_anywhere"] = all(o is None for o, _ in nearest.values()) and not data["zones"]
        _dump(path, data)


# Plain farmer words (Bosnian, ijekavica, lower case) for each limiting code, read in the zone popup after
# "Najviše ograničava:". Every criterion of scoring.CRITERIA needs one (test); "forest" is FOREST_CODE.
CRITERION_LABELS_BS: dict[str, str] = {
    "cold": "zimske temperature",
    "abs_min": "najjači zimski mraz",
    "warmth": "temperatura u sezoni rasta",
    "gdd": "toplota tokom sezone",
    "frost": "kasni proljećni mraz",
    "chill": "zimsko hlađenje",
    "precip": "godišnje padavine",
    "precip_season": "padavine od aprila do oktobra",
    "precip_sep": "kiša u septembru",
    "humidity": "vlažnost vazduha",
    "slope": "nagib terena",
    "elevation": "nadmorska visina",
    "aspect": "okrenutost prema suncu",
    "rock": "goli kamen",
    "leptosol": "plitko, kamenito zemljište",
    "ph": "kiselost zemljišta",
    "chill_hours": "sati zimske hladnoće",
    "summer": "ljetne temperature",
    "forest": "šuma, potrebno krčenje",
}


def criteria_index() -> list[dict]:
    """[{code, id, label_bs}] in code order: every non-zero code a <crop>/<slug>.limiting.bin.gz cell can hold
    (scoring.CRITERION_CODES plus FOREST_CODE "forest"), so the browser can name the limiting factor."""
    pairs = sorted([*CRITERION_CODES.items(), ("forest", FOREST_CODE)], key=lambda kv: kv[1])
    return [{"code": code, "id": cid, "label_bs": CRITERION_LABELS_BS[cid]} for cid, code in pairs]


def write_index(out_dir: Path, config: dict) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    _dump(out_dir / "index.json", {
        "status": config["status"],
        "crops": [{"id": k, "label": v["label"], "region": v["region"]}
                  for k, v in config["crops"].items() if v.get("status") != "uskoro"],
        # shown in the crop grid as "uskoro"; no data is built for them (owner decision 2026-11-19)
        "coming_soon": [{"id": k, "label": v["label"]}
                        for k, v in config["crops"].items() if v.get("status") == "uskoro"],
        "municipalities": [{"slug": s, "name": n} for s, n in sorted(layers.municipality_slugs().items())],
        "criteria": criteria_index(),
    })


def update_index_criteria(out_dir: Path) -> None:
    """Rewrite only `criteria` in an existing index.json (and drop the v1 "basis" field), leaving the grids alone."""
    path = out_dir / "index.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    for c in data.get("crops", []) + data.get("coming_soon", []):
        c.pop("basis", None)
    data["criteria"] = criteria_index()
    _dump(path, data)

"""All crops at one spot: <slug>/all.bin.gz holds the seven scores of every cell, so the web app can
rank the crops for the place a person taps without loading seven files."""
import gzip
import json
from pathlib import Path
from typing import Sequence

import numpy as np

from geosavjet import outputs


def stack_scores(scores: Sequence[np.ndarray]) -> np.ndarray:
    """uint8 array (height, width, n_crops); 255 = no data. Same encoding as write_bin.
    A canyon cell is NaN for every crop, so it is 255 in every layer."""
    if not scores:
        raise ValueError("no crop layers")
    shape = scores[0].shape
    if any(s.shape != shape for s in scores):
        raise ValueError("crop layers differ in shape")
    return np.stack([outputs.encode_scores(s) for s in scores], axis=-1)


def write_all(slug: str, crop_ids: Sequence[str], scores: Sequence[np.ndarray], out_dir: Path) -> None:
    """<slug>/all.bin.gz (gzip, uint8, row-major, crops fastest) and <slug>/all.json {crops, width, height}."""
    if len(crop_ids) != len(scores):
        raise ValueError("one score grid per crop is needed")
    grid = stack_scores(scores)
    height, width, _ = grid.shape
    folder = out_dir / slug
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "all.bin.gz").write_bytes(gzip.compress(grid.tobytes(), compresslevel=9, mtime=0))
    outputs._dump(folder / "all.json", {"crops": list(crop_ids), "width": width, "height": height})


def read_all(out_dir: Path, slug: str) -> np.ndarray:
    """The (height, width, n_crops) uint8 array written by write_all."""
    meta = json.loads((out_dir / slug / "all.json").read_text(encoding="utf-8"))
    raw = np.frombuffer(gzip.decompress((out_dir / slug / "all.bin.gz").read_bytes()), dtype="uint8")
    return raw.reshape(meta["height"], meta["width"], len(meta["crops"]))


def rank_at(values: Sequence[int], crop_order: Sequence[str]) -> list[tuple[str, int]]:
    """(crop, score) best first for one cell, skipping 255 (no data). Ties keep crop order."""
    if len(values) != len(crop_order):
        raise ValueError("one value per crop is needed")
    pairs = [(crop, int(v)) for crop, v in zip(crop_order, values) if int(v) != outputs.NODATA]
    return sorted(pairs, key=lambda p: -p[1])  # sorted() is stable

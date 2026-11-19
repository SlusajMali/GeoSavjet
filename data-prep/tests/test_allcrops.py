import gzip
import json
import os
from pathlib import Path

import numpy as np
import pytest
from pyproj import Transformer

from geosavjet import allcrops, outputs

CROPS = ["vinova_loza", "maslina", "jabuka"]


def test_all_roundtrip(tmp_path):
    h, w = 4, 5
    rng = np.random.default_rng(1)
    scores = [rng.uniform(0, 100, (h, w)).astype("float32") for _ in CROPS]
    scores[0][0, 0] = np.nan  # outside the municipality / sea
    for s in scores:  # a canyon cell is NaN for every crop
        s[3, 4] = np.nan
    allcrops.write_all("bar", CROPS, scores, tmp_path)

    meta = json.loads((tmp_path / "bar" / "all.json").read_text(encoding="utf-8"))
    assert meta == {"crops": CROPS, "width": w, "height": h}
    grid = allcrops.read_all(tmp_path, "bar")
    assert grid.shape == (h, w, len(CROPS)) and grid.dtype == np.uint8
    # same encoding as the single-crop .bin files, layer by layer
    for i, s in enumerate(scores):
        outputs.write_bin(tmp_path / f"{CROPS[i]}.bin.gz", s)
        assert np.array_equal(grid[:, :, i], outputs.read_bin(tmp_path / f"{CROPS[i]}.bin.gz", w, h))
    assert grid[0, 0, 0] == outputs.NODATA and grid[0, 0, 1] != outputs.NODATA
    assert list(grid[3, 4]) == [255, 255, 255]  # canyon cell: no score for any crop
    raw = np.frombuffer(gzip.decompress((tmp_path / "bar" / "all.bin.gz").read_bytes()), dtype="uint8")
    assert raw.size == h * w * len(CROPS)  # crops are the fastest-changing axis: ready to index at one cell
    assert list(raw[(1 * w + 2) * len(CROPS):(1 * w + 2) * len(CROPS) + 3]) == list(grid[1, 2])


def test_write_all_rejects_mismatched_grids(tmp_path):
    with pytest.raises(ValueError):
        allcrops.write_all("bar", CROPS[:2], [np.zeros((2, 2)), np.zeros((2, 3))], tmp_path)
    with pytest.raises(ValueError):
        allcrops.write_all("bar", CROPS, [np.zeros((2, 2))], tmp_path)


def test_rank_at_orders_best_first_and_skips_nodata():
    assert allcrops.rank_at([40, 255, 90], CROPS) == [("jabuka", 90), ("vinova_loza", 40)]
    assert allcrops.rank_at([255, 255, 255], CROPS) == []  # canyon, sea or outside the municipality
    assert allcrops.rank_at([0, 7, 0], CROPS) == [("maslina", 7), ("vinova_loza", 0), ("jabuka", 0)]  # ties keep crop order
    with pytest.raises(ValueError):
        allcrops.rank_at([1, 2], CROPS)


# ---- slow: real place -------------------------------------------------------------------------------
# GEOSAVJET_SUIT points the slow test at another built folder (the v2 rebuild); default is the old build
SUIT = Path(os.environ.get("GEOSAVJET_SUIT")
            or Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "suitability")
_TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:32634", always_xy=True)


def all_values_at(lon: float, lat: float):
    """(crop order, 7 scores) at a place from the built folder. Uses <slug>/all.bin.gz when the build has it,
    otherwise stacks the per-crop .bin files of the same build (the old folder has no all.bin.gz until the rebuild)."""
    index = json.loads((SUIT / "index.json").read_text(encoding="utf-8"))
    order = [c["id"] for c in index["crops"]]
    x, y = _TO_UTM.transform(lon, lat)
    for m in index["municipalities"]:
        if not (SUIT / order[0] / f"{m['slug']}.json").exists():
            continue  # partial build
        d = json.loads((SUIT / order[0] / f"{m['slug']}.json").read_text(encoding="utf-8"))
        col, row = int((x - d["x0"]) / d["cell_m"]), int((d["y1"] - y) / d["cell_m"])
        if not (0 <= col < d["width"] and 0 <= row < d["height"]):
            continue
        if (SUIT / m["slug"] / "all.bin.gz").exists():
            grid = allcrops.read_all(SUIT, m["slug"])
        else:
            layers = []
            for crop in order:
                g = outputs.read_bin(SUIT / crop / f"{m['slug']}.bin.gz", d["width"], d["height"]).astype("float32")
                g[g == outputs.NODATA] = np.nan
                layers.append(g)
            grid = allcrops.stack_scores(layers)
        values = [int(v) for v in grid[row, col]]
        if any(v != outputs.NODATA for v in values):
            return order, values
    return order, [outputs.NODATA] * len(order)


@pytest.mark.slow
@pytest.mark.skipif(not (SUIT / "index.json").exists(), reason="suitability files not built")
def test_cemovsko_polje_ranks_vine_above_apple():  # Podgorica plain, about 45 m: vine yes, apple no
    order, values = all_values_at(19.28, 42.33)
    ranked = [crop for crop, _ in allcrops.rank_at(values, order)]
    assert ranked.index("vinova_loza") < ranked.index("jabuka")
    # a warm lowland crop leads, not an apple/pear; checked among the 7 validated crops, because the 7 FAO ECOCROP
    # crops (since 2026-11-19) miss elevation, humidity and aspect, so they often score higher where all is warm
    validated = [c for c in ranked if c in ("vinova_loza", "maslina", "jabuka", "sljiva", "kruska", "dunja", "breskva")]
    assert validated[0] in ("vinova_loza", "maslina", "breskva")
    assert ranked[0] not in ("jabuka", "sljiva", "kruska", "dunja")

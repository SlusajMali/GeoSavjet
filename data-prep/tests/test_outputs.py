import json

import numpy as np
from rasterio.transform import from_origin

from geosavjet import outputs
from geosavjet.config import load_config

T = from_origin(365000.0, 4750000.0, 20, 20)


def sample_zone(cells=30, score=80.0):
    return {"id": 1, "cells": cells, "area_m2": cells * 400, "mean_score": score, "max_score": 90.0}


def test_bin_roundtrip_nan_is_255(tmp_path):
    score = np.array([[0.0, 49.6], [100.0, np.nan]], dtype="float32")
    path = tmp_path / "x.bin.gz"
    outputs.write_bin(path, score)
    back = outputs.read_bin(path, width=2, height=2)
    assert back.tolist() == [[0, 50], [100, 255]]


def test_json_has_summary_fields(tmp_path):
    score = np.full((4, 5), 70.0, dtype="float32")
    outputs.write_municipality("maslina", "bar", score, [sample_zone(30, 80.0), sample_zone(10, 65.0)], T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "bar.json").read_text(encoding="utf-8"))
    assert (data["width"], data["height"], data["cell_m"]) == (5, 4, 20)
    assert (data["x0"], data["y1"]) == (365000.0, 4750000.0)
    assert data["summary"] == {"zone_count": 2, "best_area_ha": 1.2, "best_score": 80.0}
    import gzip
    raw = gzip.decompress((tmp_path / "maslina" / "bar.bin.gz").read_bytes())
    assert len(raw) == 20 and set(raw) == {70}


def test_empty_zone_list_summary(tmp_path):
    outputs.write_municipality("maslina", "zabljak", np.zeros((2, 2), "float32"), [], T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "zabljak.json").read_text(encoding="utf-8"))
    assert data["summary"] == {"zone_count": 0, "best_area_ha": None, "best_score": None}


def test_update_nearest_rewrites_field(tmp_path):
    outputs.write_municipality("maslina", "zabljak", np.zeros((2, 2), "float32"), [], T, tmp_path)
    outputs.update_nearest(tmp_path, "maslina", {"zabljak": "bar"})
    data = json.loads((tmp_path / "maslina" / "zabljak.json").read_text(encoding="utf-8"))
    assert data["nearest_with_zones"] == "bar"


def test_index_lists_seven_crops_23_municipalities(tmp_path):
    outputs.write_index(tmp_path, load_config())
    idx = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert len(idx["crops"]) == 7 and len(idx["municipalities"]) == 23
    assert idx["crops"][0].keys() >= {"id", "label", "region"}
    assert idx["status"] == "privremene težine, čeka potvrdu agronoma"

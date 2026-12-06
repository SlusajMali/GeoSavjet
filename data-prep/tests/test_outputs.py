import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from rasterio.transform import from_origin

from geosavjet import outputs
from geosavjet.config import load_config
from geosavjet.zones import find_zones

T = from_origin(365000.0, 4750000.0, 20, 20)
BUILD_SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "03_build_suitability.py"


def sample_zone(cells=30, score=80.0):
    return {"id": 1, "cells": cells, "area_m2": cells * 400, "mean_score": score, "max_score": 90.0}


def big_zone_and_tiny_ones():
    """One 50-cell zone (2 ha), 25 single good cells that touch nothing (1 ha), and cells that are not good."""
    score = np.zeros((30, 30), dtype="float32")
    score[1:6, 1:11] = 80.0  # 5 x 10 = 50 cells
    score[15:25:2, 15:25:2] = 80.0  # 5 x 5 = 25 isolated cells
    score[27:29, 1:10] = 59.4  # just under the good threshold (rounds to 59 in the file)
    score[27:29, 12:20] = np.nan  # no data
    return score


def zones_of(score, min_area_m2):
    ones = np.ones(score.shape)
    return find_zones(score, {"elevation": ones}, ones * 10, ones * 20690.0, np.ones(score.shape, bool), T,
                      min_area_m2=min_area_m2)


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
    assert data["summary"] == {"zone_count": 2, "good_area_ha": 0.8, "best_area_ha": 1.2, "best_score": 80.0,
                               "canyon_area_ha": None, "less_suitable_area_ha": 0.0}
    import gzip
    raw = gzip.decompress((tmp_path / "maslina" / "bar.bin.gz").read_bytes())
    assert len(raw) == 20 and set(raw) == {70}


def test_empty_zone_list_summary(tmp_path):
    outputs.write_municipality("maslina", "zabljak", np.zeros((2, 2), "float32"), [], T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "zabljak.json").read_text(encoding="utf-8"))
    assert data["summary"] == {"zone_count": 0, "good_area_ha": 0.0, "best_area_ha": None, "best_score": None, "canyon_area_ha": None, "less_suitable_area_ha": 0.0}


def test_summary_counts_only_listed_zones(tmp_path):
    score = big_zone_and_tiny_ones()
    outputs.write_municipality("maslina", "bar", score, zones_of(score, min_area_m2=2000), T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "bar.json").read_text(encoding="utf-8"))
    assert data["summary"]["zone_count"] == 1  # not 26: the 25 single cells are 400 m2 each
    assert len(data["zones"]) == 1
    assert data["summary"]["best_area_ha"] == 2.0


def test_summary_reports_total_good_area_ha_including_tiny_zones(tmp_path):
    score = big_zone_and_tiny_ones()
    outputs.write_municipality("maslina", "bar", score, zones_of(score, min_area_m2=2000), T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "bar.json").read_text(encoding="utf-8"))
    # 50 + 25 good cells x 400 m2 = 3 ha; the 59.9 cells and the no-data cells do not count
    assert data["summary"]["good_area_ha"] == 3.0


def test_municipality_with_good_cells_but_only_tiny_zones(tmp_path):
    score = np.zeros((10, 10), dtype="float32")
    score[1, 1] = score[3, 3] = score[5, 5] = 80.0  # 3 single good cells = 1200 m2, no zone passes 2000 m2
    outputs.write_municipality("maslina", "bar", score, zones_of(score, min_area_m2=2000), T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "bar.json").read_text(encoding="utf-8"))
    assert data["zones"] == []
    assert data["summary"] == {"zone_count": 0, "good_area_ha": 0.12, "best_area_ha": None, "best_score": None, "canyon_area_ha": None, "less_suitable_area_ha": 0.0}


def test_zone_count_is_not_capped_by_the_json_list(tmp_path):
    zones = [sample_zone(10, 70.0) for _ in range(outputs.MAX_ZONES_IN_JSON + 20)]
    outputs.write_municipality("maslina", "bar", np.zeros((2, 2), "float32"), zones, T, tmp_path)
    data = json.loads((tmp_path / "maslina" / "bar.json").read_text(encoding="utf-8"))
    assert data["summary"]["zone_count"] == outputs.MAX_ZONES_IN_JSON + 20
    assert len(data["zones"]) == outputs.MAX_ZONES_IN_JSON


def test_check_output_folder_accepts_missing_and_empty(tmp_path):
    outputs.check_output_folder(tmp_path / "does-not-exist-yet")
    (tmp_path / "empty").mkdir()
    outputs.check_output_folder(tmp_path / "empty")


def test_check_output_folder_refuses_non_empty_folder_and_files(tmp_path):
    (tmp_path / "full").mkdir()
    (tmp_path / "full" / "index.json").write_text("{}", encoding="utf-8")
    with pytest.raises(FileExistsError, match="not empty") as err:
        outputs.check_output_folder(tmp_path / "full")
    # a folder left by an interrupted build is never removed by the script, Vasilije decides about it
    assert "interrupted" in str(err.value) and "Vasilije" in str(err.value) and "--out" in str(err.value)
    (tmp_path / "a-file").write_text("x", encoding="utf-8")
    with pytest.raises(FileExistsError):
        outputs.check_output_folder(tmp_path / "a-file")


def test_build_refuses_a_non_empty_output_folder(tmp_path):
    out = tmp_path / "suitability-v2"
    out.mkdir()
    (out / "keep.txt").write_text("do not touch", encoding="utf-8")
    # narrow arguments: if the guard were missing this would start a real (small) build into tmp_path, not a full one
    run = subprocess.run([sys.executable, str(BUILD_SCRIPT), "--out", str(out),
                          "--crop", "maslina", "--municipality", "bar", "--no-overview"],
                         capture_output=True, text=True, timeout=300)
    assert run.returncode != 0
    assert "not empty" in run.stderr and str(out) in run.stderr
    assert [p.name for p in out.iterdir()] == ["keep.txt"]
    assert (out / "keep.txt").read_text(encoding="utf-8") == "do not touch"


def test_build_help_has_no_force_flag_and_explains_relative_out():
    run = subprocess.run([sys.executable, str(BUILD_SCRIPT), "--help"], capture_output=True, text=True, timeout=300)
    assert run.returncode == 0
    assert "--force" not in run.stdout  # a build never rewrites an earlier one, so there is nothing to force
    assert "working directory" in " ".join(run.stdout.split())  # --out help text is wrapped over lines


def test_update_nearest_rewrites_field(tmp_path):
    outputs.write_municipality("maslina", "zabljak", np.zeros((2, 2), "float32"), [], T, tmp_path)
    outputs.update_nearest(tmp_path, "maslina", {"zabljak": ("bar", 41.3)})
    data = json.loads((tmp_path / "maslina" / "zabljak.json").read_text(encoding="utf-8"))
    assert data["nearest_with_zones"] == "bar"
    assert data["nearest_zone_km"] == 41.3
    assert data["no_zones_anywhere"] is False
    outputs.update_nearest(tmp_path, "maslina", {"zabljak": (None, None)})
    data = json.loads((tmp_path / "maslina" / "zabljak.json").read_text(encoding="utf-8"))
    assert data["no_zones_anywhere"] is True


def test_frost_cap_file_holds_the_share_only_where_the_cap_lowered_the_score(tmp_path):
    share = np.array([[0.62, 0.62], [0.2, np.nan]], dtype="float32")
    capped = np.array([[True, False], [False, False]])
    outputs.write_frost_cap("breskva", "kolasin", share, capped, tmp_path)
    back = outputs.read_bin(tmp_path / "breskva" / "kolasin.frost.bin.gz", width=2, height=2)
    assert back.tolist() == [[62, 0], [0, 0]]


def test_index_lists_12_crops_kajsija_and_lijeska_coming_soon_25_municipalities(tmp_path):
    outputs.write_index(tmp_path, load_config())
    idx = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert len(idx["crops"]) == 12 and len(idx["municipalities"]) == 25
    # kajsija and lijeska are hidden again (owner decision 2026-11-26); the other 5 FAO ECOCROP crops stay selectable
    assert [c["id"] for c in idx["coming_soon"]] == ["kajsija", "lijeska"]
    assert sum(c.get("basis") == "ecocrop" for c in idx["crops"]) == 5
    assert not any("late_frost_cap" in c for c in idx["crops"])  # dropped 2026-12-06, per-crop frost blocks instead
    assert {"slug": "zeta", "name": "Zeta"} in idx["municipalities"]
    assert idx["crops"][0].keys() >= {"id", "label", "region"}
    assert idx["status"] == "privremene težine, čeka potvrdu agronoma"


def test_canyon_file_is_0_open_1_canyon_255_no_data(tmp_path):
    canyon = np.array([[0.0, 1.0, 1.0], [np.nan, 0.0, 1.0]], dtype="float32")
    inside = np.array([[True, True, True], [True, True, False]])
    area = outputs.write_canyon("kolasin", canyon, inside, tmp_path)
    back = outputs.read_bin(tmp_path / "kolasin" / "canyon.bin.gz", width=3, height=2)
    assert back.tolist() == [[0, 1, 1], [255, 0, 255]]  # outside the municipality is no data too
    assert area == pytest.approx(2 * 400 / 10000)


def test_summary_reports_canyon_area(tmp_path):
    outputs.write_municipality("maslina", "kolasin", np.zeros((2, 2), "float32"), [], T, tmp_path,
                               canyon_area_ha=12.345)
    data = json.loads((tmp_path / "maslina" / "kolasin.json").read_text(encoding="utf-8"))
    assert data["summary"]["canyon_area_ha"] == 12.35

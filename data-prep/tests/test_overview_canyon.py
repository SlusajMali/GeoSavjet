"""build_overview (scripts/03_build_suitability.py) leaves canyon cells and mask v2 cells (13 of 25 cells of 20 m)
of the 100 m overview without a score."""
import importlib.util
from pathlib import Path

import numpy as np
from affine import Affine

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "03_build_suitability.py"


def _load_script():
    spec = importlib.util.spec_from_file_location("build_suitability", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run_overview(tmp_path, monkeypatch, canyon=None, masked=None, cfg_extra=None):
    mod = _load_script()
    shape = (4, 6)
    transform = Affine(100, 0, 500000, 0, -100, 4700000)
    stack = {"elevation": np.full(shape, 100.0, dtype="float32")}
    canyon = np.zeros(shape, dtype=bool) if canyon is None else canyon
    masked = np.zeros(shape, dtype=bool) if masked is None else masked
    seen = {}
    monkeypatch.setattr(mod.layers, "load_stack", lambda *a, **k: (stack, transform))
    monkeypatch.setattr(mod.layers, "municipality_masks", lambda s, t: {"x": np.ones(shape, dtype=bool)})
    monkeypatch.setattr(mod.layers, "overview_canyon", lambda cfg: seen.setdefault("cfg", cfg) is not None and canyon)
    monkeypatch.setattr(mod.layers, "overview_mask", lambda: masked)
    monkeypatch.setattr(mod, "check_layers", lambda *a, **k: None)
    monkeypatch.setattr(mod.scoring, "score_cells_v2",
                        lambda st, crop, crop_id=None: (np.full(shape, 80.0, dtype="float32"), {}, np.zeros(shape, "uint8")))
    written = {}
    monkeypatch.setattr(mod.outputs, "write_bin", lambda path, score: written.update({path.name: score.copy()}))
    monkeypatch.setattr(mod.outputs, "_dump", lambda path, data: None)
    cfg = {"crops": {"maslina": {**(cfg_extra or {})}}, "canyon": {"marker": 1}}
    mod.build_overview(cfg, ["maslina"], tmp_path)
    return seen, written["maslina.bin.gz"]


def test_overview_gives_no_score_to_canyon_cells(tmp_path, monkeypatch):
    canyon = np.zeros((4, 6), dtype=bool)
    canyon[1, 2] = canyon[3, 5] = True
    seen, score = run_overview(tmp_path, monkeypatch, canyon=canyon)
    assert seen["cfg"] == {"marker": 1}  # the canyon section of the config is what decides
    assert np.isnan(score[canyon]).all()
    assert (score[~canyon] == 80.0).all()


def test_overview_gives_no_score_to_mask_v2_cells(tmp_path, monkeypatch):
    masked = np.zeros((4, 6), dtype=bool)
    masked[0, 0] = masked[2, 4] = True
    _, score = run_overview(tmp_path, monkeypatch, masked=masked)
    assert np.isnan(score[masked]).all()
    assert (score[~masked] == 80.0).all()


def test_overview_excluded_municipality_is_0_but_masked_cells_stay_empty(tmp_path, monkeypatch):
    masked = np.zeros((4, 6), dtype=bool)
    masked[1, 1] = True
    _, score = run_overview(tmp_path, monkeypatch, masked=masked, cfg_extra={"exclude_municipalities": ["x"]})
    assert np.isnan(score[1, 1])
    assert (score[~masked] == 0.0).all()

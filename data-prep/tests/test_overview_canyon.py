"""build_overview (scripts/03_build_suitability.py) leaves canyon cells of the 100 m overview without a score."""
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


def test_overview_gives_no_score_to_canyon_cells(tmp_path, monkeypatch):
    mod = _load_script()
    shape = (4, 6)
    transform = Affine(100, 0, 500000, 0, -100, 4700000)
    stack = {"elevation": np.full(shape, 100.0, dtype="float32")}
    canyon = np.zeros(shape, dtype=bool)
    canyon[1, 2] = canyon[3, 5] = True
    seen = {}
    monkeypatch.setattr(mod.layers, "load_stack", lambda *a, **k: (stack, transform))
    monkeypatch.setattr(mod.layers, "municipality_masks", lambda s, t: {"x": np.ones(shape, dtype=bool)})
    monkeypatch.setattr(mod.layers, "overview_canyon", lambda cfg: seen.setdefault("cfg", cfg) and canyon)
    monkeypatch.setattr(mod, "score_cells", lambda st, crop, w: (np.full(shape, 80.0, dtype="float32"), {}))
    written = {}
    monkeypatch.setattr(mod.outputs, "write_bin", lambda path, score: written.update({path.name: score.copy()}))
    monkeypatch.setattr(mod.outputs, "_dump", lambda path, data: None)
    cfg = {"crops": {"maslina": {}}, "weights": {}, "canyon": {"marker": 1}}

    mod.build_overview(cfg, ["maslina"], tmp_path)

    assert seen["cfg"] == {"marker": 1}  # the canyon section of the config is what decides
    score = written["maslina.bin.gz"]
    assert np.isnan(score[canyon]).all()
    assert (score[~canyon] == 80.0).all()

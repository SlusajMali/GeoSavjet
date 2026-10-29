import copy

import pytest

from geosavjet.config import load_config

CROPS = {"vinova_loza", "maslina", "jabuka", "sljiva", "kruska", "dunja", "breskva"}


def test_loads_seven_crops():
    assert set(load_config()["crops"]) == CROPS


def test_every_crop_has_climate_ranges():
    for crop_id, crop in load_config()["crops"].items():
        for key in ("tmin_coldest", "tmean_growing", "precip_annual", "rh_growing"):
            assert key in crop, f"{crop_id} lacks {key}"


def test_weights_sum_to_one():
    assert abs(sum(load_config()["weights"].values()) - 1.0) < 1e-9


def test_rejects_ideal_outside_ok(tmp_path):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    bad = copy.deepcopy(cfg)
    bad["crops"]["maslina"]["elevation"] = {"ideal": [0, 900], "ok": [0, 700]}
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


def test_rejects_unknown_weight_key(tmp_path):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["weights"]["rainfall"] = 0.0
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)

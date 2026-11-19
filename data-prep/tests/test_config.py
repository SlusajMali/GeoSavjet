import copy

import pytest

from geosavjet.config import load_config

CROPS = {"vinova_loza", "maslina", "jabuka", "sljiva", "kruska", "dunja", "breskva"}
# added 2026-11-18 from FAO ECOCROP global ranges; not validated in Montenegro (no OSM plantations of them)
ECOCROP = {"tresnja", "kajsija", "orah", "lijeska", "smokva", "nar", "mandarina"}


def test_loads_seven_crops_plus_the_seven_ecocrop_crops():
    assert set(load_config()["crops"]) == CROPS | ECOCROP


def test_every_crop_has_climate_ranges():
    for crop_id, crop in load_config()["crops"].items():
        keys = ("tmin_coldest", "tmean_growing", "precip_annual", "rh_growing") if crop_id in CROPS else ("tmean_growing", "precip_annual")
        for key in keys:
            assert key in crop, f"{crop_id} lacks {key}"


def test_ecocrop_crops_are_marked_and_invent_no_humidity():
    # elevation ranges came in 2026-11-19 (procjena, docs/research/2026-11-19-new-crops-thresholds.md)
    for crop_id, crop in load_config()["crops"].items():
        assert (crop.get("basis") == "ecocrop") == (crop_id in ECOCROP), crop_id
        if crop_id in ECOCROP:
            assert not {"rh_growing", "tmin_coldest"} & set(crop), crop_id
            assert "elevation" in crop, crop_id


def test_weights_sum_to_one():
    assert abs(sum(load_config()["weights"].values()) - 1.0) < 1e-9


def test_min_zone_m2_is_in_config_and_at_least_one_cell():
    min_zone = load_config()["min_zone_m2"]
    assert isinstance(min_zone, int) and min_zone >= 400  # a cell is 20 m x 20 m = 400 m2


@pytest.mark.parametrize("bad", [399, 0, -2000, 2000.5, "2000", True, None])
def test_rejects_bad_min_zone_m2(tmp_path, bad):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["min_zone_m2"] = bad
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


def test_rejects_missing_min_zone_m2(tmp_path):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    del cfg["min_zone_m2"]
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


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


def test_canyon_thresholds_are_in_config_and_provisional():
    canyon = load_config()["canyon"]
    assert canyon["status"] == "privremene težine, čeka potvrdu agronoma"
    for key in ("radius_m", "cold_air_depth_m", "sky_view_max", "cold_air_min", "min_area_m2", "water_share_max"):
        assert key in canyon, key


def test_canyon_function_defaults_match_config():
    import inspect

    from geosavjet import terrain_traps as tt

    canyon = load_config()["canyon"]
    assert inspect.signature(tt.cold_air_pool).parameters["full_depth_m"].default == canyon["cold_air_depth_m"]
    assert inspect.signature(tt.sky_view).parameters["radius_cells"].default * 20 == canyon["radius_m"]
    # the water limit has no default in the code: it is read from the config every time
    assert not hasattr(tt, "WATER_SHARE")


@pytest.mark.parametrize("key,bad", [
    ("radius_m", 0), ("radius_m", "1000"), ("radius_m", True), ("cold_air_depth_m", -5),
    ("cold_air_depth_m", None), ("sky_view_max", 0.0), ("sky_view_max", 1.2), ("cold_air_min", 0.0),
    ("cold_air_min", 1.5), ("min_area_m2", -400), ("min_area_m2", 400.5), ("status", "final"),
    ("water_share_max", 0.0), ("water_share_max", 1.5), ("water_share_max", "0.5"), ("water_share_max", None),
    ("water_share_max", True),
])
def test_rejects_bad_canyon_thresholds(tmp_path, key, bad):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg.setdefault("canyon", {})[key] = bad
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


def test_rejects_missing_canyon_section(tmp_path):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg.pop("canyon", None)
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


def test_piva_reservoir_is_in_the_canyon_config():
    (piva,) = load_config()["canyon"]["reservoirs"]
    assert piva == {"name": "Piva", "seed_lon": 18.8335, "seed_lat": 43.2556, "buffer_m": 100, "water_share": 0.5}


def _reservoir(**changes):
    r = {"name": "Piva", "seed_lon": 18.8335, "seed_lat": 43.2556, "buffer_m": 100, "water_share": 0.5}
    r.update(changes)
    return r


@pytest.mark.parametrize("reservoirs", [
    None, "Piva", {"name": "Piva"}, ["Piva"], [{}],
    [_reservoir(name="")], [_reservoir(name=5)],
    [_reservoir(seed_lon=181)], [_reservoir(seed_lon="18.8")], [_reservoir(seed_lon=True)], [_reservoir(seed_lon=None)],
    [_reservoir(seed_lat=-91)], [_reservoir(seed_lat="43.2")],
    [_reservoir(buffer_m=0)], [_reservoir(buffer_m=-100)], [_reservoir(buffer_m="100")], [_reservoir(buffer_m=True)],
    [_reservoir(water_share=0)], [_reservoir(water_share=1)], [_reservoir(water_share="0.5")],
    [_reservoir(water_share=None)],
    [_reservoir(buffer_m=float("nan"))], [_reservoir(buffer_m=float("inf"))], [_reservoir(buffer_m=1000.5)],
    [_reservoir(buffer_m=5000)], [_reservoir(seed_lon=float("nan"))], [_reservoir(seed_lat=float("inf"))],
    [_reservoir(water_share=float("nan"))],
    [_reservoir(), _reservoir(seed_lon=19.0)],             # two reservoirs with the same name
    [_reservoir(), _reservoir(name=" Piva ")],             # same name apart from spaces
    [{**_reservoir(), "colour": "blue"}],                  # unknown key
    [{k: v for k, v in _reservoir().items() if k != "buffer_m"}],
])
def test_rejects_bad_reservoirs(tmp_path, reservoirs):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["canyon"]["reservoirs"] = reservoirs
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


def test_rejects_missing_reservoirs_key(tmp_path):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    del cfg["canyon"]["reservoirs"]
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError):
        load_config(path)


def test_accepts_two_reservoirs_with_different_names_and_the_largest_buffer(tmp_path):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["canyon"]["reservoirs"] = [_reservoir(buffer_m=1000), _reservoir(name="Drugo", seed_lon=19.0)]
    path = tmp_path / "ok.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    assert len(load_config(path)["canyon"]["reservoirs"]) == 2


@pytest.mark.parametrize("key", ["radius_m", "cold_air_depth_m", "sky_view_max", "cold_air_min", "water_share_max"])
@pytest.mark.parametrize("bad", [float("nan"), float("inf")])
def test_rejects_nan_and_inf_in_canyon_thresholds(tmp_path, key, bad):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["canyon"][key] = bad
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")  # json writes NaN / Infinity, which json.loads reads back
    with pytest.raises(ValueError):
        load_config(path)

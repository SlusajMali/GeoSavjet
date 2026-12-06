import pytest

from geosavjet.config import load_config

CROPS = {"vinova_loza", "maslina", "jabuka", "sljiva", "kruska", "dunja", "breskva"}
# added 2026-11-18 from FAO ECOCROP global ranges; not validated in Montenegro (no OSM plantations of them)
ECOCROP = {"tresnja", "kajsija", "orah", "lijeska", "smokva", "nar", "mandarina"}


def test_loads_seven_crops_plus_the_seven_ecocrop_crops():
    assert set(load_config()["crops"]) == CROPS | ECOCROP


def test_every_crop_has_climate_ranges():
    # transition (Task B5): only crops still on the v1 shape; B7 makes "criteria" required and drops this test
    for crop_id, crop in load_config()["crops"].items():
        if "criteria" in crop:
            continue
        keys = ("tmin_coldest", "tmean_growing", "precip_annual", "rh_growing") if crop_id in CROPS else ("tmean_growing", "precip_annual")
        for key in keys:
            assert key in crop, f"{crop_id} lacks {key}"


def test_ecocrop_crops_are_marked_and_invent_no_humidity():
    # elevation ranges came in 2026-11-19 (procjena, docs/research/2026-11-19-new-crops-thresholds.md)
    for crop_id, crop in load_config()["crops"].items():
        if "criteria" in crop:
            continue
        assert (crop.get("basis") == "ecocrop") == (crop_id in ECOCROP), crop_id
        if crop_id in ECOCROP:
            assert not {"rh_growing", "tmin_coldest"} & set(crop), crop_id
            assert "elevation" in crop, crop_id


def test_no_global_weights_any_more():
    assert "weights" not in load_config()


def test_all_14_crops_visible():
    from geosavjet.config import visible_crops

    visible = visible_crops(load_config())
    assert len(visible) == 14 and set(visible) == CROPS | ECOCROP


# ---- config v2: per-crop "criteria" with FAO class limits (plan 2026-12-06 Task B5) ----

def _lim(ideal, s1, s2, s3, n, **extra):
    return {"ideal": ideal, "s1": s1, "s2": s2, "s3": s3, "n": n, "source": "Test et al. 2026, Table 1",
            "mark": "S", **extra}


def _v2_crop(**criteria):
    crit = {
        "slope": _lim([0, 5], [0, 10], [0, 15], [0, 20], [0, 30]),
        "warmth": _lim([16, 20], [15, 21], [14, 22], [13, 23], [12, 24]),
        "rock": {"classes": {"332": 0, "333": 40}, "source": "CORINE 2018, spec 6.2", "mark": "procjena"},
        "aspect": _lim([-1, 0], [-1, 0.2], [-1, 0.4], [-1, 0.6], [-1, 1], above_m=350),
    }
    crit.update(criteria)
    return {"criteria": crit, "source_family": "regional", "kako_znamo": "Granice su iz domaćih studija."}


def _write_with(tmp_path, crop):
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    keep = {k: cfg["crops"]["vinova_loza"][k] for k in ("label", "region", "sun", "frost")}
    cfg["crops"]["vinova_loza"] = {**keep, **crop}
    path = tmp_path / "cfg.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    return path


def test_accepts_a_valid_v2_crop(tmp_path):
    crop = load_config(_write_with(tmp_path, _v2_crop()))["crops"]["vinova_loza"]
    assert set(crop["criteria"]) == {"slope", "warmth", "rock", "aspect"}


@pytest.mark.parametrize("field", ["source", "mark"])
def test_rejects_missing_source(tmp_path, field):
    lim = _lim([0, 5], [0, 10], [0, 15], [0, 20], [0, 30])
    del lim[field]
    with pytest.raises(ValueError, match=field):
        load_config(_write_with(tmp_path, _v2_crop(slope=lim)))


@pytest.mark.parametrize("bad", [{"source": ""}, {"source": "  "}, {"source": 5}, {"mark": "U"}, {"mark": "o"}])
def test_rejects_empty_source_or_bad_mark(tmp_path, bad):
    lim = {**_lim([0, 5], [0, 10], [0, 15], [0, 20], [0, 30]), **bad}
    with pytest.raises(ValueError):
        load_config(_write_with(tmp_path, _v2_crop(slope=lim)))


def test_rejects_missing_source_on_rock_classes(tmp_path):
    with pytest.raises(ValueError, match="source"):
        load_config(_write_with(tmp_path, _v2_crop(rock={"classes": {"332": 0}, "mark": "S"})))


@pytest.mark.parametrize("ranges", [
    ([0, 5], [0, 4], [0, 15], [0, 20], [0, 30]),     # ideal sticks out of s1
    ([0, 5], [0, 10], [0, 9], [0, 20], [0, 30]),     # s1 sticks out of s2
    ([0, 5], [0, 10], [0, 15], [1, 20], [0, 30]),    # s2 sticks out of s3 on the low side
    ([0, 5], [0, 10], [0, 15], [0, 20], [0, 19]),    # s3 sticks out of n
    ([5, 0], [0, 10], [0, 15], [0, 20], [0, 30]),    # lo above hi
    ([0, 5], [0, 10], [0, 15], [0, 20], [0]),        # not a pair
    ([0, 5], [0, 10], [0, "15"], [0, 20], [0, 30]),  # not a number
    ([0, 5], [0, 10], [0, 15], [0, 20], [0, float("inf")]),
])
def test_rejects_non_nested(tmp_path, ranges):
    with pytest.raises(ValueError):
        load_config(_write_with(tmp_path, _v2_crop(slope=_lim(*ranges))))


def test_rejects_missing_class_range(tmp_path):
    lim = _lim([0, 5], [0, 10], [0, 15], [0, 20], [0, 30])
    del lim["s3"]
    with pytest.raises(ValueError, match="s3"):
        load_config(_write_with(tmp_path, _v2_crop(slope=lim)))


def test_rejects_unknown_criterion(tmp_path):
    with pytest.raises(ValueError, match="rainfall"):
        load_config(_write_with(tmp_path, _v2_crop(rainfall=_lim([0, 5], [0, 10], [0, 15], [0, 20], [0, 30]))))


def test_rejects_unknown_key_in_a_limit_block(tmp_path):
    lim = {**_lim([0, 5], [0, 10], [0, 15], [0, 20], [0, 30]), "weight": 0.2}
    with pytest.raises(ValueError, match="weight"):
        load_config(_write_with(tmp_path, _v2_crop(slope=lim)))


@pytest.mark.parametrize("classes", [{}, {"332": 120}, {"332": -1}, {"332": "0"}, "332", None])
def test_rejects_bad_rock_classes(tmp_path, classes):
    with pytest.raises(ValueError):
        load_config(_write_with(tmp_path, _v2_crop(rock={"classes": classes, "source": "CORINE 2018", "mark": "S"})))


@pytest.mark.parametrize("above", ["350", True, float("nan"), None])
def test_rejects_bad_above_m(tmp_path, above):
    lim = _lim([-1, 0], [-1, 0.2], [-1, 0.4], [-1, 0.6], [-1, 1], above_m=above)
    with pytest.raises(ValueError):
        load_config(_write_with(tmp_path, _v2_crop(aspect=lim)))


@pytest.mark.parametrize("change", [{"source_family": "ECOCROP"}, {"source_family": None}, {"kako_znamo": ""},
                                    {"kako_znamo": None}, {"criteria": {}}, {"criteria": []}])
def test_rejects_bad_source_family_or_kako_znamo(tmp_path, change):
    crop = {k: v for k, v in {**_v2_crop(), **change}.items() if v is not None}
    with pytest.raises(ValueError):
        load_config(_write_with(tmp_path, crop))


def test_rejects_more_than_8_rated_slots(tmp_path, monkeypatch):
    # today's CRITERIA allow at most 7 slots (3 terrain + 3 soil + the CI); extra terrain ids make an 8th and 9th
    from geosavjet import scoring

    extra = {f"t{i}": (f"t{i}", "terrain") for i in range(2)}
    monkeypatch.setattr(scoring, "CRITERIA", {**scoring.CRITERIA, **extra})
    full = _v2_crop(elevation=_lim([0, 400], [0, 500], [0, 600], [0, 700], [0, 900]),
                    leptosol=_lim([0, 0.8], [0, 0.85], [0, 0.9], [0, 0.95], [0, 1]),
                    ph=_lim([6, 7], [5.5, 7.5], [5, 8], [4.5, 8.5], [4, 9]))
    load_config(_write_with(tmp_path, full))  # 7 slots
    eight = {**full, "criteria": {**full["criteria"], "t0": _lim([0, 1], [0, 2], [0, 3], [0, 4], [0, 5])}}
    load_config(_write_with(tmp_path, eight))
    nine = {**eight, "criteria": {**eight["criteria"], "t1": _lim([0, 1], [0, 2], [0, 3], [0, 4], [0, 5])}}
    with pytest.raises(ValueError, match="8"):
        load_config(_write_with(tmp_path, nine))


def test_climate_criteria_share_one_slot(tmp_path):
    climate = {cid: _lim([0, 1], [0, 2], [0, 3], [0, 4], [0, 5])
               for cid in ("cold", "gdd", "frost", "chill", "precip", "precip_season", "precip_sep", "humidity")}
    crop = load_config(_write_with(tmp_path, _v2_crop(**climate)))["crops"]["vinova_loza"]
    assert len(crop["criteria"]) == 12  # 9 climate criteria in one CI slot + slope, rock, aspect = 4 slots


def test_rejects_cold_and_abs_min_both(tmp_path):
    # both measure winter cold and both enter the CI: a cold site would be penalised twice (B5 review)
    lim = _lim([-4, 99], [-5, 99], [-7, 99], [-8, 99], [-10, 99])
    load_config(_write_with(tmp_path, _v2_crop(cold=lim)))
    load_config(_write_with(tmp_path, _v2_crop(abs_min=lim)))
    with pytest.raises(ValueError, match="cold"):
        load_config(_write_with(tmp_path, _v2_crop(cold=lim, abs_min=lim)))


def test_no_real_crop_has_cold_and_abs_min_both():
    for crop_id, crop in load_config()["crops"].items():
        assert not {"cold", "abs_min"} <= set(crop.get("criteria", {})), crop_id


def test_rejects_frost_criterion_without_a_frost_block(tmp_path):
    import json

    frost = _lim([0, 0.1], [0, 0.2], [0, 0.4], [0, 0.4], [0, 1.0])
    load_config(_write_with(tmp_path, _v2_crop(frost=frost)))  # the vine frost block is kept by _write_with
    cfg = json.loads(_write_with(tmp_path, _v2_crop(frost=frost)).read_text(encoding="utf-8"))
    del cfg["crops"]["vinova_loza"]["frost"]
    path = tmp_path / "nofrost.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError, match="frost block"):
        load_config(path)
    del cfg["crops"]["vinova_loza"]["criteria"]["frost"]  # no criterion, no block: fine
    path.write_text(json.dumps(cfg), encoding="utf-8")
    load_config(path)


def test_v1_crop_without_criteria_still_loads_during_the_transition(tmp_path):
    # coast and fruit workers convert their crops after the loader lands; B7 makes "criteria" required
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["crops"]["vinova_loza"] = {"label": "Vinova loza", "region": "all", "sun": "south",
                                   "slope": {"ideal": [0, 15], "ok": [0, 25]},
                                   "tmean_growing": {"ideal": [15, 21], "ok": [12, 24]},
                                   "precip_annual": {"ideal": [400, 1200], "ok": [300, 2000]}}
    path = tmp_path / "v1.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    assert "criteria" not in load_config(path)["crops"]["vinova_loza"]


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

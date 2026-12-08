import pytest

from geosavjet.config import load_config

CROPS = {"vinova_loza", "maslina", "jabuka", "sljiva", "kruska", "dunja", "breskva"}
# added 2026-11-18 from FAO ECOCROP global ranges; not validated in Montenegro (no OSM plantations of them)
ECOCROP = {"tresnja", "kajsija", "orah", "lijeska", "smokva", "nar", "mandarina"}


def test_loads_seven_crops_plus_the_seven_ecocrop_crops():
    assert set(load_config()["crops"]) == CROPS | ECOCROP


def test_every_crop_has_criteria_with_a_source():
    for crop_id, crop in load_config()["crops"].items():
        assert crop.get("criteria"), crop_id
        for cid, lim in crop["criteria"].items():
            assert lim["source"].strip() and lim["mark"] in ("O", "S", "procjena"), f"{crop_id}.{cid}"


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


@pytest.mark.parametrize("gate", ["above_m", "below_m"])
@pytest.mark.parametrize("above", ["350", True, float("nan"), None])
def test_rejects_bad_above_m(tmp_path, above, gate):
    lim = _lim([-1, 0], [-1, 0.2], [-1, 0.4], [-1, 0.6], [-1, 1], **{gate: above})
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


def test_rejects_a_crop_without_criteria(tmp_path):
    # Task B7: the v1 shape (ideal/ok ranges) is gone, every crop gives "criteria"
    import json
    from geosavjet.config import CONFIG_PATH

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg["crops"]["vinova_loza"] = {"label": "Vinova loza", "region": "all", "sun": "south",
                                   "slope": {"ideal": [0, 15], "ok": [0, 25]},
                                   "tmean_growing": {"ideal": [15, 21], "ok": [12, 24]},
                                   "precip_annual": {"ideal": [400, 1200], "ok": [300, 2000]}}
    path = tmp_path / "v1.json"
    path.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError, match="criteria"):
        load_config(path)


def test_v1_module_names_are_gone():
    from geosavjet import config

    for name in ("_check_v1", "_check_range", "RANGE_KEYS", "OPTIONAL_RANGE_KEYS", "FROST_KEYS"):
        assert not hasattr(config, name), name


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


def test_accepts_a_floor_and_the_new_heat_and_chill_criteria(tmp_path):
    crop = _v2_crop(
        frost=_lim([0, 0.1], [0, 0.2], [0, 0.4], [0, 0.4], [0, 1.0], floor=40),
        chill_hours=_lim([680, 99999], [680, 99999], [600, 99999], [500, 99999], [400, 99999]),
        summer=_lim([-99, 19.5], [-99, 20], [-99, 21], [-99, 22], [-99, 25.25]),
    )
    crop["criteria"].pop("warmth")
    cfg = load_config(_write_with(tmp_path, crop))
    assert cfg["crops"]["vinova_loza"]["criteria"]["frost"]["floor"] == 40


@pytest.mark.parametrize("floor", [0, 85, 120, "40", None])
def test_rejects_a_floor_outside_0_to_85(tmp_path, floor):
    crop = _v2_crop(frost=_lim([0, 0.1], [0, 0.2], [0, 0.4], [0, 0.4], [0, 1.0], floor=floor))
    with pytest.raises(ValueError, match="floor"):
        load_config(_write_with(tmp_path, crop))


def test_c2_heat_chill_criteria_and_apricot_frost_in_crops_json():
    crops = load_config()["crops"]
    assert {"chill", "warmth"} <= set(crops["jabuka"]["criteria"]) and {"chill", "warmth"} <= set(crops["kruska"]["criteria"])
    assert {"chill", "summer"} <= set(crops["sljiva"]["criteria"])
    for cid in ("tresnja", "kajsija", "breskva"):
        assert "chill" in crops[cid]["criteria"], cid
    for cid in ("dunja", "orah", "lijeska"):
        assert "chill_hours" in crops[cid]["criteria"], cid
    assert crops["jabuka"]["criteria"]["warmth"]["s1"][1] == 19.5  # Krpina 2004: vegetation mean 14.5-19.5 C
    assert crops["lijeska"]["criteria"]["chill_hours"]["s1"][0] == 680  # Di Lena et al. 2022
    assert crops["kajsija"]["frost"]["start"] == [3, 4] and crops["kajsija"]["frost"]["start"] != crops["breskva"]["frost"]["start"]
    for c in crops.values():
        for cid in ("chill", "chill_hours", "warmth", "summer"):
            if cid in c["criteria"]:
                assert c["criteria"][cid]["mark"] in ("S", "procjena") and c["criteria"][cid]["source"].strip(), cid


def test_d1_floors_raised_for_northern_fruit_and_apricot():
    """Owner 2026-12-07 (d1-calib): frost alone lowers plum and apricot at most to S2 (floor 60), plum summer heat at
    most to S3 (floor 40), and their chill has no floor; frost, chill and summer heat alone lower the other northern
    fruit at most to S2 (floor 60). No source says these factors kill the tree."""
    crops = load_config()["crops"]
    assert crops["sljiva"]["criteria"]["frost"]["floor"] == 60
    # owner 2026-12-07 later: tighten halfway, hot lowland summers may lower plum to S3 again
    assert crops["sljiva"]["criteria"]["summer"]["floor"] == 40
    assert crops["sljiva"]["criteria"]["frost"]["s1"][1] == 0.5
    assert crops["kajsija"]["criteria"]["frost"]["floor"] == 60
    for cid in ("jabuka", "kruska", "dunja", "tresnja", "orah", "lijeska"):
        crit = crops[cid]["criteria"]
        for k in ("frost", "chill", "chill_hours", "warmth", "summer"):
            if k in crit:
                assert crit[k].get("floor") == 60, f"{cid}.{k}"


def test_d1_plum_summer_s1_edge_at_least_22_c():
    """Owner 2026-12-07: plums grow well in the north; the Pozegaca quality band (S1 <= 20 C) is widened to >= 22 C."""
    summer = load_config()["crops"]["sljiva"]["criteria"]["summer"]
    assert summer["s1"][1] >= 22
    assert "kalibrisano na zasadima (vlasnik 2026-12-07)" in summer["note"]


def test_d1_kill_limits_untouched():
    """Calibration moves quality and yield edges only: olive, fig, pomegranate and citrus winter cold stay."""
    crops = load_config()["crops"]
    assert crops["maslina"]["criteria"]["abs_min"]["n"][0] == -10
    assert crops["maslina"]["criteria"]["abs_min"]["s3"][0] == -7.5
    assert crops["smokva"]["criteria"]["abs_min"]["n"][0] == -12.0
    assert crops["mandarina"]["criteria"]["abs_min"]["n"][0] == -14.5
    assert crops["nar"]["criteria"]["abs_min"]["n"][0] == -15.0
    for cid in ("maslina", "smokva", "nar", "mandarina"):
        assert "floor" not in crops[cid]["criteria"]["abs_min"], cid

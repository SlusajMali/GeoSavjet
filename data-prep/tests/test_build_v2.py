"""Wiring of scripts/03_build_suitability.py for model v2 (plan 2026-12-06 Task B7), on a small fake stack."""
import gzip
import importlib.util
import json
from pathlib import Path

import numpy as np
import pytest
from rasterio.transform import from_origin
from rasterio.windows import Window

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "03_build_suitability.py"
T = from_origin(365000.0, 4750000.0, 20, 20)
SHAPE = (12, 14)


def _load_script():
    spec = importlib.util.spec_from_file_location("build_suitability_v2", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def lim(ideal, s1, s2, s3, n):
    return {"ideal": ideal, "s1": s1, "s2": s2, "s3": s3, "n": n, "source": "test", "mark": "procjena"}


CROP = {"criteria": {"slope": lim([0, 10], [0, 15], [0, 20], [0, 25], [0, 35]),
                     "frost": lim([0, 0.1], [0, 0.2], [0, 0.3], [0, 0.4], [0, 0.6])},
        "frost": {"threshold_c": -2.0}}
CFG = {"crops": {"testvoce": CROP}, "min_zone_m2": 400, "headline_min_zone_m2": 400, "zone_block_m": 0,
       "canyon": {"marker": 1}}


def fake_stack(**over):
    full = lambda v: np.full(SHAPE, v, dtype="float32")
    st = {"elevation": full(300.0), "slope": full(5.0), "class": full(40.0), "share_tree": full(0.0),
          "share_crop": full(1.0), "share_built": full(0.0), "share_water": full(0.0),
          "frost_testvoce": full(0.05), "chill_portions_p10": full(50.0), "hwsd_leptosol": full(0.1),
          "mask_reason": np.zeros(SHAPE, "uint8"), "mask_label": np.zeros(SHAPE, "uint8")}
    st["mask_reason"][0, 0] = 3  # a graveyard (reason 3)
    st["mask_label"][5, 5] = 2  # a label never masks
    st["share_built"][0, 1] = 0.5  # hard mask (WorldCover built share), no mask v2 reason
    st["slope"][8:, :] = 30.0  # steep rows: class N, never a zone
    st.update(over)
    return st


def run_municipality(mod, monkeypatch, tmp_path, stack=None):
    inside = np.ones(SHAPE, bool)
    inside[:, -1] = False  # last column lies outside the municipality
    monkeypatch.setattr(mod.layers, "municipality_window", lambda slug, res: (Window(0, 0, SHAPE[1], SHAPE[0]), T, inside))
    st = fake_stack() if stack is None else stack
    monkeypatch.setattr(mod.layers, "load_stack", lambda *a, **k: ({k: v.copy() for k, v in st.items()}, T))
    monkeypatch.setattr(mod.layers, "load_canyon", lambda res, win, cfg: (np.zeros(SHAPE, "float32"), T))
    monkeypatch.setattr(mod.layers, "load_plantations", lambda t, shape: None)
    monkeypatch.setattr(mod, "write_nearest", lambda cfg, crops, out: None)
    mod.build_municipalities(CFG, ["testvoce"], ["selo"], tmp_path)
    return inside


def read_u8(path):
    return np.frombuffer(gzip.decompress(path.read_bytes()), "uint8").reshape(SHAPE)


def test_municipality_files_follow_the_v2_model(tmp_path, monkeypatch):
    mod = _load_script()
    inside = run_municipality(mod, monkeypatch, tmp_path)
    score = read_u8(tmp_path / "testvoce" / "selo.bin.gz")
    cls = read_u8(tmp_path / "testvoce" / "selo.class.bin.gz")
    limiting = read_u8(tmp_path / "testvoce" / "selo.limiting.bin.gz")
    assert score[0, 0] == 255 and score[0, 1] == 255  # mask v2 reason and hard mask: no score
    assert (score[:, -1] == 255).all() and (cls[:, -1] == 0).all()  # outside the municipality
    assert score[2, 2] == 100 and cls[2, 2] == 1  # open, flat, little frost: S1
    assert (cls[8:, :-1] == 4).all() and (limiting[8:, :-1] == mod.scoring.CRITERION_CODES["slope"]).all()
    data = json.loads((tmp_path / "testvoce" / "selo.json").read_text(encoding="utf-8"))
    assert data["summary"]["s1_area_ha"] > 0 and "good_area_ha" not in data["summary"]
    zone = data["zones"][0]
    assert zone["class"] == "S1" and set(zone["rating_means"]) == {"slope", "frost"}
    assert zone["values"]["late_frost_pct"] == pytest.approx(5.0)  # the crop's own band, in percent
    assert "late_frost_0401_pct" not in zone["values"]
    assert not (tmp_path / "testvoce" / "selo.frost.bin.gz").exists()


def test_reason_file_gives_hard_mask_cells_reason_8(tmp_path, monkeypatch):
    mod = _load_script()
    inside = run_municipality(mod, monkeypatch, tmp_path)
    reason = read_u8(tmp_path / "selo" / "mask_reason.bin.gz")
    label = read_u8(tmp_path / "selo" / "mask_label.bin.gz")
    assert reason[0, 0] == 3  # the mask v2 reason stays
    assert reason[0, 1] == 8  # hard_mask, no mask v2 reason: "satelit_voda_izgradjeno"
    assert int((reason > 0).sum()) == 2
    assert label[5, 5] == 2 and int((label > 0).sum()) == 1
    assert (reason[:, -1] == 0).all() and (label[:, -1] == 0).all()  # outside the municipality: nothing to explain
    assert not (tmp_path / "selo" / "public.bin.gz").exists() and not (tmp_path / "selo" / "built.bin.gz").exists()


def test_build_stops_when_a_criterion_layer_is_absent(tmp_path, monkeypatch, capsys):
    mod = _load_script()
    st = fake_stack()
    del st["frost_testvoce"]  # ERA5 tif without the crop's band (scripts/23 not re-run)
    with pytest.raises(SystemExit) as err:
        run_municipality(mod, monkeypatch, tmp_path, stack=st)
    assert err.value.code not in (0, None)
    text = str(err.value.code)
    assert "frost_testvoce" in text and "testvoce" in text and "23_export_era5_land" in text
    assert not (tmp_path / "testvoce").exists()  # nothing written for that crop


def test_build_refuses_the_shipped_folder(tmp_path):
    mod = _load_script()
    with pytest.raises(SystemExit) as err:
        mod.main(["--out", str(mod.SHIPPED), "--overwrite", "--crop", "maslina", "--municipality", "bar"])
    assert "suitability-v2" in str(err.value.code)


def test_build_refuses_a_folder_inside_the_shipped_one(tmp_path):
    mod = _load_script()
    for sub in (mod.SHIPPED / "x", mod.SHIPPED / "x" / "y"):
        with pytest.raises(SystemExit) as err:
            mod.main(["--out", str(sub), "--crop", "maslina", "--municipality", "bar"])
        assert "suitability-v2" in str(err.value.code)


def test_default_out_is_the_v2_folder():
    mod = _load_script()
    assert mod.DEFAULT_OUT.name == "suitability-v2" and mod.DEFAULT_OUT != mod.SHIPPED


def test_nearest_uses_s1_headline_zones(tmp_path, monkeypatch):
    from shapely.geometry import box

    mod = _load_script()
    out = tmp_path
    (out / "testvoce").mkdir()
    zone = lambda cls, lon: {"class": cls, "area_m2": 20000, "centroid_lonlat": [lon, 42.5]}
    files = {"a": [zone("S2", 19.0)], "b": [zone("S1", 19.5)], "c": []}
    for slug, zones in files.items():
        (out / "testvoce" / f"{slug}.json").write_text(json.dumps({"zones": zones}), encoding="utf-8")
    borders = {"a": box(0, 0, 1, 1), "b": box(0, 0, 1, 1), "c": box(0, 0, 1, 1)}
    monkeypatch.setattr(mod.layers, "municipality_geometries", lambda: borders)
    seen = {}
    monkeypatch.setattr(mod.outputs, "update_nearest", lambda o, crop, nearest, kind=None: seen.update(nearest))
    mod.write_nearest(CFG, ["testvoce"], out)
    assert seen["b"] == (None, None)
    assert seen["a"] == (None, None)  # S2 headline zones of its own: lists them, no nearest
    assert seen["c"][0] == "b"  # a municipality without zones points at S1 land


def test_excluded_municipality_has_limiting_zero(tmp_path, monkeypatch):
    mod = _load_script()
    cfg = {**CFG, "crops": {"testvoce": {**CROP, "exclude_municipalities": ["selo"]}}}
    inside = np.ones(SHAPE, bool)
    inside[:, -1] = False
    stack = fake_stack()
    score, limiting, classes, zones = mod.score_crop(stack, cfg, "testvoce", "selo", inside, T, {}, 0)
    ok = inside & ~np.isnan(score)
    assert (score[ok] == 0).all() and (limiting[ok] == 0).all() and (classes[ok] == 4).all() and zones == []


def test_build_stops_when_a_layer_is_all_nan_inside_the_municipality(tmp_path, monkeypatch):
    mod = _load_script()
    st = fake_stack(frost_testvoce=np.full(SHAPE, np.nan, "float32"))
    with pytest.raises(SystemExit) as err:
        run_municipality(mod, monkeypatch, tmp_path, stack=st)
    assert "frost_testvoce" in str(err.value.code) and "NaN" in str(err.value.code)
    assert not (tmp_path / "testvoce").exists() and not (tmp_path / "index.json").exists()


def test_index_only_rewrites_criteria_and_builds_nothing(tmp_path):
    mod = _load_script()
    (tmp_path / "index.json").write_text(json.dumps({"status": "s", "crops": [], "coming_soon": [],
                                                     "municipalities": []}), encoding="utf-8")
    mod.main(["--index-only", "--out", str(tmp_path)])
    idx = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert idx["criteria"] and sorted(p.name for p in tmp_path.iterdir()) == ["index.json"]


def test_index_only_needs_an_existing_index(tmp_path):
    with pytest.raises(SystemExit):
        _load_script().main(["--index-only", "--out", str(tmp_path)])


def test_zone_values_carry_chill_hours_and_summer_for_crops_rated_on_them(tmp_path, monkeypatch):
    mod = _load_script()
    crit = {**CROP["criteria"], "chill_hours": lim([800, 5000], [600, 5000], [400, 5000], [200, 5000], [0, 5000]),
            "summer": lim([18, 26], [16, 28], [14, 30], [12, 32], [10, 35])}
    monkeypatch.setitem(CFG["crops"], "testvoce", {**CROP, "criteria": crit})
    stack = fake_stack(chill_hours_p10=np.full(SHAPE, 1000.0, "float32"), tmean_summer=np.full(SHAPE, 22.0, "float32"))
    run_municipality(mod, monkeypatch, tmp_path, stack)
    values = json.loads((tmp_path / "testvoce" / "selo.json").read_text(encoding="utf-8"))["zones"][0]["values"]
    assert values["chill_hours_p10"] == pytest.approx(1000.0) and values["summer_c"] == pytest.approx(22.0)
    assert values["chill_cp_p10"] == pytest.approx(50.0)


def test_zone_values_leave_out_chill_hours_and_summer_without_those_criteria(tmp_path, monkeypatch):
    mod = _load_script()
    run_municipality(mod, monkeypatch, tmp_path)
    values = json.loads((tmp_path / "testvoce" / "selo.json").read_text(encoding="utf-8"))["zones"][0]["values"]
    assert "chill_hours_p10" not in values and "summer_c" not in values

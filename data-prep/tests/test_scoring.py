import numpy as np
import pytest

from geosavjet.config import load_config
from geosavjet.scoring import hard_mask, landcover_score, score_cells, trapezoid

CFG = load_config()


def layers(**over):
    base = dict(
        elevation=np.array([300.0]), slope=np.array([5.0]), northness=np.array([-1.0]),
        ndvi=np.array([0.6]), cls=np.array([40.0]),
        tmin_coldest=np.array([5.0]), tmean_growing=np.array([18.0]),
        precip_annual=np.array([900.0]), rh_growing=np.array([60.0]),
        share_tree=np.array([0.0]), share_crop=np.array([1.0]),
        share_built=np.array([0.0]), share_water=np.array([0.0]),
    )
    base.update({k: np.atleast_1d(np.asarray(v, dtype="float64")) for k, v in over.items()})
    base["class"] = base.pop("cls")
    return base


def score(crop_id, **over):
    s, f = score_cells(layers(**over), CFG["crops"][crop_id], CFG["weights"])
    return float(s[0]), f


def test_trapezoid_inside_ramp_outside():
    r = trapezoid(np.array([300.0, 600.0, 800.0]), (0, 500), (0, 700))
    assert r.tolist() == [1.0, 0.5, 0.0]


def test_nan_stays_nan():
    assert np.isnan(trapezoid(np.array([np.nan]), (0, 500), (0, 700))[0])


def test_built_cell_excluded():
    s, _ = score("vinova_loza", share_built=0.4, share_crop=0.6)
    assert s == 0.0


def test_land_cover_is_not_a_factor_any_more():  # owner decision 2026-11-10
    _, f = score("maslina")
    assert "landcover" not in f


def test_missing_ndvi_renormalises():
    with_ndvi, _ = score("vinova_loza", ndvi=0.6)
    without, f = score("vinova_loza", ndvi=np.nan)
    assert np.isnan(f["ndvi"][0])
    # all other factors are 1.0 here, so dropping ndvi must not lower the score
    assert without >= with_ndvi - 1e-9 and without == 100.0


def test_south_facing_scores_higher_for_vine():
    south, _ = score("vinova_loza", northness=-1.0)
    north, _ = score("vinova_loza", northness=1.0)
    assert south > north


def test_neutral_crop_ignores_aspect():
    a, _ = score("jabuka", elevation=600.0, northness=-1.0)
    b, _ = score("jabuka", elevation=600.0, northness=1.0)
    assert a == b


def test_flat_cell_neutral_sun():
    _, f = score("vinova_loza", slope=1.0, northness=-1.0)
    assert f["aspect"][0] == 0.5


def test_tree_cover_cell_is_not_capped():  # owner decision 2026-11-10: olive groves look like forest from space
    trees, _ = score("maslina", elevation=100.0, slope=3.0, northness=-1.0, ndvi=0.8,
                     cls=10.0, share_tree=1.0, share_crop=0.0)
    field, _ = score("maslina", elevation=100.0, slope=3.0, northness=-1.0, ndvi=0.8)
    assert trees == field == 100.0


def test_forest_cap_only_on_the_7_new_crops():  # owner decision 2026-11-20: no mapped plantations, forest needs clearing
    capped = {c for c, v in CFG["crops"].items() if "forest_cap" in v}
    assert capped == {"tresnja", "kajsija", "orah", "lijeska", "smokva", "nar", "mandarina"}
    for crop_id in capped:
        trees, _ = score(crop_id, cls=10.0, share_tree=1.0, share_crop=0.0)
        field, _ = score(crop_id)
        assert trees <= CFG["crops"][crop_id]["forest_cap"]["max_score"] < 60, crop_id
        assert trees == min(field, 55.0), crop_id  # base cell scores 100 for trešnja, kajsija, orah, lijeska


def test_old_land_cover_cap_still_available_for_the_validation_comparison():
    s, f = score_cells(layers(cls=10.0, share_tree=1.0, share_crop=0.0, elevation=100.0, slope=3.0),
                       CFG["crops"]["maslina"], CFG["weights"], landcover_cap=True)
    assert float(s[0]) < 60.0 and f["landcover"][0] == 0.35


@pytest.mark.parametrize("cls", [70.0, 90.0, 95.0])  # snow and ice, herbaceous wetland, mangroves
def test_hard_mask_classes_score_zero(cls):
    for crop_id in CFG["crops"]:
        s, _ = score(crop_id, cls=cls, share_crop=0.0, elevation=300.0)
        assert s == 0.0, (crop_id, cls)


@pytest.mark.parametrize("cls", [10.0, 20.0, 30.0, 60.0])  # trees, shrubs, grass, bare: climate and terrain decide
def test_other_classes_are_not_masked(cls):
    s, _ = score("maslina", cls=cls, share_crop=0.0, elevation=100.0, slope=3.0)
    assert s > 60.0


def test_hard_mask_helper_matches_the_score():
    lay = layers(cls=[40.0, 90.0, 40.0, 10.0], share_built=[0.0, 0.0, 0.5, 0.0], share_crop=[1.0, 0.0, 0.5, 0.0],
                 share_tree=[0.0, 0.0, 0.0, 1.0], share_water=[0.0] * 4, elevation=[100.0] * 4, slope=[3.0] * 4,
                 northness=[-1.0] * 4, ndvi=[0.6] * 4, tmin_coldest=[5.0] * 4, tmean_growing=[18.0] * 4,
                 precip_annual=[900.0] * 4, rh_growing=[60.0] * 4)
    assert hard_mask(lay).tolist() == [False, True, True, False]


def test_out_of_range_elevation_limits_the_whole_score():
    # apple at 50 m (below its 200 m limit) and vine at 1500 m (above its 700 m limit)
    apple, _ = score("jabuka", elevation=50.0, slope=3.0)
    vine, _ = score("vinova_loza", elevation=1500.0, slope=3.0)
    assert apple < 10.0 and vine < 10.0


def test_slope_beyond_limit_limits_the_whole_score():
    steep, _ = score("vinova_loza", slope=40.0)
    assert steep < 10.0


def test_olive_is_killed_by_cold_winters_even_on_perfect_terrain():  # Kolasin: coldest month -4.9 C
    cold, _ = score("maslina", elevation=100.0, slope=3.0, tmin_coldest=-4.9, tmean_growing=14.1)
    mild, _ = score("maslina", elevation=100.0, slope=3.0, tmin_coldest=1.5, tmean_growing=21.5)
    assert cold < 10.0 and mild >= 80.0


def test_vine_in_kolasin_climate_does_not_reach_good_score():
    s, _ = score("vinova_loza", elevation=450.0, slope=5.0, tmin_coldest=-4.9, tmean_growing=14.1)
    assert s < 60.0


def test_cool_summers_stop_peach_but_not_apple():
    peach, _ = score("breskva", elevation=450.0, slope=5.0, tmin_coldest=-4.0, tmean_growing=12.0)
    apple, _ = score("jabuka", elevation=600.0, slope=5.0, tmin_coldest=-4.0, tmean_growing=15.0)
    assert peach < 10.0 and apple >= 80.0


def test_missing_climate_is_dropped_not_limiting():
    s, f = score("maslina", elevation=100.0, slope=3.0, tmin_coldest=np.nan, tmean_growing=np.nan,
                 precip_annual=np.nan, rh_growing=np.nan)
    assert np.isnan(f["cold"][0]) and s > 0.0


def test_landcover_ordering():
    crop = landcover_score(dict(share_tree=np.array([0.0]), share_crop=np.array([1.0]),
                                share_built=np.array([0.0]), share_water=np.array([0.0])), np.array([40.0]))
    forest = landcover_score(dict(share_tree=np.array([1.0]), share_crop=np.array([0.0]),
                                  share_built=np.array([0.0]), share_water=np.array([0.0])), np.array([10.0]))
    assert crop[0] == 1.0 and forest[0] == 0.35


def test_built_up_cells_score_zero_for_every_crop():
    for crop_id in CFG["crops"]:
        for share in (0.2, 0.5, 1.0):
            s, _ = score(crop_id, share_built=share, share_crop=1.0 - share, elevation=500.0)
            assert s == 0.0, (crop_id, share)


def test_osm_urban_mask_removes_a_cell_worldcover_calls_cropland():
    for crop_id in CFG["crops"]:
        s, _ = score(crop_id, urban=1.0, elevation=300.0, tmin_coldest=5.0)
        assert s == 0.0, crop_id


def test_new_factors_lower_the_score_only_when_the_layer_and_the_range_exist():
    base, f = score("jabuka", elevation=600.0, tmin_coldest=-5.0, tmean_growing=16.0)
    assert np.isnan(f["frost"][0]) and np.isnan(f["chill"][0])  # no ERA5 layers: factor left out
    good, f = score("jabuka", elevation=600.0, tmin_coldest=-5.0, tmean_growing=16.0,
                    late_frost_0415=0.0, chill_portions_p10=60.0)
    assert f["frost"][0] == 1.0 and f["chill"][0] == 1.0 and good == pytest.approx(base)
    bad, f = score("jabuka", elevation=600.0, tmin_coldest=-5.0, tmean_growing=16.0,
                   late_frost_0415=0.8, chill_portions_p10=10.0)
    assert f["frost"][0] == 0.0 and f["chill"][0] == 0.0 and bad < good
    assert np.isnan(f["gdd"][0])  # gdd10 only for the vine


def test_late_frost_window_is_the_one_the_crop_names():
    _, f = score("breskva", late_frost_0401=0.8, late_frost_0415=0.0)
    assert f["frost"][0] == 0.0


ECO = {  # an ECOCROP-style crop: no elevation, humidity or coldest-month range, hardiness on the yearly minimum
    "label": "Test", "region": "all", "sun": "neutral",
    "slope": {"ideal": [0, 15], "ok": [0, 25]},
    "tmean_growing": {"ideal": [16, 26], "ok": [4, 38]},
    "precip_annual": {"ideal": [700, 1500], "ok": [300, 2700]},
    "abs_min": {"ideal": [-9.4, 99], "ok": [-12, 99]},
}


def test_crop_without_elevation_humidity_or_coldest_month_leaves_them_out():
    s, f = score_cells(layers(elevation=3000.0, rh_growing=99.0, abs_min=-5.0), ECO, CFG["weights"])
    assert np.isnan(f["elevation"][0]) and np.isnan(f["humidity"][0])
    assert s[0] == pytest.approx(100.0)


def test_yearly_minimum_caps_the_score_when_the_crop_gives_hardiness():
    s, f = score_cells(layers(abs_min=-10.7), ECO, CFG["weights"])
    assert f["cold"][0] == pytest.approx(0.5)
    assert s[0] == pytest.approx(50.0)
    s, _ = score_cells(layers(abs_min=-13.0), ECO, CFG["weights"])
    assert s[0] == 0.0


def test_config_rejects_two_cold_ranges(tmp_path):
    import json
    cfg = json.loads(open("data-prep/config/crops.json", encoding="utf-8").read())
    crop = dict(ECO, tmin_coldest={"ideal": [-3, 99], "ok": [-7, 99]})
    cfg["crops"]["test"] = crop
    p = tmp_path / "c.json"
    p.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError, match="one cold range"):
        load_config(p)


def test_late_frost_cap_limits_breskva_to_50_from_half_of_the_years():
    good, _ = score("breskva", late_frost_0401=0.49)
    capped, _ = score("breskva", late_frost_0401=0.5)
    assert good > 50 and capped == pytest.approx(50.0)


def test_late_frost_cap_is_not_applied_to_sljiva():
    assert "late_frost_cap" not in CFG["crops"]["sljiva"]
    s, _ = score("sljiva", late_frost_0401=0.9)
    assert s > 50


def test_late_frost_cap_uses_the_crops_own_window(tmp_path):
    import json
    for cid, crop in CFG["crops"].items():
        if "late_frost_cap" in crop:
            assert crop["late_frost_cap"]["key"] in crop, cid
    cfg = json.loads(open("data-prep/config/crops.json", encoding="utf-8").read())
    cfg["crops"]["breskva"]["late_frost_cap"]["key"] = "late_frost_0415"
    p = tmp_path / "c.json"
    p.write_text(json.dumps(cfg), encoding="utf-8")
    with pytest.raises(ValueError, match="own late-frost window"):
        load_config(p)


def test_12_crops_are_built_kajsija_and_lijeska_are_uskoro():
    from geosavjet.config import visible_crops
    assert set(CFG["crops"]) - set(visible_crops(CFG)) == {"kajsija", "lijeska"}  # hidden again 2026-11-26
    assert CFG["crops"]["orah"]["late_frost_cap"]["min_share"] == CFG["crops"]["tresnja"]["late_frost_cap"]["min_share"] == 0.3


@pytest.mark.parametrize("crop_id, lethal", [("smokva", -12.5), ("nar", -14.5), ("mandarina", -5.5)])
def test_tender_crops_score_0_beyond_their_winter_hardiness(crop_id, lethal):
    s, _ = score(crop_id, elevation=50, tmean_growing=23, abs_min=lethal)
    assert s == 0.0


def test_walnut_is_not_held_down_by_a_northern_valley_winter():
    _, f = score("orah", elevation=600, tmean_growing=17, abs_min=-19)
    assert f["cold"][0] == 1.0  # -10 C "ideal" (Persian cultivars) is gone; -20 C now


def test_kajsija_frost_cap_reads_the_15_march_window_from_three_years_in_ten():
    good, _ = score("kajsija", elevation=300, tmean_growing=19, late_frost_0315=0.29)
    capped, _ = score("kajsija", elevation=300, tmean_growing=19, late_frost_0315=0.3)
    assert capped == pytest.approx(50.0) and good > 50

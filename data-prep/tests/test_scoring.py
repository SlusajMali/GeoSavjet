"""Scoring v2 (FAO limitation + square-root index, plan 2026-12-06 Task B4) and the hard mask."""
import numpy as np
import pytest

from geosavjet.scoring import (CRITERIA, CRITERION_CODES, FOREST_CODE, fao_class, hard_mask, missing_count, rate,
                               score_cells_v2, sqrt_index)

LIM = {"ideal": [10, 20], "s1": [8, 22], "s2": [6, 24], "s3": [4, 26], "n": [2, 28]}


def lim(ideal, s1, s2, s3, n, **extra):
    return {"ideal": ideal, "s1": s1, "s2": s2, "s3": s3, "n": n, "source": "test", "mark": "procjena", **extra}


def stack(**over):
    """One cell (or a row of cells) of open cropland with every v2 layer present."""
    base = dict(
        elevation=300.0, slope=5.0, northness=-1.0, cls=40.0,
        share_tree=0.0, share_crop=1.0, share_built=0.0, share_water=0.0,
        tmin_coldest=2.0, abs_min=-6.0, tmean_growing=18.0, gdd10=1800.0,
        frost_test=0.1, chill_portions_p10=50.0,
        precip_annual=900.0, precip_apr_oct=450.0, precip_sep=80.0, rh_growing=60.0,
        corine=211.0, hwsd_leptosol=0.2, ph_h2o=7.0, mask_reason=0.0,
    )
    base.update(over)
    keys = list(base)
    arrays = np.broadcast_arrays(*[np.atleast_1d(np.asarray(base[k], dtype="float64")) for k in keys])
    out = {k: a.copy() for k, a in zip(keys, arrays)}  # every layer has the grid's shape, as in a real stack
    out["class"] = out.pop("cls")
    return out


# a crop with one climate, one terrain and one soil criterion, all ideal in the base cell
CROP = {
    "criteria": {
        "warmth": lim([16, 22], [14, 24], [12, 26], [10, 28], [8, 30]),
        "slope": lim([0, 10], [0, 15], [0, 20], [0, 25], [0, 35]),
        "ph": lim([6, 8], [5.5, 8.5], [5, 9], [4.5, 9.5], [4, 10]),
    },
}


def crop(**criteria):
    out = {"criteria": dict(CROP["criteria"])}
    for k, v in criteria.items():
        if v is None:
            out["criteria"].pop(k)
        else:
            out["criteria"][k] = v
    return out


def index(st, cr, **kw):
    s, _, _ = score_cells_v2(st, cr, **kw)
    return float(s[0])


# ---------- rate ----------

def test_rate_class_edges():
    x = np.array([15, 8, 6, 4, 2, 1, 7], dtype="float64")
    assert rate(x, LIM).tolist() == pytest.approx([100, 85, 60, 40, 0, 0, 72.5])


def test_rate_upper_side_mirrors_and_nan_stays_nan():
    x = np.array([20, 22, 23, 26, 28, 29, np.nan])
    r = rate(x, LIM)
    assert r[:6].tolist() == pytest.approx([100, 85, 72.5, 40, 0, 0])
    assert np.isnan(r[6])


def test_rate_one_sided_range_is_100_at_the_shared_edge():
    slope = lim([0, 10], [0, 15], [0, 20], [0, 25], [0, 35])
    assert rate(np.array([0.0, 35.0, 30.0]), slope).tolist() == pytest.approx([100, 0, 20])


def test_rate_rock_uses_the_class_map():
    r = rate(np.array([332.0, 333.0, 211.0, np.nan]), {"classes": {"332": 0, "333": 40}})
    assert r[:3].tolist() == [0, 40, 100] and np.isnan(r[3])


# ---------- sqrt_index ----------

def test_sqrt_index_khiddir():
    r = sqrt_index([np.array([60.0]), np.array([90.0]), np.array([80.0])])
    assert r[0] == pytest.approx(60 * np.sqrt(0.9 * 0.8), abs=0.01)
    assert r[0] == pytest.approx(50.91, abs=0.01)


def test_sqrt_index_drops_nan():
    assert sqrt_index([np.array([70.0]), np.array([np.nan])])[0] == pytest.approx(70.0)


def test_sqrt_index_one_rating_is_itself_none_is_nan_zero_is_zero():
    assert sqrt_index([np.array([42.0])])[0] == pytest.approx(42.0)
    assert np.isnan(sqrt_index([np.array([np.nan]), np.array([np.nan])])[0])
    assert sqrt_index([np.array([0.0]), np.array([90.0])])[0] == 0.0


def test_sqrt_index_tied_minimum_counts_once():
    assert sqrt_index([np.array([50.0]), np.array([50.0])])[0] == pytest.approx(50 * np.sqrt(0.5))


# ---------- criteria table ----------

def test_criteria_ids_groups_and_codes():
    need = {"cold", "abs_min", "warmth", "gdd", "frost", "chill", "precip", "precip_season", "precip_sep",
            "humidity", "slope", "elevation", "aspect", "rock", "leptosol", "ph"}
    assert need <= set(CRITERIA)
    assert {g for _, g in CRITERIA.values()} == {"climate", "terrain", "soil"}
    assert list(CRITERION_CODES) == list(CRITERIA)
    assert list(CRITERION_CODES.values()) == [c for c in range(1, len(CRITERIA) + 2) if c != FOREST_CODE]
    assert CRITERIA["cold"] == ("tmin_coldest", "climate") and CRITERIA["rock"] == ("corine", "soil")


# ---------- score_cells_v2 ----------

def test_all_ideal_cell_scores_100():
    s, ratings, limiting = score_cells_v2(stack(), CROP)
    assert s.dtype == np.float32 and float(s[0]) == pytest.approx(100.0)
    assert set(ratings) == {"warmth", "slope", "ph"}
    assert limiting.dtype == np.uint8


def test_climate_goes_into_ci_first_then_the_land_index():
    # warmth 15 -> 92.5, rain 700 -> 85, slope 20 -> 60: CI = 85 x sqrt(0.925) = 81.75, land = 60 x sqrt(0.8175)
    cr = crop(precip=lim([800, 1000], [700, 1100], [600, 1200], [500, 1300], [400, 1400]))
    st = stack(tmean_growing=15.0, precip_annual=700.0, slope=20.0)
    s, ratings, _ = score_cells_v2(st, cr)
    assert [ratings[c][0] for c in ("warmth", "precip", "slope")] == pytest.approx([92.5, 85.0, 60.0])
    assert float(s[0]) == pytest.approx(54.2496, abs=0.001)
    flat = float(sqrt_index([np.array([92.5]), np.array([85.0]), np.array([60.0])])[0])
    assert flat == pytest.approx(53.2024, abs=0.001) and abs(float(s[0]) - flat) > 1.0


def test_missing_layer_is_not_zero():
    with_ph_missing = index(stack(slope=15.0, ph_h2o=np.nan), CROP)
    without_ph = index(stack(slope=15.0), crop(ph=None))
    assert with_ph_missing == pytest.approx(without_ph) and with_ph_missing > 0


def test_layer_absent_from_the_stack_is_left_out_not_zero():
    st = stack(slope=15.0)
    del st["ph_h2o"]
    s, ratings, _ = score_cells_v2(st, CROP)
    assert np.isnan(ratings["ph"][0]) and float(s[0]) == pytest.approx(85.0)


def test_limiting_code_is_min_rating():
    s, ratings, limiting = score_cells_v2(stack(slope=22.0, tmean_growing=15.0), CROP)
    assert ratings["slope"][0] < ratings["warmth"][0] < 100
    assert limiting[0] == CRITERION_CODES["slope"]


def test_limiting_counts_single_climate_criteria_not_ci():
    _, _, limiting = score_cells_v2(stack(tmean_growing=9.0), CROP)
    assert limiting[0] == CRITERION_CODES["warmth"]


def test_limiting_is_0_where_no_rating_is_below_s1():
    assert score_cells_v2(stack(), CROP)[2][0] == 0  # all 100
    assert score_cells_v2(stack(slope=15.0), CROP)[2][0] == 0  # lowest rating 85
    _, ratings, limiting = score_cells_v2(stack(slope=17.0), CROP)
    assert ratings["slope"][0] == pytest.approx(75.0) and limiting[0] == CRITERION_CODES["slope"]
    assert score_cells_v2(stack(slope=14.0), CROP)[2][0] == 0  # 100 inside s1


def test_limiting_tie_goes_to_first_criterion_and_masked_cell_is_0():
    st = stack(tmean_growing=[12.0, 12.0], slope=[20.0, 20.0], mask_reason=[0.0, 3.0])
    s, ratings, limiting = score_cells_v2(st, CROP)
    assert ratings["warmth"][0] == ratings["slope"][0] == 60.0
    assert list(CRITERION_CODES).index("warmth") < list(CRITERION_CODES).index("slope")
    assert limiting.tolist() == [CRITERION_CODES["warmth"], 0]
    assert not np.isnan(s[0]) and np.isnan(s[1])


def test_limiting_is_0_where_nothing_was_rated_or_masked():
    _, _, limiting = score_cells_v2(stack(tmean_growing=np.nan, slope=np.nan, ph_h2o=np.nan), CROP)
    assert limiting[0] == 0
    _, _, limiting = score_cells_v2(stack(slope=22.0, mask_reason=3.0), CROP)
    assert limiting[0] == 0


def test_above_m_criterion_skipped_low():
    aspect = lim([-1, -0.5], [-1, 0], [-1, 0.3], [-1, 0.6], [-1, 1], above_m=350)
    low_north = index(stack(elevation=200.0, northness=1.0, slope=15.0), crop(aspect=aspect))
    without = index(stack(elevation=200.0, northness=1.0, slope=15.0), CROP)
    assert low_north == pytest.approx(without)
    s, ratings, _ = score_cells_v2(stack(elevation=200.0, northness=1.0), crop(aspect=aspect))
    assert np.isnan(ratings["aspect"][0])
    high_north = index(stack(elevation=500.0, northness=1.0, slope=15.0), crop(aspect=aspect))
    assert high_north == 0.0


def test_below_m_criterion_skipped_high_and_not_missing():
    aspect = lim([-1, -0.5], [-1, 0], [-1, 0.3], [-1, 0.6], [-1, 1], below_m=900)
    high_north = index(stack(elevation=1200.0, northness=1.0, slope=15.0), crop(aspect=aspect))
    assert high_north == pytest.approx(index(stack(elevation=1200.0, northness=1.0, slope=15.0), CROP))
    _, ratings, _ = score_cells_v2(stack(elevation=1200.0, northness=1.0), crop(aspect=aspect))
    assert np.isnan(ratings["aspect"][0])
    assert missing_count(stack(elevation=1200.0, northness=1.0), crop(aspect=aspect))[0] == 0
    assert index(stack(elevation=500.0, northness=1.0, slope=15.0), crop(aspect=aspect)) == 0.0


def test_aspect_is_left_out_on_flat_ground():
    aspect = lim([-1, -0.5], [-1, 0], [-1, 0.3], [-1, 0.6], [-1, 1])
    flat = index(stack(northness=1.0, slope=1.0), crop(aspect=aspect))
    assert flat == pytest.approx(index(stack(slope=1.0), CROP))
    assert index(stack(northness=1.0, slope=5.0), crop(aspect=aspect)) == 0.0


def test_rock_class_332_is_n_and_333_is_s3():
    cr = crop(rock={"source": "CORINE 2018", "mark": "procjena"})
    assert index(stack(corine=332.0), cr) == 0.0
    assert index(stack(corine=333.0), cr) == pytest.approx(40.0)
    assert index(stack(corine=211.0), cr) == pytest.approx(100.0)


def test_leptosol_rated_only_where_the_unit_is_mostly_leptosol():
    cr = crop(leptosol=lim([0, 0.5], [0, 0.7], [0, 0.85], [0, 0.95], [0, 1]))
    s, ratings, _ = score_cells_v2(stack(hwsd_leptosol=[0.55, 0.9]), cr)
    assert np.isnan(ratings["leptosol"][0]) and float(s[0]) == pytest.approx(100.0)
    assert ratings["leptosol"][1] == pytest.approx(60 - 20 * 0.5)


def test_frost_reads_the_crops_own_band():
    cr = crop(frost=lim([0, 0.1], [0, 0.2], [0, 0.3], [0, 0.4], [0, 1]))
    s, ratings, _ = score_cells_v2(stack(frost_test=0.3, frost_other=0.0), cr, crop_id="test")
    assert ratings["frost"][0] == pytest.approx(60.0)
    with pytest.raises(ValueError, match="crop_id"):
        score_cells_v2(stack(), cr)


def test_unknown_criterion_is_rejected():
    with pytest.raises(ValueError, match="unknown criterion"):
        score_cells_v2(stack(), crop(soil_depth=lim([0, 1], [0, 1], [0, 1], [0, 1], [0, 1])))


def test_masked_cell_is_nan():
    assert np.isnan(index(stack(mask_reason=3.0), CROP))
    assert np.isnan(index(stack(share_built=0.5, share_crop=0.5), CROP))


def test_canyon_cell_is_nan_open_or_unknown_is_scored():
    assert np.isnan(index(stack(canyon=1.0), CROP))
    assert index(stack(canyon=0.0), CROP) == pytest.approx(100.0)
    assert index(stack(canyon=np.nan), CROP) == pytest.approx(100.0)


def test_forest_cap_after_the_index_and_nan_stays_nan():
    cr = dict(crop(), forest_cap={"class": 10, "max_score": 55})
    assert index(stack(cls=10.0, share_tree=1.0, share_crop=0.0), cr) == pytest.approx(55.0)
    assert index(stack(), cr) == pytest.approx(100.0)
    assert index(stack(cls=10.0, share_tree=1.0, share_crop=0.0, slope=30.0), cr) < 55.0
    assert np.isnan(index(stack(cls=10.0, tmean_growing=np.nan, slope=np.nan, ph_h2o=np.nan), cr))


def test_missing_count_counts_dropped_layers_not_gated_criteria():
    aspect = lim([-1, -0.5], [-1, 0], [-1, 0.3], [-1, 0.6], [-1, 1], above_m=350)
    cr = crop(aspect=aspect, leptosol=lim([0, 0.5], [0, 0.7], [0, 0.85], [0, 0.95], [0, 1]))
    st = stack(elevation=[200.0, 500.0, 500.0], slope=[5.0, 1.0, 5.0], ph_h2o=[7.0, np.nan, np.nan],
               tmean_growing=[18.0, 18.0, np.nan], hwsd_leptosol=[0.2, 0.2, np.nan])
    assert missing_count(st, cr).tolist() == [0, 1, 3]


# ---------- hard mask (kept from v1) ----------

@pytest.mark.parametrize("cls", [70.0, 90.0, 95.0])  # snow and ice, herbaceous wetland, mangroves
def test_hard_mask_classes_are_nan(cls):
    assert np.isnan(index(stack(cls=cls, share_crop=0.0), CROP))


@pytest.mark.parametrize("cls", [10.0, 20.0, 30.0, 60.0])  # trees, shrubs, grass, bare: climate and terrain decide
def test_other_classes_are_not_masked(cls):
    assert index(stack(cls=cls, share_crop=0.0), CROP) == pytest.approx(100.0)


def test_hard_mask_helper():
    lay = stack(cls=[40.0, 90.0, 40.0, 10.0], share_built=[0.0, 0.0, 0.5, 0.0], share_crop=[1.0, 0.0, 0.5, 0.0],
                share_tree=[0.0, 0.0, 0.0, 1.0], share_water=[0.0] * 4)
    assert hard_mask(lay).tolist() == [False, True, True, False]


@pytest.mark.parametrize("share", [0.2, 0.5, 1.0])
def test_built_up_cells_are_nan(share):
    assert np.isnan(index(stack(share_built=share, share_crop=1.0 - share), CROP))


def test_osm_urban_mask_removes_a_cell_worldcover_calls_cropland():
    assert np.isnan(index(stack(urban=1.0), CROP))


def test_forest_cap_that_binds_is_the_limiting_code():
    cr = dict(crop(), forest_cap={"class": 10, "max_score": 55})
    s, _, limiting = score_cells_v2(stack(cls=10.0, share_tree=1.0, share_crop=0.0), cr)
    assert float(s[0]) == pytest.approx(55.0) and limiting[0] == FOREST_CODE == 17
    assert FOREST_CODE not in CRITERION_CODES.values()
    _, _, limiting = score_cells_v2(stack(), cr)  # open cropland, cap not in play
    assert limiting[0] == 0
    _, _, limiting = score_cells_v2(stack(cls=10.0, share_tree=1.0, share_crop=0.0, slope=30.0), cr)
    assert limiting[0] == CRITERION_CODES["slope"]  # index already below the cap


FOREST = dict(cls=10.0, share_tree=1.0, share_crop=0.0, corine=311.0)  # tree cover outside any plantation


@pytest.mark.parametrize("corine", [311.0, 324.0])  # real forest and woodland-shrub keep the cap
def test_forest_cell_outside_plantations_is_capped_at_49(corine):
    cr = dict(crop(), forest_cap={"class": 10, "max_score": 49})
    s, _, limiting = score_cells_v2(stack(**{**FOREST, "corine": corine}, plantation=0.0), cr)
    assert float(s[0]) == pytest.approx(49.0) and limiting[0] == FOREST_CODE


@pytest.mark.parametrize("over", [dict(plantation=1.0), dict(corine=221.0), dict(corine=222.0), dict(corine=223.0),
                                  dict(corine=242.0), dict(corine=243.0)])
def test_forest_cell_in_a_plantation_is_not_capped(over):
    # owner 2026-12-07: OSM olive groves, orchards, vineyards and CORINE permanent crops read as trees on WorldCover
    # owner 2026-12-07 (later): CORINE 242/243 trees are mostly old overgrown olive terraces and orchards
    cr = dict(crop(), forest_cap={"class": 10, "max_score": 49})
    s, _, limiting = score_cells_v2(stack(**{**FOREST, **over}), cr)
    assert float(s[0]) == pytest.approx(100.0) and limiting[0] != FOREST_CODE


def test_single_N_criterion_gives_N():
    # FAO limitation method: the worst factor sets the class. Index 45 (S3 by the index alone) from strong others,
    # but one rating of 33 is below the S3/N edge 40 -> N
    index = np.array([45.0])
    assert fao_class(index, {"slope": np.array([90.0]), "ph": np.array([33.0])}).tolist() == [4]


def test_fao_class_index_and_rating_edges():
    index = np.array([80.0, 80.0, 80.0, 75.4, 60.0, 30.0, 10.0, 80.0])
    low = np.array([90.0, 84.0, 59.0, 100.0, 100.0, 100.0, 100.0, 39.9])
    out = fao_class(index, {"slope": low})
    assert out.dtype == np.uint8
    # 75.4 is written to the file as 75, which is S2 (S1 is > 75)
    assert out.tolist() == [1, 2, 3, 2, 2, 3, 4, 4]


def test_fao_class_nan():
    index = np.array([np.nan, 80.0, 80.0])
    ratings = {"slope": np.array([90.0, np.nan, np.nan]), "ph": np.array([90.0, 70.0, np.nan])}
    # NaN index -> 0 (no data / masked); a NaN rating drops out; no rating at all -> the index alone
    assert fao_class(index, ratings).tolist() == [0, 2, 1]
    assert fao_class(np.array([30.0]), {}).tolist() == [3]


def test_floor_keeps_a_rating_from_falling_below_it():
    """Owner decision 2026-12-06 (c2): plum frost alone never makes land N; a criterion `floor` is the lowest rating."""
    limits = {"ideal": [0, 0.1], "s1": [0, 0.2], "s2": [0, 0.4], "s3": [0, 0.4], "n": [0, 1.0], "floor": 40}
    r = rate(np.array([0.05, 0.3, 0.45, 0.9, 1.5, np.nan]), limits)
    assert r[0] == 100.0 and r[1] == pytest.approx(72.5)
    assert r[2] == 40.0 and r[3] == 40.0 and r[4] == 40.0  # far past the N edge: 40, not 0
    assert np.isnan(r[5])
    without = rate(np.array([0.9]), {k: v for k, v in limits.items() if k != "floor"})
    assert without[0] == pytest.approx(40.0 * (1.0 - 0.9) / 0.6)


def test_plum_frost_far_past_the_n_edge_rates_60_and_is_s2():
    """Owner 2026-12-07 (d1): plum frost floor raised from 40 to 60, so frost alone lowers plum land at most to S2."""
    from geosavjet.config import load_config
    plum = load_config()["crops"]["sljiva"]
    assert plum["criteria"]["frost"]["floor"] == 60
    crop = {"criteria": {"frost": plum["criteria"]["frost"]}}
    index, ratings, _ = score_cells_v2(stack(frost_sljiva=0.95), crop, "sljiva")
    assert ratings["frost"][0] == 60.0
    assert fao_class(index, ratings)[0] == 2


def test_new_criteria_keep_the_old_codes_and_never_take_the_forest_code():
    assert CRITERION_CODES["rock"] == 14 and CRITERION_CODES["ph"] == 16
    assert CRITERIA["chill_hours"] == ("chill_hours_p10", "climate")
    assert CRITERIA["summer"] == ("tmean_summer", "climate")
    assert FOREST_CODE not in CRITERION_CODES.values()
    assert len(set(CRITERION_CODES.values())) == len(CRITERIA)


def test_vine_aspect_alone_never_makes_farmland_n():
    """Orchestrator 2026-12-07 (d2-fields report): north-facing vine fields were N on aspect alone (22 407 ha);
    an aspect floor keeps them at S3 at worst."""
    from geosavjet.config import load_config
    aspect = load_config()["crops"]["vinova_loza"]["criteria"]["aspect"]
    crop = {"criteria": {"aspect": aspect}}
    index, ratings, _ = score_cells_v2(stack(northness=1.0, slope=5.0, elevation=500.0), crop, "vinova_loza")
    assert ratings["aspect"][0] == 40.0
    assert fao_class(index, ratings)[0] == 3

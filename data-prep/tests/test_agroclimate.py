import pytest
import numpy as np

from geosavjet import agroclimate as ac


def test_dynamic_model_cold_counts_warm_does_not():
    hours = 2000
    temps = np.stack([np.full(hours, 6.0), np.full(hours, 10.0), np.full(hours, 20.0), np.full(hours, -5.0)], axis=1)
    cp = ac.dynamic_model(temps)
    assert cp[0] > 30  # about 1 portion per day near the optimum
    assert cp[0] > cp[1] > cp[2] >= 0
    assert cp[2] < 0.5 and cp[3] < 0.5  # too warm and frozen give (almost) no chill


def test_blend_exact_at_levels_linear_between_clamped_outside():
    levels = [np.full((1, 3), float(i)) for i in range(len(ac.LEVELS_M))]
    step = ac.LEVELS_M[1] - ac.LEVELS_M[0]
    offset = np.array([[ac.LEVELS_M[2], ac.LEVELS_M[2] + step / 2, 99_999.0]])
    np.testing.assert_allclose(ac.blend(levels, offset), [[2.0, 2.5, len(ac.LEVELS_M) - 1]])


def test_blend_ignores_nan_level_with_zero_weight():
    levels = [np.zeros((1, 1)) for _ in ac.LEVELS_M]
    levels[-1][:] = np.nan
    assert ac.blend(levels, np.array([[0.0]]))[0, 0] == 0.0


def test_build_on_synthetic_years():
    dates = np.arange(np.datetime64("2001-01-01"), np.datetime64("2003-01-01"))
    n = len(dates)
    tmin = np.full((n, 1, 2), 5.0)
    months = dates.astype("datetime64[M]").astype(int) % 12 + 1
    tmin[months == 1] = -4.0  # frost every January day
    frost_day = np.where(dates == np.datetime64("2001-04-20"))[0][0]
    tmin[frost_day] = -3.0  # one late frost in 2001 only, after 15 April
    daily = {"tmin": tmin, "tmax": tmin + 10.0, "tmean": tmin + 5.0, "tdew": tmin, "precip": np.full((n, 1, 2), 2.0)}
    winters = np.full((2, ac.WINTER_HOURS, 1, 2), 30.0)
    out = ac.build(daily, dates, winters)
    mid = ac.LEVELS_M.index(0)
    np.testing.assert_allclose(out[f"frost_days_l{mid}"], 31.5)  # 31 January days a year + one late frost in two years
    np.testing.assert_allclose(out[f"late_frost_0415_l{mid}"], 0.5)
    np.testing.assert_allclose(out[f"late_frost_0401_l{mid}"], 0.5)
    np.testing.assert_allclose(out["precip_annual"], 2.0 * n / 2)
    np.testing.assert_allclose(out["tmin_coldest"], -4.0)
    np.testing.assert_allclose(out[f"chill_hours_l{mid}"], 0.0)
    # 1500 m higher is 9.75 deg C colder: 5 + 5 - 9.75 = 0.25 is a frost-free tmean but tmin 5 - 9.75 < 0 every day
    np.testing.assert_allclose(out[f"frost_days_l{len(ac.LEVELS_M) - 1}"], n / 2)


@pytest.mark.slow
def test_era5_layers_on_land_mountain_vs_lowland():
    from geosavjet import layers
    out = {}
    for slug in ("kolasin", "zeta"):
        window, _, mask = layers.municipality_window(slug, 20)
        stack, _ = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
        for key in ("tmin_coldest", "tmean_growing", "late_frost_0415", "chill_portions_p10", "gdd10"):
            assert not np.isnan(stack[key][mask]).any(), (slug, key)
        out[slug] = {k: float(np.nanmean(v[mask])) for k, v in stack.items() if v.shape == mask.shape}
    assert out["kolasin"]["tmean_growing"] < out["zeta"]["tmean_growing"] - 3.0
    assert out["kolasin"]["late_frost_0415"] > out["zeta"]["late_frost_0415"] + 0.2
    assert out["kolasin"]["gdd10"] < out["zeta"]["gdd10"] - 500
    assert 4.5 < out["kolasin"]["ph_h2o"] < 8.5


def test_frost_share_per_crop():
    dates = np.arange(np.datetime64("2001-01-01"), np.datetime64("2004-01-01"))
    n = len(dates)
    tmin = np.full((n, 1, 2), 5.0)
    tmin[dates == np.datetime64("2001-03-10")] = -3.0  # early-bloom frost in 2001
    tmin[dates == np.datetime64("2002-04-20")] = -3.0  # late frost in 2002, nothing in 2003
    daily = {"tmin": tmin, "tmax": tmin + 10.0, "tmean": tmin + 5.0, "tdew": tmin, "precip": np.full((n, 1, 2), 2.0)}
    winters = np.full((3, ac.WINTER_HOURS, 1, 2), 30.0)
    specs = {"a": (-2.0, (3, 1), (6, 30), 0.0, 0.0), "b": (-2.0, (4, 15), (6, 30), 0.0, 0.0),
             "c": (-4.0, (3, 1), (6, 30), 0.0, 0.0)}  # rate 0: the window does not move with elevation
    out = ac.build(daily, dates, winters, frost_specs=specs)
    mid = ac.LEVELS_M.index(0)
    np.testing.assert_allclose(out[f"frost_a_l{mid}"], 2 / 3, rtol=1e-6)
    np.testing.assert_allclose(out[f"frost_b_l{mid}"], 1 / 3, rtol=1e-6)
    np.testing.assert_allclose(out[f"frost_c_l{mid}"], 0.0)
    # 1500 m higher is 9.75 deg C colder, so tmin 5 - 9.75 < -4 every day: every year has frost for every crop
    np.testing.assert_allclose(out[f"frost_c_l{len(ac.LEVELS_M) - 1}"], 1.0)
    assert ac.frost_band("a") == "frost_a"


def test_window_shift_500_m_above_reference_is_16_to_17_days():
    assert ac.window_shift_days(np.array([1000.0]), 500.0, 3.3)[0] in (16, 17)
    assert ac.window_shift_days(np.array([0.0]), 500.0, 3.3)[0] in (-16, -17)
    assert ac.window_shift_days(np.array([500.0]), 500.0, 3.3)[0] == 0


def test_frost_window_shifts_with_elevation():
    """Three ERA5 cells at 1000, 500 (= ref_elev_m) and 0 m, read at their own elevation (offset 0)."""
    dates = np.arange(np.datetime64("2001-01-01"), np.datetime64("2004-01-01"))
    n = len(dates)
    tmin = np.full((n, 1, 3), 5.0)
    tmin[dates == np.datetime64("2001-03-30")] = -3.0  # on the configured start day
    tmin[dates == np.datetime64("2002-04-17")] = -3.0  # start + 18 days: inside the window at every height
    tmin[dates == np.datetime64("2003-03-20")] = -3.0  # start - 10 days: only where the window moves earlier
    daily = {"tmin": tmin, "tmax": tmin + 10.0, "tmean": tmin + 5.0, "tdew": tmin, "precip": np.full((n, 1, 3), 2.0)}
    winters = np.full((3, ac.WINTER_HOURS, 1, 3), 30.0)
    specs = {"p": (-2.0, (3, 30), (6, 30), 500.0, 3.3)}
    elev = np.array([[1000.0, 500.0, 0.0]])
    out = ac.build(daily, dates, winters, frost_specs=specs, elev=elev)
    share = out[f"frost_p_l{ac.LEVELS_M.index(0)}"][0]
    # 1000 m: window from 15/16 April, so the 30 March frost no longer counts; 0 m: window from 13/14 March
    np.testing.assert_allclose(share, [1 / 3, 2 / 3, 1.0], rtol=1e-6)


def test_frost_window_shift_needs_elevation():
    dates = np.arange(np.datetime64("2001-01-01"), np.datetime64("2002-01-01"))
    n = len(dates)
    tmin = np.full((n, 1, 1), 5.0)
    daily = {"tmin": tmin, "tmax": tmin, "tmean": tmin, "tdew": tmin, "precip": tmin}
    with pytest.raises(ValueError, match="elev"):
        ac.build(daily, dates, np.full((1, ac.WINTER_HOURS, 1, 1), 30.0),
                 frost_specs={"p": (-2.0, (3, 30), (6, 30), 500.0, 3.3)})


def test_crop_frost_bands_found_in_era5_grid_without_frost_days():
    from geosavjet.layers import era5_crop_frost_bands
    names = ["frost_days_l0", "frost_days_l1", "frost_jabuka_l0", "frost_jabuka_l1", "frost_vinova_loza_l0",
             "late_frost_0415_l0", "gdd10_l0"]
    assert era5_crop_frost_bands(names) == ("frost_jabuka", "frost_vinova_loza")


def test_crops_json_frost_blocks_replace_the_late_frost_cap():
    from geosavjet.config import load_config
    crops = load_config()["crops"]
    assert not any("late_frost_cap" in c for c in crops.values())
    with_frost = {cid for cid, c in crops.items() if "frost" in c}
    assert with_frost == {"vinova_loza", "jabuka", "sljiva", "kruska", "dunja", "breskva", "tresnja", "kajsija", "orah"}
    for cid in with_frost:
        f = crops[cid]["frost"]
        assert f["mark"] in ("O", "S", "procjena") and f["window_mark"] in ("O", "S", "procjena"), cid
        assert f["source"] and f["window_source"] and -6.0 < f["threshold_c"] <= 0.0, cid
        assert tuple(f["start"]) < tuple(f["end"]), cid
        assert isinstance(f["ref_elev_m"], (int, float)) and 0 <= f["ref_elev_m"] < 2500, cid
        assert f["ref_elev_source"] and f["ref_elev_mark"] in ("O", "S", "procjena"), cid
        assert 0 < f["elev_shift_days_per_100m"] < 10, cid
        assert f["elev_shift_source"] and f["elev_shift_mark"] in ("O", "S", "procjena"), cid
    assert crops["sljiva"]["frost"]["ref_elev_m"] == 876  # mean altitude of the 20 cultivars, mean full bloom 7 April (Šebek 2016 Table 1)
    assert crops["breskva"]["frost"]["ref_elev_m"] == 42  # Plantaže peach orchard (Prenkić et al. 2011)
    assert crops["kajsija"]["frost"]["threshold_c"] == -2.8  # the 10 % kill at full bloom, not the 90 % -5.6 C
    assert crops["breskva"]["frost"]["start"] == [3, 11] and crops["dunja"]["frost"]["start"] == [5, 15]  # full bloom (B5)


def test_chill_does_not_move_with_the_frost_window_shift():
    """Regression (c2, 2026-12-06): the per-crop frost loop reused the name `shift` for the window shift in days, so
    the chill indices were computed on winters moved by that many degrees. Chill must not depend on frost_specs."""
    dates = np.arange(np.datetime64("2001-01-01"), np.datetime64("2002-01-01"))
    n = len(dates)
    tmin = np.full((n, 1, 2), 5.0)
    daily = {"tmin": tmin, "tmax": tmin + 10.0, "tmean": tmin + 5.0, "tdew": tmin, "precip": np.full((n, 1, 2), 2.0)}
    hours = np.arange(ac.WINTER_HOURS)
    winters = (6.0 + 4.0 * np.sin(2 * np.pi * (hours % 24) / 24.0))[None, :, None, None] * np.ones((1, 1, 1, 2))
    elev = np.array([[0.0, 1200.0]])
    plain = ac.build(daily, dates, winters, elev=elev)
    specs = {"p": (-2.0, (3, 30), (6, 30), 500.0, 3.3)}  # window moves -16 / +23 days at the two cells
    shifted = ac.build(daily, dates, winters, frost_specs=specs, elev=elev)
    for name in ("chill_portions", "chill_portions_p10", "chill_hours", "chill_hours_p10"):
        for i in range(len(ac.LEVELS_M)):
            np.testing.assert_allclose(shifted[f"{name}_l{i}"], plain[f"{name}_l{i}"], err_msg=f"{name}_l{i}")

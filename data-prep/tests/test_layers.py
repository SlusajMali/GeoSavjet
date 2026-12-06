import numpy as np
import pytest

from geosavjet import layers

RASTER = layers.RASTER_DIR


def test_slug_removes_diacritics_and_suffix():
    assert layers.slugify("Nikšić Municipality") == "niksic"
    assert layers.slugify("Herceg Novi Municipality") == "herceg_novi"
    assert layers.slugify("Žabljak Municipality") == "zabljak"


@pytest.fixture(scope="module")
def masks():
    _, transform = layers.load_stack(100, with_ndvi=False)
    return layers.municipality_masks((1911, 1601), transform)


def test_25_masks(masks):  # OSM borders since 2026-11-10, with Tuzi and Zeta
    assert len(masks) == 25 and {"bar", "niksic", "tuzi", "zeta"} <= set(masks)


def test_masks_overlap_at_most_two(masks):
    assert np.sum(list(masks.values()), axis=0).max() <= 2


def test_masks_cover_country_area(masks):
    area_km2 = np.any(list(masks.values()), axis=0).sum() * 0.01
    assert abs(area_km2 - 13724) / 13724 < 0.03


def test_stack_has_expected_layers_100m():
    stack, _ = layers.load_stack(100, with_ndvi=False)
    for key in ("elevation", "slope", "northness", "eastness", "class",
                "share_tree", "share_crop", "share_built", "share_water"):
        assert stack[key].shape == (1911, 1601)


def test_window_matches_full_read():
    full, t = layers.load_stack(100, with_ndvi=False)
    window = layers.Window(300, 400, 50, 60)
    part, tw = layers.load_stack(100, with_ndvi=False, window=window)
    assert part["elevation"].shape == (60, 50)
    assert np.array_equal(part["elevation"], full["elevation"][400:460, 300:350], equal_nan=True)
    assert tw.c == t.c + 300 * t.a and tw.f == t.f + 400 * t.e


CLIMATE_KEYS = ("tmin_coldest", "tmean_growing", "precip_annual", "rh_growing")


def climate_for(slug, resolution=20):
    window, transform, mask = layers.municipality_window(slug, resolution)
    stack, _ = layers.load_stack(resolution, window=window, with_ndvi=False, with_climate=True)
    return stack, mask


def test_climate_layers_have_no_gaps_on_land():
    stack, mask = climate_for("kolasin")
    for key in CLIMATE_KEYS:
        assert stack[key].shape == stack["elevation"].shape
        assert not np.isnan(stack[key][mask]).any(), key


def test_mountain_town_is_colder_than_the_zeta_plain():
    # was "than Podgorica"; since 2026-11-10 Podgorica is without the Tuzi and Zeta lowlands and keeps its
    # mountains, so the lowland comparison uses Zeta
    kol, km = climate_for("kolasin")
    pod, pm = climate_for("zeta")
    assert np.nanmean(kol["tmin_coldest"][km]) < np.nanmean(pod["tmin_coldest"][pm]) - 3.0
    assert np.nanmean(kol["tmean_growing"][km]) < np.nanmean(pod["tmean_growing"][pm]) - 3.0


def test_temperature_falls_about_6_5_degrees_per_km_of_elevation():
    stack, mask = climate_for("kolasin")
    elev = stack["elevation"][mask].astype("float64")
    t = stack["tmean_growing"][mask].astype("float64")
    slope = np.polyfit(elev - elev.mean(), t - t.mean(), 1)[0] * 1000.0  # deg C per km
    assert -8.0 < slope < -5.0


@pytest.mark.skipif(not (RASTER / "ndvi_2026.tif").exists(), reason="ndvi_2026.tif not exported yet")
def test_stack_with_ndvi_100m():
    stack, _ = layers.load_stack(100)
    for key in ("ndvi", "n_clear", "last_day"):
        assert stack[key].shape == (1911, 1601)


def test_canyon_layer_of_a_window_does_not_depend_on_the_window_edge():
    # detection looks 1 km around each cell, so a window is read with a margin: the same cells give the
    # same values in a small window and in a bigger one around it (here at the Kolasin canyon)
    from geosavjet.config import load_config

    cfg = load_config()["canyon"]
    small, _ = layers.load_canyon(20, layers.Window(3900, 5000, 60, 50), cfg)
    big, _ = layers.load_canyon(20, layers.Window(3800, 4900, 300, 300), cfg)
    assert small.shape == (50, 60)
    assert np.array_equal(small, big[100:150, 100:160], equal_nan=True)
    assert np.nansum(small) > 0  # the window crosses the Moraca canyon


def test_canyon_layer_at_the_grid_corner_keeps_no_data():
    from geosavjet.config import load_config

    layer, _ = layers.load_canyon(20, layers.Window(0, 0, 80, 70), load_config()["canyon"])
    elev, _ = layers.load_stack(20, window=layers.Window(0, 0, 80, 70), with_ndvi=False)
    assert layer.shape == (70, 80)
    assert np.array_equal(np.isnan(layer), np.isnan(elev["elevation"]))


# ---- Piva rule: land within 100 m of the reservoir water is canyon (owner, 2026-10-30) ----

def _dam_cell():
    from pyproj import Transformer
    from affine import Affine

    x, y = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True).transform(18.8335, 43.2556)
    col, row = ~Affine(20, 0, 288300, 0, -20, 4824700) @ (x, y)
    return int(row), int(col)


def _without_reservoirs(cfg):
    return {**cfg, "reservoirs": []}


def test_piva_banks_are_canyon_and_the_water_is_not():
    from geosavjet.config import load_config

    cfg = load_config()["canyon"]
    row, col = _dam_cell()
    win = layers.Window(col - 100, row - 100, 201, 201)
    with_r, _ = layers.load_canyon(20, win, cfg)
    without, _ = layers.load_canyon(20, win, _without_reservoirs(cfg))
    stack, _ = layers.load_stack(20, window=win, with_ndvi=False)
    water = stack["share_water"] > 0.5
    assert water.any() and (with_r[water] != 1.0).all()           # water is never canyon
    known = ~np.isnan(without)
    assert (with_r[known] >= without[known]).all()                # the rule only adds canyon
    assert np.nansum(with_r) > np.nansum(without) + 100           # many cells added around the dam
    # every land cell that touches the water (4 neighbours) is canyon now
    touch = np.zeros_like(water)
    touch[1:] |= water[:-1]; touch[:-1] |= water[1:]; touch[:, 1:] |= water[:, :-1]; touch[:, :-1] |= water[:, 1:]
    land_touching = touch & ~water & ~np.isnan(stack["elevation"])
    assert land_touching.any() and (with_r[land_touching] == 1.0).all()
    # no-data stays no-data
    assert np.array_equal(np.isnan(with_r), np.isnan(without))


def test_piva_banks_do_not_depend_on_the_window_edge():
    # the reservoir is 45 km long: a window must find its water even when the water leaves the window
    from geosavjet.config import load_config

    cfg = load_config()["canyon"]
    row, col = _dam_cell()
    small, _ = layers.load_canyon(20, layers.Window(col - 30, row - 40, 50, 60), cfg)
    big, _ = layers.load_canyon(20, layers.Window(col - 130, row - 140, 400, 400), cfg)
    assert np.array_equal(small, big[100:160, 100:150], equal_nan=True)


def test_piva_banks_are_found_in_a_window_far_from_the_dam():
    from geosavjet.config import load_config

    cfg = load_config()["canyon"]
    res = cfg["reservoirs"][0]
    rows, cols = layers._reservoir_cells(20, res["seed_lon"], res["seed_lat"], res["water_share"])
    drow, dcol = _dam_cell()
    far = int(np.argmax((rows - drow) ** 2 + (cols - dcol) ** 2))
    assert ((rows[far] - drow) ** 2 + (cols[far] - dcol) ** 2) ** 0.5 > 600  # more than 12 km away, over the old window
    win = layers.Window(int(cols[far]) - 40, int(rows[far]) - 40, 81, 81)
    with_r, _ = layers.load_canyon(20, win, cfg)
    without, _ = layers.load_canyon(20, win, _without_reservoirs(cfg))
    assert np.nansum(with_r) > np.nansum(without)


def test_reservoir_water_has_the_size_found_in_the_terrain_check():
    # docs/reports/2026-10-30-terrain-check.md: 29 349 water cells
    from geosavjet.config import load_config

    res = load_config()["canyon"]["reservoirs"][0]
    rows, cols = layers._reservoir_cells(20, res["seed_lon"], res["seed_lat"], res["water_share"])
    assert len(rows) == len(cols) == 29349


# ---- 100 m overview: 13 of 25 canyon cells of 20 m close the 100 m cell (owner, 2026-10-30) ----

def test_overview_canyon_of_kolasin_matches_the_terrain_check(monkeypatch):
    # docs/reports/2026-10-30-terrain-check.md section 4: Kolasin 1976 cells of 100 m, counted inside the
    # 23-unit geoBoundaries border of that report
    from geosavjet.config import load_config

    monkeypatch.setenv("GEOSAVJET_BORDERS", "geoboundaries")
    window, _, mask = layers.municipality_window("kolasin", 100)
    blocked = layers.overview_canyon(load_config()["canyon"], window)
    assert blocked.shape == mask.shape and blocked.dtype == bool
    assert int((blocked & mask).sum()) == 1976


def test_overview_canyon_does_not_depend_on_the_band_size():
    from geosavjet.config import load_config

    cfg = load_config()["canyon"]
    window = layers.Window(1000, 1000, 40, 33)  # 100 m cells in the Kolasin / Moraca area
    a = layers.overview_canyon(cfg, window, band_rows=10)
    b = layers.overview_canyon(cfg, window, band_rows=200)
    assert a.shape == (33, 40) and np.array_equal(a, b)


def test_reservoirs_are_only_supported_on_the_20_m_grid():
    from geosavjet.config import load_config

    cfg = load_config()["canyon"]
    with pytest.raises(ValueError, match="20 m"):
        layers.load_canyon(100, layers.Window(0, 0, 10, 10), cfg)
    layer, _ = layers.load_canyon(100, layers.Window(0, 0, 10, 10), _without_reservoirs(cfg))  # no reservoirs: fine
    assert layer.shape == (10, 10)


# ---- CHELSA v2.1 1981-2010 base climate (plan 2026-12-06, Task B2) ----

def _synthetic_chelsa(value, elev_mean, ngd10=0.0):
    """2 x 2 CHELSA cells of 30 arc-seconds over Žabljak, every band at `value`, mean elevation `elev_mean`."""
    from affine import Affine

    t = Affine(1 / 120, 0, 19.10, 0, -1 / 120, 43.17)
    full = lambda v: np.full((2, 2), v, dtype="float32")
    bands = {k: full(value) for k in ("tmin_coldest", "tmean_growing", "gdd10", "precip_annual",
                                      "precip_apr_oct", "precip_sep")}
    bands["ngd10"] = full(ngd10)
    return bands, full(elev_mean), t


def _cell_at_zabljak():
    """One 20 m cell in the middle of the synthetic CHELSA grid, in the raster CRS."""
    from affine import Affine
    from pyproj import Transformer

    x, y = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True).transform(19.1083, 43.1617)
    return Affine(20, 0, x - 10, 0, -20, y + 10)


def test_load_chelsa_lapse(monkeypatch):
    # 10 C on a CHELSA cell whose mean elevation is 500 m, read at a 20 m cell at 1500 m: 10 - 6.5 = 3.5 C
    monkeypatch.setattr(layers, "_chelsa_grids", lambda: _synthetic_chelsa(10.0, 500.0))
    out = layers.load_chelsa(_cell_at_zabljak(), np.full((1, 1), 1500.0, dtype="float32"))
    assert set(out) == {"tmin_coldest", "tmean_growing", "gdd10", "precip_annual", "precip_apr_oct", "precip_sep"}
    assert out["tmin_coldest"][0, 0] == pytest.approx(3.5, abs=1e-4)
    assert out["tmean_growing"][0, 0] == pytest.approx(3.5, abs=1e-4)
    for key in ("precip_annual", "precip_apr_oct", "precip_sep"):  # rain is not shifted by elevation
        assert out[key][0, 0] == pytest.approx(10.0, abs=1e-4)


def test_load_chelsa_gdd10_shifts_by_days_above_base(monkeypatch):
    # first order: every day above 10 C loses 6.5 degree-days per 1000 m; never below 0
    monkeypatch.setattr(layers, "_chelsa_grids", lambda: _synthetic_chelsa(2000.0, 500.0, ngd10=200.0))
    out = layers.load_chelsa(_cell_at_zabljak(), np.array([[1500.0]], dtype="float32"))
    assert out["gdd10"][0, 0] == pytest.approx(2000.0 - 6.5 * 200.0, abs=1e-2)
    out = layers.load_chelsa(_cell_at_zabljak(), np.array([[3000.0]], dtype="float32"))
    assert out["gdd10"][0, 0] == 0.0


def test_load_chelsa_keeps_missing_values_missing(monkeypatch):
    # a CHELSA cell without data stays NaN (the criterion drops out later), it is never filled or set to 0
    bands, elev, t = _synthetic_chelsa(10.0, 500.0)
    bands["precip_sep"][:] = np.nan
    monkeypatch.setattr(layers, "_chelsa_grids", lambda: (bands, elev, t))
    out = layers.load_chelsa(_cell_at_zabljak(), np.array([[1500.0]], dtype="float32"))
    assert np.isnan(out["precip_sep"][0, 0])
    assert out["tmin_coldest"][0, 0] == pytest.approx(3.5, abs=1e-4)


@pytest.mark.skipif(not (layers.CHELSA_DIR / "chelsa_elev_mean.tif").exists(), reason="run scripts/36_fetch_chelsa.py")
def test_era5_stack_takes_chelsa_climate_and_shifts_abs_min():
    window, transform, mask = layers.municipality_window("zabljak", 20)
    window = layers.Window(window.col_off, window.row_off, 200, 150)
    stack, transform = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
    chelsa = layers.load_chelsa(transform, stack["elevation"])
    era5 = layers.load_era5(transform, stack["elevation"], layers.load_cold_air(20, window))
    for key, value in chelsa.items():
        assert np.array_equal(stack[key], value, equal_nan=True), key
    expected = era5["abs_min"] + (chelsa["tmin_coldest"] - era5["tmin_coldest"])
    assert np.allclose(stack["abs_min"], expected, equal_nan=True)
    assert np.array_equal(stack["chill_portions_p10"], era5["chill_portions_p10"], equal_nan=True)  # ERA5 keeps chill


@pytest.mark.skipif(not (layers.CHELSA_DIR / "chelsa_elev_mean.tif").exists(), reason="run scripts/36_fetch_chelsa.py")
def test_chelsa_grids_have_no_gaps_over_montenegro():
    # CHELSA covers land and sea here; its empty gdd10 cells (0 days above 10 C on the highest peaks) read 0
    bands, elev_mean, _ = layers._chelsa_grids()
    for key, band in bands.items():
        assert not np.isnan(band).any(), key
    assert not np.isnan(elev_mean).any()
    assert (bands["gdd10"][bands["ngd10"] == 0] == 0).all()

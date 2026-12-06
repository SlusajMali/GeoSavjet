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
    bands = {k: full(value) for k in ("tmin_coldest", "tmean_growing", "tmean_summer", "gdd10", "precip_annual",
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
    assert set(out) == {"tmin_coldest", "tmean_growing", "tmean_summer", "gdd10", "precip_annual", "precip_apr_oct",
                        "precip_sep"}
    assert out["tmin_coldest"][0, 0] == pytest.approx(3.5, abs=1e-4)
    assert out["tmean_growing"][0, 0] == pytest.approx(3.5, abs=1e-4)
    assert out["tmean_summer"][0, 0] == pytest.approx(3.5, abs=1e-4)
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


# ---- CORINE 2018 rock classes and HWSD v2 regional soil (plan 2026-12-06, Task B3) ----

def _hwsd_row(unit, seq, share, wrb4, root=3, drainage="I", caco3=0.0, layer="D1"):
    return {"HWSD2_SMU_ID": unit, "SEQUENCE": seq, "SHARE": share, "WRB2": wrb4[:2], "WRB4": wrb4,
            "ROOT_DEPTH": root, "DRAINAGE": drainage, "TCARBON_EQ": caco3, "LAYER": layer}


def test_hwsd_leptosol_share():
    # unit 10535 (data-layers report): Rendzic Leptosol 50 %, Chromic Cambisol 30 %, Chromic Luvisol 15 %,
    # Lithic Leptosol 5 % -> 0.55 Leptosol
    rows = [
        _hwsd_row(10535, 1, 50, "LPrz", root=3, drainage="I", caco3=26.5),
        _hwsd_row(10535, 2, 30, "CMcr", root=1, drainage="MW", caco3=0.0),
        _hwsd_row(10535, 3, 15, "LVcr", root=1, drainage="MW", caco3=0.0),
        _hwsd_row(10535, 4, 5, "LPli", root=4, drainage="I", caco3=0.0),
        _hwsd_row(10535, 1, 50, "LPrz", caco3=99.0, layer="D2"),  # deeper layers are not read
    ]
    out = layers.hwsd_unit_summary(rows)
    assert set(out) == {10535}
    unit = out[10535]
    assert unit["leptosol_share"] == pytest.approx(0.55)
    assert unit["caco3_pct"] == pytest.approx(0.5 * 26.5)  # share-weighted mean of D1
    assert unit["rootable_depth_class"] == 3  # class with the largest share: shallow 50 % against deep 45 %
    assert unit["drainage_class"] == "I"  # imperfect 55 % against moderately well 45 %


def test_hwsd_summary_ignores_missing_values():
    # HWSD marks a missing value with a negative number; it drops out of the mean instead of pulling it down
    rows = [_hwsd_row(1, 1, 60, "CMdy", root=1, caco3=10.0), _hwsd_row(1, 2, 40, "LVha", root=2, caco3=-9.0)]
    unit = layers.hwsd_unit_summary(rows)[1]
    assert unit["caco3_pct"] == pytest.approx(10.0)
    assert unit["leptosol_share"] == 0.0
    assert unit["rootable_depth_class"] == 1


def _write_tif(path, data, transform, crs, nodata):
    import rasterio
    with rasterio.open(path, "w", driver="GTiff", dtype=data.dtype, count=1, width=data.shape[1],
                       height=data.shape[0], crs=crs, transform=transform, nodata=nodata) as dst:
        dst.write(data, 1)


def _grid_20m(x0, y1, n=5):
    from affine import Affine
    return Affine(20, 0, x0, 0, -20, y1), (n, n)


def test_load_corine_nearest_and_nan_outside_coverage(tmp_path, monkeypatch):
    # 2 x 2 cells of 100 m: 332, 333, 231, no coverage. Outside coverage the class is NaN, never 0.
    from affine import Affine
    data = np.array([[332, 333], [231, np.nan]], dtype="float32")
    _write_tif(tmp_path / "corine.tif", data, Affine(100, 0, 500000, 0, -100, 4700000), layers.CRS, np.nan)
    monkeypatch.setattr(layers, "CORINE_TIF", tmp_path / "corine.tif")
    t, shape = _grid_20m(500000, 4700000, 10)
    out = layers.load_corine(t, shape)
    assert set(out) == {"corine"}
    c = out["corine"]
    assert c.shape == shape
    assert (c[:5, :5] == 332).all() and (c[:5, 5:] == 333).all() and (c[5:, :5] == 231).all()
    assert np.isnan(c[5:, 5:]).all()


def test_load_hwsd_maps_units_and_leaves_no_unit_nan(tmp_path, monkeypatch):
    # 2 x 2 HWSD cells (EPSG:4326, 30 arc-seconds): a known unit, a unit missing from the table, no data, known
    from affine import Affine
    from pyproj import Transformer
    ids = np.array([[10535, 77], [65535, 10545]], dtype="uint16")
    t4326 = Affine(1 / 120, 0, 19.0, 0, -1 / 120, 42.5)
    _write_tif(tmp_path / "units.tif", ids, t4326, "EPSG:4326", 65535)
    (tmp_path / "units.csv").write_text(
        "unit,leptosol_share,rootable_depth_class,caco3_pct,drainage_class,cells_me\n"
        "10535,0.55,3,13.25,I,6465\n10545,0.0,1,,MW,3351\n", encoding="utf-8")
    monkeypatch.setattr(layers, "HWSD_TIF", tmp_path / "units.tif")
    monkeypatch.setattr(layers, "HWSD_CSV", tmp_path / "units.csv")
    layers._hwsd_table.cache_clear()
    to_utm = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True).transform
    centre = lambda col, row: to_utm(19.0 + (col + 0.5) / 120, 42.5 - (row + 0.5) / 120)
    out = {}
    for name, (col, row) in {"known": (0, 0), "absent": (1, 0), "nodata": (0, 1), "deep": (1, 1)}.items():
        x, y = centre(col, row)
        out[name] = layers.load_hwsd(Affine(20, 0, x - 10, 0, -20, y + 10), (1, 1))
    layers._hwsd_table.cache_clear()
    assert set(out["known"]) == {"hwsd_leptosol", "hwsd_caco3", "hwsd_depth_class"}
    assert out["known"]["hwsd_leptosol"][0, 0] == pytest.approx(0.55)
    assert out["known"]["hwsd_caco3"][0, 0] == pytest.approx(13.25)
    assert out["known"]["hwsd_depth_class"][0, 0] == 3
    assert out["deep"]["hwsd_leptosol"][0, 0] == 0.0
    assert np.isnan(out["deep"]["hwsd_caco3"][0, 0])  # empty CaCO3 stays unknown
    for name in ("absent", "nodata"):
        for key, a in out[name].items():
            assert np.isnan(a[0, 0]), (name, key)


def _soil_stack(corine):
    n = len(corine)
    z = lambda v: np.full((1, n), v, dtype="float32")
    return {"elevation": z(300.0), "slope": z(5.0), "northness": z(0.0), "class": z(40.0),
            "share_tree": z(0.0), "share_crop": z(1.0), "share_built": z(0.0), "share_water": z(0.0),
            "corine": np.array([corine], dtype="float32")}


def test_corine_nan_counts_as_missing_and_index_is_not_zero():
    # orchestrator check: a cell outside CORINE coverage loses the rock criterion (missing_count 1) and keeps the
    # index of its other criteria, it never reads 0 because of the gap
    from geosavjet import scoring
    crop = {"id": "test", "criteria": {
        "slope": {"ideal": [0, 4], "s1": [0, 8], "s2": [0, 15], "s3": [0, 25], "n": [0, 40]},
        "rock": {}}}
    stack = _soil_stack([np.nan, 231.0, 332.0])
    missing = scoring.missing_count(stack, crop)
    assert missing.tolist() == [[1, 0, 0]]
    index, ratings, _ = scoring.score_cells_v2(stack, crop)
    slope_only = scoring.rate(np.array([5.0]), crop["criteria"]["slope"])[0]
    assert index[0, 0] == pytest.approx(slope_only, abs=1e-3) and index[0, 0] > 0
    assert index[0, 1] == pytest.approx(slope_only, abs=1e-3)  # other class rates 100
    assert index[0, 2] == 0.0  # bare rock 332 = N


@pytest.mark.skipif(not (layers.CORINE_TIF.exists() and layers.HWSD_TIF.exists() and layers.HWSD_CSV.exists()),
                    reason="run scripts/37_fetch_corine_hwsd.py")
def test_era5_stack_has_corine_and_hwsd():
    window, _, mask = layers.municipality_window("niksic", 20)
    window = layers.Window(window.col_off, window.row_off, 300, 200)
    stack, _ = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
    for key in ("corine", "hwsd_leptosol", "hwsd_caco3", "hwsd_depth_class"):
        assert stack[key].shape == stack["elevation"].shape, key
    assert np.isfinite(stack["corine"]).mean() > 0.99  # Nikšić lies inside CORINE coverage
    lep = stack["hwsd_leptosol"][np.isfinite(stack["hwsd_leptosol"])]
    assert lep.size and (lep >= 0).all() and (lep <= 1).all()


def test_hwsd_open_water_is_not_a_soil():
    # a unit of open water has no soil: no summary, so its cells stay NaN; water inside a soil unit drops out
    rows = [_hwsd_row(32091, 1, 100, "WR", root=1, drainage=None, caco3=-1.0),
            _hwsd_row(2, 1, 50, "LPli"), _hwsd_row(2, 2, 50, "WR")]
    out = layers.hwsd_unit_summary(rows)
    assert 32091 not in out
    assert out[2]["leptosol_share"] == 1.0


# ---- mask v2 (plan 2026-12-06 Task B7): reason and label rasters read into the stack ----

def _mask_tifs(tmp_path, reason, label=None):
    import rasterio
    from rasterio.transform import from_origin

    t = from_origin(365000.0, 4800000.0, 20, 20)
    coarse = np.zeros((reason.shape[0] // 5, reason.shape[1] // 5), "uint8")  # terrain.tif stand-in, 100 m grid
    with rasterio.open(tmp_path / "terrain.tif", "w", driver="GTiff", width=coarse.shape[1], height=coarse.shape[0],
                       count=1, dtype="uint8", crs=layers.CRS, transform=from_origin(365000.0, 4800000.0, 100, 100)) as dst:
        dst.write(coarse, 1)
    for name, a in (("reason_20m.tif", reason), ("label_20m.tif", reason * 0 if label is None else label)):
        with rasterio.open(tmp_path / name, "w", driver="GTiff", width=a.shape[1], height=a.shape[0], count=1,
                           dtype="uint8", crs=layers.CRS, transform=t) as dst:
            dst.write(a.astype("uint8"), 1)
    return t


def test_load_mask_v2_reads_the_window(tmp_path, monkeypatch):
    reason = np.arange(60, dtype="uint8").reshape(6, 10) % 9
    label = (reason + 1) % 7
    t = _mask_tifs(tmp_path, reason, label)
    monkeypatch.setattr(layers, "MASK_V2_DIR", tmp_path)
    win = layers.Window(2, 1, 5, 3)
    out = layers.load_mask_v2(layers.window_transform(win, t), win)
    assert set(out) == {"mask_reason", "mask_label"}
    assert out["mask_reason"].dtype == np.uint8 and out["mask_label"].dtype == np.uint8
    assert np.array_equal(out["mask_reason"], reason[1:4, 2:7])
    assert np.array_equal(out["mask_label"], label[1:4, 2:7])


def test_load_mask_v2_refuses_a_window_on_another_grid(tmp_path, monkeypatch):
    t = _mask_tifs(tmp_path, np.zeros((6, 10), "uint8"))
    monkeypatch.setattr(layers, "MASK_V2_DIR", tmp_path)
    win = layers.Window(2, 1, 5, 3)
    with pytest.raises(ValueError, match="grid"):
        layers.load_mask_v2(layers.window_transform(win, t) @ layers.Affine.translation(0.5, 0), win)


def test_load_mask_v2_refuses_a_window_beyond_the_mask(tmp_path, monkeypatch):
    t = _mask_tifs(tmp_path, np.zeros((6, 10), "uint8"))
    monkeypatch.setattr(layers, "MASK_V2_DIR", tmp_path)
    win = layers.Window(2, 1, 5, 9)  # 9 rows from row 1, the mask has 6
    with pytest.raises(ValueError, match="smaller"):
        layers.load_mask_v2(layers.window_transform(win, t), win)


def test_load_mask_v2_missing_file_stops_with_the_script_name(tmp_path, monkeypatch):
    monkeypatch.setattr(layers, "MASK_V2_DIR", tmp_path / "none")
    with pytest.raises(FileNotFoundError, match="35_build_mask_v2"):
        layers.load_mask_v2(layers.Affine.identity(), layers.Window(0, 0, 2, 2))


@pytest.mark.parametrize("masked, expected", [(13, True), (12, False)])
def test_overview_mask_majority(tmp_path, monkeypatch, masked, expected):
    reason = np.zeros((10, 15), "uint8")  # 2 x 3 cells of 100 m
    block = np.zeros(25, "uint8")
    block[:masked] = 6
    reason[5:10, 5:10] = block.reshape(5, 5)  # 100 m cell (1, 1)
    reason[0:5, 0:5] = 2  # 100 m cell (0, 0) fully masked
    _mask_tifs(tmp_path, reason)
    monkeypatch.setattr(layers, "MASK_V2_DIR", tmp_path)
    monkeypatch.setattr(layers, "RASTER_DIR", tmp_path)
    out = layers.overview_mask()
    assert out.shape == (2, 3) and out.dtype == bool
    assert out[1, 1] == expected and out[0, 0]
    assert int(out.sum()) == 1 + expected
    assert np.array_equal(layers.overview_mask(band_rows=1), out)  # band size does not change the result
    assert np.array_equal(layers.overview_mask(layers.Window(1, 1, 2, 1)), out[1:2, 1:3])


def test_overview_mask_refuses_a_misaligned_mask_grid(tmp_path, monkeypatch):
    _mask_tifs(tmp_path, np.zeros((10, 15), "uint8"))
    (tmp_path / "terrain.tif").unlink()
    import rasterio
    from rasterio.transform import from_origin
    with rasterio.open(tmp_path / "terrain.tif", "w", driver="GTiff", width=3, height=2, count=1, dtype="uint8",
                       crs=layers.CRS, transform=from_origin(365040.0, 4800000.0, 100, 100)) as dst:  # shifted origin
        dst.write(np.zeros((2, 3), "uint8"), 1)
    monkeypatch.setattr(layers, "MASK_V2_DIR", tmp_path)
    monkeypatch.setattr(layers, "RASTER_DIR", tmp_path)
    with pytest.raises(ValueError, match="origin"):
        layers.overview_mask()


def test_load_stack_20m_carries_the_mask_v2():
    stack, _ = layers.load_stack(20, window=layers.Window(4000, 6000, 40, 30), with_ndvi=False)
    assert stack["mask_reason"].shape == stack["elevation"].shape
    assert stack["mask_reason"].dtype == np.uint8 and stack["mask_label"].dtype == np.uint8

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


def test_23_masks(masks):
    assert len(masks) == 23 and "bar" in masks and "niksic" in masks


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


def test_mountain_town_is_colder_than_capital():
    kol, km = climate_for("kolasin")
    pod, pm = climate_for("podgorica")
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

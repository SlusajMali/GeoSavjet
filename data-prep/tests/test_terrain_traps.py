"""Canyon detection on synthetic terrain (20 m cells). Canyon cells are 'nepristupačno': no score, no zones."""
import numpy as np
import pytest

from geosavjet import terrain_traps as tt
from geosavjet.config import load_config
from geosavjet.scoring import score_cells

CFG = load_config()
CANYON = CFG["canyon"]
CELL = 20.0


def v_canyon(depth=200.0, width=150.0, n=201):
    """Square grid with a straight north-south V canyon in the middle column; plateau elsewhere."""
    x = (np.arange(n) - n // 2) * CELL  # metres east of the canyon axis
    profile = np.minimum(depth, depth * np.abs(x) / (width / 2))
    return np.tile(profile, (n, 1)), n // 2


def broad_valley(width=3000.0, depth=100.0, wall=500.0, rows=120):
    """Flat valley floor `width` m wide, walls rising `depth` m over `wall` m, plateau beyond."""
    half = width / 2
    x = np.arange(-(half + wall + 1500), half + wall + 1500 + CELL, CELL)
    z = np.clip((np.abs(x) - half) / wall, 0.0, 1.0) * depth
    return np.tile(z, (rows, 1)), np.abs(x) <= half


def test_sky_view_is_one_on_a_flat_plain():
    sv = tt.sky_view(np.full((120, 120), 45.0), CELL)
    assert sv.shape == (120, 120)
    assert np.allclose(sv, 1.0)


def test_sky_view_is_low_at_the_bottom_of_a_narrow_canyon():
    z, mid = v_canyon()
    sv = tt.sky_view(z, CELL)
    assert sv[mid, mid] < 0.4  # walls of about 69 degrees on both sides
    assert sv[mid, 10] > 0.95  # the plateau far from the canyon is open
    assert np.all((sv >= 0.0) & (sv <= 1.0))


def test_cold_air_pool_is_high_in_a_canyon_and_near_zero_on_a_broad_valley_floor():
    z, mid = v_canyon()
    assert tt.cold_air_pool(z, CELL)[mid, mid] > 0.6
    valley, floor = broad_valley()
    assert tt.cold_air_pool(valley, CELL)[:, floor].max() < 0.05  # every floor cell, also at the foot of a wall
    assert tt.sky_view(valley, CELL)[:, floor].min() > 0.9  # and the floor is open to the sky


def test_canyon_mask_flags_the_canyon_and_not_the_broad_valley():
    z, mid = v_canyon()
    canyon = tt.canyon_mask(z, CELL, CANYON)
    assert canyon.dtype == bool and canyon.shape == z.shape
    assert canyon[20:-20, mid].all()  # the whole canyon floor, away from the open grid ends
    assert not canyon[:, :mid - 10].any() and not canyon[:, mid + 11:].any()  # the plateau is open
    valley, _ = broad_valley()
    assert not tt.canyon_mask(valley, CELL, CANYON).any()  # floor, walls and plateau of a broad valley
    assert not tt.canyon_mask(np.full((80, 80), 30.0), CELL, CANYON).any()  # a plain


def test_hillside_and_small_gully_are_not_canyons():
    x = np.arange(150) * CELL
    hillside = np.tile(np.tan(np.radians(25.0)) * x, (100, 1))  # an even 25 degree slope
    assert not tt.canyon_mask(hillside, CELL, CANYON).any()
    gully, _ = v_canyon(depth=30.0, width=60.0, n=151)  # a 30 m deep stream gully in the hills
    assert not tt.canyon_mask(gully, CELL, CANYON).any()


def test_canyon_mask_handles_the_grid_edge_and_nodata():
    # flat ground with a 1000 m wall in the last column: a cell in the first column is 119 cells from it,
    # beyond the 50-cell search radius, so it must see open sky (a wrap-around would put the wall next to it)
    z = np.zeros((5, 120))
    z[:, -1] = 1000.0
    sv, cold = tt.terrain_traps(z, CELL)
    assert np.allclose(sv[:, 0], 1.0) and np.allclose(cold[:, 0], 0.0)
    assert sv[:, -2].max() < 0.9  # next to the wall the sky is partly blocked
    assert not tt.canyon_mask(z, CELL, CANYON).any()
    # a canyon cut by the grid edge, grids smaller than the radius, one cell and an empty grid do not crash
    cut, mid = v_canyon(n=101)
    assert tt.canyon_mask(cut[:, mid - 3:], CELL, CANYON).shape == (101, 101 - mid + 3)
    for shape in ((3, 3), (1, 1), (1, 7), (0, 4)):
        tiny = np.arange(np.prod(shape), dtype="float64").reshape(shape)
        a, b = tt.terrain_traps(tiny, CELL)
        assert a.shape == shape and b.shape == shape
        assert np.all((a >= 0) & (a <= 1)) and np.all((b >= 0) & (b <= 1))
        assert tt.canyon_mask(tiny, CELL, CANYON).shape == shape
    # no data (sea, a hole in the elevation model) stays no data and is never a canyon
    z, mid = v_canyon(n=121)
    z[0:5, :] = np.nan
    z[mid + 30, mid] = np.nan
    sv, cold = tt.terrain_traps(z, CELL)
    assert np.isnan(sv[0:5]).all() and np.isnan(cold[0:5]).all() and np.isnan(sv[mid + 30, mid])
    assert np.isnan(sv[5:]).sum() == 1 and np.isnan(cold[5:]).sum() == 1
    canyon = tt.canyon_mask(z, CELL, CANYON)
    assert not canyon[0:5].any() and not canyon[mid + 30, mid] and canyon[mid, mid]
    layer = tt.canyon_layer(z, CELL, CANYON)
    assert np.isnan(layer[0:5]).all() and np.isnan(layer[mid + 30, mid]) and layer[mid, mid] == 1.0
    assert set(np.unique(layer[~np.isnan(layer)])) <= {0.0, 1.0}


def test_small_patches_are_not_marked():
    z, mid = v_canyon(n=101)
    big = tt.canyon_mask(z, CELL, CANYON)
    assert big.sum() * CELL * CELL >= CANYON["min_area_m2"]
    huge = dict(CANYON, min_area_m2=int(big.sum() * CELL * CELL) + 400)
    assert not tt.canyon_mask(z, CELL, huge).any()


def test_water_cells_are_never_canyon():
    z, mid = v_canyon(n=101)
    water = np.zeros(z.shape)
    water[:, mid] = 1.0  # a river or reservoir along the canyon floor
    layer = tt.canyon_layer(z, CELL, CANYON, share_water=water)
    assert (layer[:, mid] == 0.0).all() and layer[50, mid - 1] == 1.0


def test_water_limit_comes_from_config():
    z, mid = v_canyon(n=101)
    water = np.zeros(z.shape)
    water[:, mid] = 0.4  # a floor cell 40 % covered by water
    strict = tt.canyon_layer(z, CELL, dict(CANYON, water_share_max=0.3), share_water=water)
    loose = tt.canyon_layer(z, CELL, dict(CANYON, water_share_max=0.5), share_water=water)
    assert (strict[:, mid] == 0.0).all() and (loose[20:-20, mid] == 1.0).all()  # away from the open grid ends


def test_water_is_removed_before_small_patches_are_dropped():
    # water covers the whole canyon except a 3 x 3 block of floor and wall (9 cells = 3600 m2, under the
    # 4000 m2 minimum): that block must not stay marked as a lone fragment beside the river
    z, mid = v_canyon(n=101)
    assert tt.canyon_mask(z, CELL, CANYON)[49:52, mid - 1:mid + 2].all()
    water = np.ones(z.shape)
    water[49:52, mid - 1:mid + 2] = 0.0
    assert not tt.canyon_mask(z, CELL, CANYON, share_water=water).any()
    assert np.nansum(tt.canyon_layer(z, CELL, CANYON, share_water=water)) == 0.0


def ideal_cell(crop: dict, **over) -> dict[str, np.ndarray]:
    """One cropland cell where every crop factor is ideal for `crop`."""
    # optional ranges (the FAO ECOCROP crops have no elevation, coldest-month or humidity range) get any value
    mid = lambda key, other=0.0: sum(crop[key]["ideal"]) / 2 if key in crop else other  # noqa: E731
    base = dict(
        elevation=mid("elevation", 300.0), slope=3.0, northness=-1.0, ndvi=0.7, cls=40.0,
        tmin_coldest=crop["tmin_coldest"]["ideal"][0] + 1.0 if "tmin_coldest" in crop else 5.0,
        tmean_growing=mid("tmean_growing"), precip_annual=mid("precip_annual"), rh_growing=mid("rh_growing", 60.0),
        share_tree=0.0, share_crop=1.0, share_built=0.0, share_water=0.0,
    )
    base.update(over)
    out = {k: np.atleast_1d(np.asarray(v, dtype="float64")) for k, v in base.items()}
    out["class"] = out.pop("cls")
    return out


@pytest.mark.parametrize("crop_id", sorted(CFG["crops"]))
def test_canyon_cells_have_no_score_for_every_crop(crop_id):
    crop = CFG["crops"][crop_id]
    canyon, _ = score_cells(ideal_cell(crop, canyon=1.0), crop, CFG["weights"])
    open_ground, _ = score_cells(ideal_cell(crop, canyon=0.0), crop, CFG["weights"])
    no_layer, _ = score_cells(ideal_cell(crop), crop, CFG["weights"])
    assert np.isnan(canyon[0])  # no score at all, not a low one
    assert open_ground[0] >= 95.0 and no_layer[0] == open_ground[0]
    nodata, _ = score_cells(ideal_cell(crop, canyon=np.nan), crop, CFG["weights"])
    assert nodata[0] == open_ground[0]  # an unknown canyon value does not remove a score


# ---- Piva rule (owner, 2026-10-30): land within buffer_m of the seeded reservoir is canyon ----

def _lake_grid():
    """20 x 30 cells of 20 m: a connected lake (row 10, cols 2..12), a separate pond (rows 3..4, cols 20..21)."""
    share = np.zeros((20, 30), dtype="float32")
    share[10, 2:13] = 1.0
    share[3:5, 20:22] = 1.0
    return share


def test_reservoir_water_is_the_connected_part_that_holds_the_seed():
    share = _lake_grid()
    share[10, 13] = 0.5  # exactly the limit is land: "more than 50 % water"
    water = tt.reservoir_water(share, (10, 5), 0.5)
    assert water.sum() == 11
    assert water[10, 2:13].all() and not water[3:5, 20:22].any() and not water[10, 13]


def test_reservoir_water_seed_on_land_is_an_error():
    with pytest.raises(ValueError):
        tt.reservoir_water(_lake_grid(), (0, 0), 0.5)


def test_reservoir_water_seed_outside_the_array_is_an_error():
    with pytest.raises(ValueError):
        tt.reservoir_water(_lake_grid(), (50, 5), 0.5)


def test_buffer_land_marks_land_within_the_distance_only():
    share = _lake_grid()
    water = tt.reservoir_water(share, (10, 5), 0.5)
    land = share <= 0.5
    near = tt.buffer_land(water, land, 20.0, 100.0)  # 100 m = 5 cells
    assert near[5, 5] and near[15, 5]            # exactly 5 cells above / below the lake
    assert not near[4, 5] and not near[16, 5]    # 6 cells away
    assert near[10, 17] and not near[10, 18]     # 5 cells beyond the east end
    assert not near[10, 5]                       # water stays open
    assert not near[3:5, 20:22].any() and not near[5:8, 20:22].any()  # the other pond is not the reservoir
    assert not near[~land].any()


def test_buffer_land_respects_the_land_mask_and_a_euclidean_distance():
    water = np.zeros((9, 9), dtype=bool)
    water[4, 4] = True
    land = np.ones((9, 9), dtype=bool)
    land[4, 6] = False  # e.g. no elevation
    near = tt.buffer_land(water, land, 20.0, 40.0)  # 2 cells
    assert near[4, 2] and near[2, 4] and near[3, 3]    # (1,1) is 28 m away
    assert not near[4, 6]                             # not land
    assert not near[2, 2]                             # 2 diagonal = 57 m
    assert not near[4, 4]


def test_buffer_land_without_water_is_empty():
    near = tt.buffer_land(np.zeros((5, 5), dtype=bool), np.ones((5, 5), dtype=bool), 20.0, 100.0)
    assert not near.any()


# ---- 100 m overview rule (owner, 2026-10-30): 13 of 25 canyon cells close the 100 m cell ----

def test_block_canyon_needs_13_of_25():
    canyon = np.zeros((10, 10), dtype="float32")
    first = np.zeros(25, dtype="float32")
    first[:13] = 1
    canyon[0:5, 0:5] = first.reshape(5, 5)   # 13 -> inaccessible
    first[12] = 0
    canyon[0:5, 5:10] = first.reshape(5, 5)  # 12 -> still open
    canyon[5:10, 0:5] = 1            # 25
    out = tt.block_canyon(canyon)
    assert out.shape == (2, 2)
    assert out.tolist() == [[True, False], [True, False]]


def test_block_canyon_ignores_nan_and_pads_a_short_edge():
    canyon = np.full((7, 7), np.nan, dtype="float32")
    canyon[0:5, 0:5] = 0
    canyon[0:3, 0:5] = 1   # 15 canyon cells
    canyon[5:7, 0:7] = 1   # edge blocks: (1,0) has 10 real canyon cells, (1,1) has 4
    out = tt.block_canyon(canyon)
    assert out.shape == (2, 2)
    assert out[0, 0] and not out[0, 1] and not out[1, 0] and not out[1, 1]


def test_block_canyon_edge_block_can_close_with_13_real_cells():
    canyon = np.ones((5, 8), dtype="float32")  # second block has 5 x 3 = 15 real cells
    assert tt.block_canyon(canyon).tolist() == [[True, True]]

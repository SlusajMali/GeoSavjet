import geopandas as gpd
import numpy as np
from affine import Affine
from shapely.geometry import Point, box

from geosavjet import public_green as pg
from geosavjet.zones import find_zones

T = Affine(20, 0, 350000, 0, -20, 4700000)


def cells(r0, c0, r1, c1):
    """box over whole cells, rows r0..r1-1 and columns c0..c1-1"""
    return box(350000 + c0 * 20, 4700000 - r1 * 20, 350000 + c1 * 20, 4700000 - r0 * 20)


def frame(rows):
    cols = ["leisure", "landuse", "building", "amenity", "tourism", "shop", "office", "other_tags"]
    data = [{**dict.fromkeys(cols), **r} for r in rows]
    return gpd.GeoDataFrame(data, geometry="geometry", crs=32634)


def test_classify_keeps_private_gardens_and_farm_land_out():
    got = pg.classify(frame([
        {"leisure": "park", "geometry": cells(0, 0, 1, 1)},
        {"leisure": "garden", "geometry": cells(0, 1, 1, 2)},
        {"leisure": "garden", "other_tags": '"access"=>"private"', "geometry": cells(0, 2, 1, 3)},
        {"landuse": "meadow", "geometry": cells(0, 3, 1, 4)},
        {"landuse": "orchard", "geometry": cells(0, 4, 1, 5)},
        {"landuse": "grass", "geometry": cells(0, 5, 1, 6)},
        {"landuse": "cemetery", "geometry": cells(0, 6, 1, 7)},
        {"building": "apartments", "geometry": cells(1, 0, 2, 1)},
        {"building": "residential", "other_tags": '"building:levels"=>"5"', "geometry": cells(1, 1, 2, 2)},
        {"building": "residential", "other_tags": '"building:levels"=>"2"', "geometry": cells(1, 2, 2, 3)},
        {"building": "yes", "tourism": "hotel", "other_tags": '"building:levels"=>"6"', "geometry": cells(1, 3, 2, 4)},
        {"building": "house", "other_tags": '"building:levels"=>"4"', "geometry": cells(1, 4, 2, 5)},
        {"building": "yes", "other_tags": '"building:levels"=>"6"', "geometry": cells(1, 5, 2, 6)},
        {"building": "yes", "geometry": Point(350130, 4699970).buffer(6)},
    ]))
    assert list(got["hard"].index) == [0, 6]
    assert list(got["soft"].index) == [1, 5]
    assert list(got["apartments"].index) == [7, 8, 12]
    assert list(got["houses"].index) == [9, 11, 13]


def classes(**kw):
    return {k: gpd.GeoSeries(kw.get(k, []), crs=32634) for k in ("hard", "soft", "apartments", "houses")}


def test_mask_uses_the_cell_centre():
    half = box(350000, 4699980, 350009, 4700000)  # ends 1 m before the centre of cell (0, 0)
    assert not pg.build_mask(classes(hard=[half]), (3, 3), T).any()
    assert pg.build_mask(classes(hard=[cells(0, 0, 1, 1)]), (3, 3), T).sum() == 1


def test_apartment_ring_ends_at_30_m_and_a_house_yard_stays():
    flat = cells(5, 5, 6, 6)
    ring = pg.build_mask(classes(apartments=[flat]), (11, 11), T)
    assert ring[5, 4] and ring[5, 6] and not ring[5, 8]  # centres 10 m, 10 m and 50 m away
    house = [Point(350000 + 6.5 * 20, 4700000 - 5.5 * 20).buffer(5)]
    yard = pg.build_mask(classes(apartments=[flat], houses=house), (11, 11), T)
    assert not yard[5, 6] and yard[5, 4]


def test_yard_stays_in_grass_but_a_park_is_always_cut():
    house = [Point(350030, 4699970).buffer(4)]
    assert not pg.build_mask(classes(soft=[cells(0, 0, 3, 3)], houses=house), (3, 3), T)[1, 1]
    assert pg.build_mask(classes(hard=[cells(0, 0, 3, 3)], houses=house), (3, 3), T)[1, 1]


def test_cut_changes_only_masked_cells():
    q = np.arange(9, dtype="uint8").reshape(3, 3)
    m = np.zeros((3, 3), bool)
    m[1, 1] = True
    out = pg.cut(q, m)
    assert out[1, 1] == 255 and np.array_equal(out[~m], q[~m]) and out.dtype == np.uint8


def test_block_majority_needs_13_of_25():
    m = np.zeros((5, 10), bool)
    m[0, :5] = m[1, :5] = True
    m[2, :2] = True  # 12 cells of the first block
    assert not pg.block_majority(m).any()
    m[2, 2] = True
    assert pg.block_majority(m).tolist() == [[True, False]]


def grid():
    q = np.zeros((20, 20), "uint8")
    q[2:5, 2:13] = 80  # 33 cells, the park will split it
    q[10:14, 2:6] = 90  # stays whole
    return q


def listed(q):
    full = np.ones(q.shape)
    return find_zones(pg.as_scores(q), {"slope": full * 0.7}, full * 9, full * 20000, q != 255, T,
                      min_area_m2=2000, block_cells=20)


def test_recut_splits_a_zone_and_keeps_the_rest():
    q = grid()
    before = listed(q)
    m = np.zeros(q.shape, bool)
    m[:, 7] = True
    zones, total = pg.recut_zones(q, pg.cut(q, m), before, T, 2000, 20)
    assert total == 3 and [z["id"] for z in zones] == [1, 2, 3]
    assert sorted(z["cells"] for z in zones) == [15, 15, 16]
    whole = next(z for z in zones if z["cells"] == 16)
    assert {**whole, "id": 0} == {**next(z for z in before if z["cells"] == 16), "id": 0}
    piece = next(z for z in zones if z["cells"] == 15)
    assert piece["factor_means"] == {"slope": 0.7} and piece["mean_score"] == 80.0 and piece["confidence"] == "srednja"
    assert piece["newest_image_day"] == 20000 and piece["mean_n_clear"] == 9.0


def test_recut_without_a_cut_changes_nothing():
    q = grid()
    before = listed(q)
    assert pg.recut_zones(q, q, before, T, 2000, 20) == (before, len(before))


def test_recut_drops_a_piece_under_the_minimum_size_and_an_unlisted_zone():
    q = grid()
    before = listed(q)[:1]  # the build listed only the best one (33 cells x 80)
    m = np.zeros(q.shape, bool)
    m[2:5, 3:13] = True  # leaves 3 cells, under 2000 m2
    assert pg.recut_zones(q, pg.cut(q, m), before, T, 2000, 20) == ([], 1)


def test_centre_on_the_mask_moves_to_a_cell_of_the_zone():
    q = np.zeros((20, 20), "uint8")
    q[5:10, 5:10] = 80
    m = np.zeros(q.shape, bool)
    m[6:9, 6:9] = True  # a park in the middle: the ring around it has its centre on the park
    new = pg.cut(q, m)
    zones, _ = pg.recut_zones(q, new, listed(q), T, 2000, 20)
    assert m[pg.cell_of(zones[0]["centroid_lonlat"], T)]
    assert pg.move_centres(zones, m, new, T, 20) == 1
    assert new[pg.cell_of(zones[0]["centroid_lonlat"], T)] == 80


def test_built_mask_takes_every_building_and_built_land_but_not_residential_land():
    df = frame([
        {"building": "house", "geometry": cells(0, 0, 1, 1)},
        {"building": "yes", "geometry": cells(0, 1, 1, 2)},
        {"landuse": "industrial", "geometry": cells(0, 2, 1, 3)},
        {"landuse": "residential", "geometry": cells(1, 0, 3, 3)},
        {"leisure": "garden", "geometry": cells(0, 3, 1, 4)},
    ])
    m = pg.built_mask(df, (3, 4), T)
    assert m[0, :3].all() and not m[0, 3] and not m[1:].any()

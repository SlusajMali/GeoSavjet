import numpy as np
from shapely.geometry import box
from rasterio.transform import from_origin

from geosavjet.zones import find_zones, nearest_zone_from_border

T = from_origin(365000.0, 4750000.0, 20, 20)


def grid(blobs, shape=(20, 20), value=80.0):
    s = np.zeros(shape, dtype="float32")
    for r0, r1, c0, c1 in blobs:
        s[r0:r1, c0:c1] = value
    return s


def run(score, mask=None, n_clear=10.0, factors=None, **kwargs):
    mask = np.ones(score.shape, bool) if mask is None else mask
    f = factors or {"elevation": np.ones(score.shape), "slope": np.ones(score.shape)}
    return find_zones(score, f, np.full(score.shape, n_clear), np.full(score.shape, 20690.0), mask, T, **kwargs)


def test_two_blobs_two_zones():
    zones = run(grid([(1, 6, 1, 6), (10, 13, 10, 13)]))
    assert [z["cells"] for z in zones] == [25, 9]  # ranked by score x area
    assert zones[0]["area_m2"] == 25 * 400 and zones[0]["mean_score"] == 80.0


def test_zone_clipped_to_mask():
    mask = np.ones((20, 20), bool)
    mask[:, 10:] = False
    zones = run(grid([(1, 6, 8, 14)]), mask)
    assert zones[0]["cells"] == 5 * 2  # columns 8 and 9 only


def test_small_zone_low_confidence():
    assert run(grid([(1, 3, 1, 3)]))[0]["confidence"] == "niska"


def test_low_n_clear_lowers_confidence():
    big = grid([(1, 11, 1, 11)])  # 100 cells
    assert run(big, n_clear=10.0)[0]["confidence"] == "visoka"
    assert run(big, n_clear=2.0)[0]["confidence"] == "srednja"


def test_empty_when_nothing_above_threshold():
    assert run(grid([(1, 6, 1, 6)], value=50.0)) == []


def test_zone_fields():
    z = run(grid([(1, 6, 1, 6)]))[0]
    assert set(z) >= {"id", "centroid_lonlat", "bbox_lonlat", "newest_image_day", "mean_n_clear", "factor_means"}
    lon, lat = z["centroid_lonlat"]
    assert 18.0 < lon < 20.5 and 41.5 < lat < 43.7
    assert z["newest_image_day"] == 20690.0 and z["factor_means"]["elevation"] == 1.0


def test_find_zones_drops_zones_below_min_area():
    score = grid([(1, 2, 1, 3), (10, 12, 10, 13)])  # 2 cells = 800 m2 and 6 cells = 2400 m2
    assert [z["area_m2"] for z in run(score)] == [2400, 800]  # no minimum by default
    zones = run(score, min_area_m2=2000)
    assert [z["area_m2"] for z in zones] == [2400]
    assert zones[0]["id"] == 1  # ranks count only the zones that are kept


def test_zone_exactly_at_min_area_is_kept():
    score = grid([(10, 12, 10, 13)])  # 6 cells = 2400 m2
    assert len(run(score, min_area_m2=2400)) == 1
    assert run(score, min_area_m2=2401) == []


def test_zone_flags_are_shares_of_the_zone_cells():
    score = grid([(1, 6, 1, 6)])  # 25 cells
    trees = np.zeros((20, 20), bool)
    trees[1:3, 1:6] = True  # 10 of the 25 cells
    osm = np.zeros((20, 20), bool)
    z = run(score, flags={"tree_share": trees, "osm_plantation_share": osm})[0]
    assert z["tree_share"] == 0.4 and z["osm_plantation_share"] == 0.0


def test_no_flags_no_flag_fields():
    z = run(grid([(1, 6, 1, 6)]))[0]
    assert "tree_share" not in z


def test_nearest_zone_is_measured_from_the_border_not_centre_to_centre():
    # "a" is 0..10 km wide. "far" has its centre 20 km away but a zone 1 km past a's eastern border;
    # "near" has its centre 15 km away and its only zone 8 km past the western border.
    borders = {"a": box(0, 0, 10_000, 10_000), "far": box(10_000, 0, 40_000, 10_000),
               "near": box(-25_000, 0, 0, 10_000)}
    points = {"a": [], "far": [(11_000, 5_000)], "near": [(-8_000, 5_000)]}
    assert nearest_zone_from_border(points, borders) == {"a": ("far", 1.0), "far": (None, None), "near": (None, None)}


def test_nearest_none_when_no_zones_anywhere():
    assert nearest_zone_from_border({"a": []}, {"a": box(0, 0, 1, 1)}) == {"a": (None, None)}


def test_block_cells_split_one_large_area():
    # one 20 x 20 good square, blocks of 8 cells: rows/cols 0-7, 8-15, 16-19 -> 3 x 3 = 9 zones
    zones = run(grid([(0, 20, 0, 20)]), block_cells=8)
    assert len(zones) == 9
    assert sorted(z["cells"] for z in zones) == sorted([64, 64, 32, 64, 64, 32, 32, 32, 16])
    assert sum(z["cells"] for z in zones) == 400


def test_block_cells_zero_keeps_one_zone():
    assert len(run(grid([(0, 20, 0, 20)]))) == 1


def test_rounded_score_counts_as_good():
    # 59.6 is written to the file as 60, so the browser calls it good: the build must agree
    zones = run(grid([(2, 5, 2, 5)], value=59.6))
    assert len(zones) == 1 and zones[0]["cells"] == 9


def test_zone_values_are_raw_means_without_gaps():
    score = grid([(1, 3, 1, 3)])  # 4 cells
    chill = np.full(score.shape, 50.0, dtype="float32")
    chill[1, 1] = 40.0
    chill[2, 2] = np.nan  # a cell without the layer does not pull the mean
    z = run(score, values={"chill_cp_p10": chill})[0]
    assert z["values"] == {"chill_cp_p10": round((40 + 50 + 50) / 3, 1)}
    assert "values" not in run(score)[0]

import numpy as np
from shapely.geometry import box
from rasterio.transform import from_origin

from geosavjet.scoring import CRITERION_CODES
from geosavjet.zones import (S1_THRESHOLD, S2_THRESHOLD, S3_THRESHOLD, _confidence, find_zones,
                             nearest_zone_from_border, target_mask)

T = from_origin(365000.0, 4750000.0, 20, 20)


def grid(blobs, shape=(20, 20), value=80.0):
    s = np.zeros(shape, dtype="float32")
    for r0, r1, c0, c1 in blobs:
        s[r0:r1, c0:c1] = value
    return s


def run(score, mask=None, ratings=None, limiting=None, **kwargs):
    mask = np.ones(score.shape, bool) if mask is None else mask
    r = {"elevation": np.full(score.shape, 90.0), "slope": np.full(score.shape, 95.0)} if ratings is None else ratings
    lim = np.zeros(score.shape, "uint8") if limiting is None else limiting
    return find_zones(score, r, lim, mask, T, **kwargs)


def test_thresholds():
    assert (S1_THRESHOLD, S2_THRESHOLD, S3_THRESHOLD) == (75.0, 50.0, 25.0)


def test_two_blobs_two_zones():
    zones = run(grid([(1, 6, 1, 6), (10, 13, 10, 13)]))
    assert [z["cells"] for z in zones] == [25, 9]  # ranked by score x area
    assert zones[0]["area_m2"] == 25 * 400 and zones[0]["mean_score"] == 80.0
    assert [z["class"] for z in zones] == ["S1", "S1"]


def test_s2_zone_listed_when_no_s1():
    zones = run(grid([(1, 6, 1, 6)], value=60.0))
    assert len(zones) == 1 and zones[0]["class"] == "S2"


def test_s1_ranks_first():
    score = grid([(10, 20, 0, 20)], value=60.0)  # 200 cells of S2
    score[1:3, 1:3] = 90.0  # 4 cells of S1
    zones = run(score)
    assert [(z["id"], z["class"], z["cells"]) for z in zones] == [(1, "S1", 4), (2, "S2", 200)]


def test_no_zone_below_50():
    assert run(grid([(1, 6, 1, 6)], value=49.0)) == []


def test_zone_excludes_class3_cells():
    # index 60 everywhere, but in the left half the slope rating is 45 (S3): the worst factor sets the class, so
    # those cells are S3 and never part of a zone
    score = grid([(1, 6, 1, 11)], value=60.0)
    slope = np.full(score.shape, 95.0)
    slope[:, :6] = 45.0
    zones = run(score, ratings={"slope": slope})
    assert len(zones) == 1 and zones[0]["cells"] == 5 * 5  # columns 6..10 only


def test_zone_class_s1_needs_mean_above_75_and_half_s1_cells():
    score = grid([(1, 3, 1, 6)], value=90.0)  # 10 cells, index S1
    slope = np.full(score.shape, 95.0)
    slope[1:3, 1:4] = 70.0  # 6 of 10 cells are S2 by their worst rating
    assert run(score, ratings={"slope": slope})[0]["class"] == "S2"
    slope[2, 1:4] = 95.0  # now 3 of 10 are S2, 7 of 10 S1
    assert run(score, ratings={"slope": slope})[0]["class"] == "S1"
    # mean index 76.0 with every cell S1 is S1; a zone of index 76 and 70 cells (mean 73) is S2
    mixed = grid([(1, 2, 1, 3)], value=76.0)
    assert run(mixed)[0]["class"] == "S1"
    mixed[1, 2] = 70.0
    assert run(mixed)[0]["class"] == "S2"


def test_zone_limiting_is_most_frequent_code():
    score = grid([(1, 3, 1, 6)])  # 10 cells
    lim = np.zeros(score.shape, "uint8")
    lim[1, 1:5] = CRITERION_CODES["slope"]  # 4 cells
    lim[2, 1:4] = CRITERION_CODES["ph"]  # 3 cells, 3 cells 0
    z = run(score, limiting=lim)[0]
    assert z["limiting"] == "slope"
    assert run(score)[0]["limiting"] is None  # nothing limits: code 0


def test_zone_limit_code_zero_never_outvotes_a_real_limit():
    score = grid([(1, 4, 1, 4)], value=70.0)  # 9 cells, S2
    lim = np.zeros(score.shape, "uint8")
    lim[1, 1:4] = CRITERION_CODES["slope"]  # 3 of 9 cells, 6 cells 0
    assert run(score, limiting=lim)[0]["limiting"] == "slope"


def test_s2_zone_without_coded_cell_names_its_lowest_rating():
    score = grid([(1, 4, 1, 4)], value=60.0)  # S2 from the product of near-S1 ratings, no cell coded
    assert run(score)[0]["limiting"] == "elevation"  # 90 < 95


def test_zone_clipped_to_mask():
    mask = np.ones((20, 20), bool)
    mask[:, 10:] = False
    zones = run(grid([(1, 6, 8, 14)]), mask)
    assert zones[0]["cells"] == 5 * 2  # columns 8 and 9 only


def test_small_zone_low_confidence():
    assert run(grid([(1, 3, 1, 3)]))[0]["confidence"] == "niska"


def test_confidence_missing_layers():
    assert _confidence(100, 0.0, 0.0) == "visoka"
    assert _confidence(100, 1.2, 0.0) == "srednja"
    assert _confidence(100, 1.6, 0.0) == "niska"  # rounds to 2
    assert _confidence(100, 0.0, 0.9) == "srednja"  # mostly Leptosol: at most srednja
    assert _confidence(100, 0.0, 0.79) == "visoka"
    assert _confidence(10, 0.0, 0.9) == "srednja"  # lowest of the three, not their sum
    assert _confidence(4, 0.0, 0.9) == "niska"


def test_confidence_from_missing_and_leptosol_grids():
    big = grid([(1, 11, 1, 11)])  # 100 cells
    assert run(big)[0]["confidence"] == "visoka"
    missing = np.zeros(big.shape, "uint8")
    missing[1:11, 1:7] = 2  # 60 cells with 2 missing -> mean 1.2
    assert run(big, missing=missing)[0]["confidence"] == "srednja"
    lept = np.full(big.shape, 0.9, dtype="float32")
    lept[0, 0] = np.nan
    assert run(big, leptosol=lept)[0]["confidence"] == "srednja"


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


def test_zone_fields():
    z = run(grid([(1, 6, 1, 6)]))[0]
    assert set(z) >= {"id", "class", "limiting", "confidence", "centroid_lonlat", "bbox_lonlat", "rating_means"}
    assert "mean_n_clear" not in z and "newest_image_day" not in z  # n_clear left confidence with NDVI
    lon, lat = z["centroid_lonlat"]
    assert 18.0 < lon < 20.5 and 41.5 < lat < 43.7
    assert z["rating_means"] == {"elevation": 90.0, "slope": 95.0}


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


def blobs(shape=(20, 20)):
    """classes and rounded scores (as read back from the .class.bin.gz / .bin.gz files)."""
    cls, score = np.zeros(shape, "uint8"), np.full(shape, 255, "uint8")
    return cls, score


def test_target_mask_s1_zones_of_headline_size_only():
    cls, score = blobs()
    cls[0:5, 0:5], score[0:5, 0:5] = 1, 90  # S1 zone, 25 cells = 1 ha at 20 m
    cls[0:5, 10:15], score[0:5, 10:15] = 2, 60  # S2 zone, 1 ha
    cls[10:13, 0:3], score[10:13, 0:3] = 1, 90  # S1 but only 9 cells
    s1 = target_mask(cls, score, block_cells=0, min_cells=25, s1_only=True)
    assert s1.sum() == 25 and s1[0:5, 0:5].all()
    both = target_mask(cls, score, block_cells=0, min_cells=25, s1_only=False)
    assert both.sum() == 50 and both[0:5, 10:15].all() and not both[10:13, 0:3].any()


def test_target_mask_uses_the_zone_class_rule_of_find_zones():
    cls, score = blobs()
    cls[0:5, 0:5], score[0:5, 0:5] = 1, 75  # mean not above 75: S2 zone
    cls[10:15, 0:5], score[10:15, 0:5] = 2, 80
    cls[10:12, 0:5] = 1  # 10 of 25 cells S1: under half, S2 zone
    assert not target_mask(cls, score, block_cells=0, min_cells=25, s1_only=True).any()
    assert target_mask(cls, score, block_cells=0, min_cells=25, s1_only=False).sum() == 50


def test_target_mask_splits_at_block_edges_like_find_zones():
    cls, score = blobs()
    cls[0:10, 0:10], score[0:10, 0:10] = 1, 90  # four 5 x 5 blocks of 25 cells
    assert target_mask(cls, score, block_cells=5, min_cells=25, s1_only=True).sum() == 100
    assert not target_mask(cls, score, block_cells=5, min_cells=26, s1_only=True).any()


def test_nearest_s2_only_municipality_gets_none_zero_zone_municipality_points_at_s1():
    borders = {"s2only": box(0, 0, 10_000, 10_000), "s1": box(10_000, 0, 20_000, 10_000),
               "none": box(-10_000, 0, 0, 10_000)}
    has = {"s2only", "s1"}
    targets = {"s2only": [], "s1": [(15_000, 5_000)], "none": []}
    res = nearest_zone_from_border(targets, borders, has)
    assert res["s2only"] == (None, None)  # has its own S2 zones: no nearest
    assert res["s1"] == (None, None)
    assert res["none"][0] == "s1" and res["none"][1] == 15.0


def test_block_cells_split_one_large_area():
    # one 20 x 20 good square, blocks of 8 cells: rows/cols 0-7, 8-15, 16-19 -> 3 x 3 = 9 zones
    zones = run(grid([(0, 20, 0, 20)]), block_cells=8)
    assert len(zones) == 9
    assert sorted(z["cells"] for z in zones) == sorted([64, 64, 32, 64, 64, 32, 32, 32, 16])
    assert sum(z["cells"] for z in zones) == 400


def test_block_cells_zero_keeps_one_zone():
    assert len(run(grid([(0, 20, 0, 20)]))) == 1


def test_rounded_score_counts_as_good():
    # 49.6 is written to the file as 50, so the browser calls it S2: the build must agree
    zones = run(grid([(2, 5, 2, 5)], value=49.6))
    assert len(zones) == 1 and zones[0]["cells"] == 9


def test_zone_values_are_raw_means_without_gaps():
    score = grid([(1, 3, 1, 3)])  # 4 cells
    chill = np.full(score.shape, 50.0, dtype="float32")
    chill[1, 1] = 40.0
    chill[2, 2] = np.nan  # a cell without the layer does not pull the mean
    z = run(score, values={"chill_cp_p10": chill})[0]
    assert z["values"] == {"chill_cp_p10": round((40 + 50 + 50) / 3, 1)}
    assert "values" not in run(score)[0]


def test_given_classes_decide_the_zone_cells():
    # Task B7: the build computes fao_class once and passes the same grid to find_zones and write_municipality
    score = grid([(1, 6, 1, 6)])
    classes = np.where(score > 0, 1, 4).astype("uint8")
    classes[1:6, 1:3] = 3  # the caller's grid says S3 here: those cells are no zone cells, whatever the score
    zones = run(score, classes=classes)
    assert [z["cells"] for z in zones] == [15]


def test_given_classes_must_match_the_grid():
    import pytest

    score = grid([(1, 6, 1, 6)])
    with pytest.raises(ValueError, match="shape"):
        run(score, classes=np.ones((3, 3), "uint8"))

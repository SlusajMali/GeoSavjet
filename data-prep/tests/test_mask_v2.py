import geopandas as gpd
import numpy as np
from affine import Affine
from shapely.geometry import LineString, Point, box

from geosavjet import mask_v2 as mv
from geosavjet import public_green as pg

T = Affine(20, 0, 350000, 0, -20, 4700000)


def cells(r0, c0, r1, c1):
    """box over whole cells, rows r0..r1-1 and columns c0..c1-1"""
    return box(350000 + c0 * 20, 4700000 - r1 * 20, 350000 + c1 * 20, 4700000 - r0 * 20)


def series(*geoms):
    return gpd.GeoSeries(list(geoms), crs=32634)


def polys(rows):
    cols = ["leisure", "landuse", "building", "amenity", "tourism", "shop", "office", "aeroway", "military",
            "man_made", "other_tags"]
    data = [{**dict.fromkeys(cols), **r} for r in rows]
    return gpd.GeoDataFrame(data, geometry="geometry", crs=32634)


def lines(rows):
    cols = ["highway", "waterway", "railway", "other_tags"]
    data = [{**dict.fromkeys(cols), **r} for r in rows]
    return gpd.GeoDataFrame(data, geometry="geometry", crs=32634)


def test_priority_park_wins_over_graveyard():
    park = cells(0, 0, 5, 5)
    graves = polys([{"amenity": "grave_yard", "geometry": cells(1, 1, 3, 3)},
                    {"amenity": "grave_yard", "geometry": cells(1, 6, 3, 8)}])
    geoms = {6: series(park), **mv.osm_reason_geoms(graves)}
    out = mv.burn_codes(geoms, mv.PRIORITY, (5, 9), T)
    assert out.dtype == np.uint8
    assert out[2, 2] == 6  # graveyard inside the national park
    assert out[2, 7] == 3  # graveyard outside the park
    assert out[0, 0] == 6 and out[4, 8] == 0


def test_priority_order_is_deterministic_for_every_pair():
    shape = (1, 1)
    for i, a in enumerate(mv.PRIORITY):
        for b in mv.PRIORITY[i + 1:]:
            geoms = {b: series(cells(0, 0, 1, 1)), a: series(cells(0, 0, 1, 1))}
            assert mv.burn_codes(geoms, mv.PRIORITY, shape, T)[0, 0] == a


def test_road_buffer_widths():
    road = LineString([(350000, 4699500), (350200, 4699500)])
    got = mv.road_buffers(lines([
        {"highway": "secondary", "geometry": road},
        {"highway": "secondary", "other_tags": '"width"=>"10"', "geometry": road},
        {"highway": "path", "geometry": road},
    ]))
    assert list(got.index) == [0, 1]
    half = [4699500 - g.bounds[1] for g in got]
    assert np.allclose(half, [3.25, 6.0])


def test_road_buffer_rail_and_unparsable_width():
    road = LineString([(350000, 4699500), (350200, 4699500)])
    got = mv.road_buffers(lines([
        {"railway": "rail", "geometry": road},
        {"highway": "track", "other_tags": '"width"=>"wide"', "geometry": road},
        {"highway": "motorway", "other_tags": '"width"=>"12 m"', "geometry": road},
        {"railway": "abandoned", "geometry": road},
    ]))
    assert list(got.index) == [0, 1, 2]
    half = [4699500 - g.bounds[1] for g in got]
    assert np.allclose(half, [mv.RAIL_WIDTH_M / 2 + 1, 2.25, 7.0])


def test_monastery_is_label_not_reason():
    df = polys([{"amenity": "monastery", "geometry": cells(0, 0, 2, 2)}])
    reason = mv.burn_codes(mv.osm_reason_geoms(df), mv.PRIORITY, (2, 2), T)
    label = mv.burn_codes(mv.osm_label_geoms(df), tuple(mv.LABELS), (2, 2), T)
    assert not reason.any()
    assert (label == 5).all()


def test_osm_reason_tags():
    df = polys([
        {"amenity": "place_of_worship", "geometry": cells(0, 0, 1, 1)},
        {"amenity": "school", "geometry": cells(0, 1, 1, 2)},
        {"aeroway": "runway", "geometry": cells(0, 2, 1, 3)},
        {"military": "barracks", "geometry": cells(0, 3, 1, 4)},
        {"landuse": "brownfield", "geometry": cells(0, 4, 1, 5)},
        {"man_made": "wastewater_plant", "geometry": cells(0, 5, 1, 6)},
        {"landuse": "industrial", "other_tags": '"power"=>"generator"', "geometry": cells(0, 6, 1, 7)},
        {"amenity": "cafe", "geometry": cells(0, 7, 1, 8)},
        {"landuse": "farmland", "other_tags": '"power"=>"line"', "geometry": cells(0, 8, 1, 9)},
    ])
    out = mv.burn_codes(mv.osm_reason_geoms(df), mv.PRIORITY, (1, 9), T)
    assert out[0].tolist() == [3, 4, 4, 4, 4, 4, 4, 0, 0]


def _old_build_mask(classes, shape, transform):
    """build_mask as it was before yard_cells was split out (geosavjet/public_green.py at 21c69f9)."""
    hard = pg._burn(classes["hard"], shape, transform)
    soft = pg._burn(classes["soft"], shape, transform) & ~hard
    soft[soft] = pg._distance(soft, transform, classes["houses"]) >= pg.YARD_M
    ring = pg._burn(classes["apartments"].buffer(pg.APARTMENT_RING_M), shape, transform) & ~hard & ~soft
    ring[ring] = pg._distance(ring, transform, classes["apartments"]) <= pg._distance(ring, transform, classes["houses"])
    return hard | soft | ring


def classes(**kw):
    return {k: gpd.GeoSeries(kw.get(k, []), crs=32634) for k in ("hard", "soft", "apartments", "houses")}


def fixtures():
    """the classes used in test_public_green.py, plus one where a grass yard lies in an apartment ring"""
    flat = cells(5, 5, 6, 6)
    house = Point(350000 + 6.5 * 20, 4700000 - 5.5 * 20).buffer(5)
    return [
        (classes(hard=[box(350000, 4699980, 350009, 4700000)]), (3, 3)),
        (classes(hard=[cells(0, 0, 1, 1)]), (3, 3)),
        (classes(apartments=[flat]), (11, 11)),
        (classes(apartments=[flat], houses=[house]), (11, 11)),
        (classes(soft=[cells(0, 0, 3, 3)], houses=[Point(350030, 4699970).buffer(4)]), (3, 3)),
        (classes(hard=[cells(0, 0, 3, 3)], houses=[Point(350030, 4699970).buffer(4)]), (3, 3)),
        # house edge 14 m from cell (5, 6): a grass yard, but the apartment block is only 10 m away
        (classes(soft=[cells(3, 3, 8, 8)], apartments=[flat], houses=[Point(350000 + 7.5 * 20, 4700000 - 5.5 * 20).buffer(6)],
                 hard=[cells(0, 0, 2, 2)]), (11, 11)),
    ]


def test_yard_cells_unchanged_build_mask():
    for cl, shape in fixtures():
        assert np.array_equal(pg.build_mask(cl, shape, T), _old_build_mask(cl, shape, T))
    cl, shape = fixtures()[-1]
    old = _old_build_mask(cl, shape, T)
    assert old[5, 6] and not old[5, 7] and not old[4, 7]  # the ring cuts the grass yard nearer the apartments


def test_yard_cells_are_kept_green_cells():
    for cl, shape in fixtures():
        yards = pg.yard_cells(cl, shape, T)
        assert yards.dtype == bool and yards.shape == shape
        assert not (yards & pg.build_mask(cl, shape, T)).any()
    cl, shape = fixtures()[4]
    yards = pg.yard_cells(cl, shape, T)
    assert yards[1, 1] and yards.sum() == 1  # the house edge is 16 m from the next cell centres, over YARD_M


def test_burn_codes_skips_empty_and_unlisted_codes():
    geoms = {3: series(), 4: gpd.GeoSeries([None], crs=32634), 9: series(cells(0, 0, 1, 1))}
    assert not mv.burn_codes(geoms, mv.PRIORITY, (2, 2), T).any()

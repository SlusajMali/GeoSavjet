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
    label = mv.burn_codes(mv.osm_label_geoms(df), mv.LABEL_ORDER, (2, 2), T)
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


# ---- Task A3: country mask rasters -------------------------------------------------------------------------------

import importlib.util  # noqa: E402
from pathlib import Path  # noqa: E402

import pytest  # noqa: E402

SCRIPT35 = Path(__file__).resolve().parents[1] / "scripts" / "35_build_mask_v2.py"
TOWN = "Građevinsko područje naselja - gradske površine"
VILLAGE = "Građevinsko područje naselja - seoske površine"


def _script35():
    spec = importlib.util.spec_from_file_location("build35", SCRIPT35)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_missing_ppcg_stops(tmp_path):
    out = tmp_path / "out"
    with pytest.raises(SystemExit) as e:
        _script35().main(["--sources", str(tmp_path), "--out", str(out)])
    assert e.value.code == 2
    assert not list(tmp_path.rglob("*.tif"))


def test_ppcg_without_town_land_stops(tmp_path):
    gpd.GeoDataFrame({"klasa": [VILLAGE]}, geometry=[cells(0, 0, 2, 2)], crs=32634).to_file(
        tmp_path / "ppcg_namjena.gpkg", layer="ppcg_namjena")
    out = tmp_path / "out"
    with pytest.raises(SystemExit) as e:
        _script35().main(["--sources", str(tmp_path), "--out", str(out)])
    assert e.value.code == 2
    assert not list(tmp_path.rglob("*.tif"))


def test_ppcg_split_repairs_geometry():
    bow = __import__("shapely").geometry.Polygon([(0, 0), (10, 10), (10, 0), (0, 10)])  # self-crossing
    df = gpd.GeoDataFrame({"klasa": [TOWN, VILLAGE, "Šumske površine"]},
                          geometry=[bow, cells(0, 0, 1, 1), cells(0, 1, 1, 2)], crs=32634)
    town, village = mv.ppcg_split(df)
    assert len(town) == 1 and town.is_valid.all() and town.area.iloc[0] == pytest.approx(50)
    assert len(village) == 1


def test_town_land_keeps_yards():
    shape = (12, 12)
    town = series(cells(0, 0, 10, 10))
    house = box(350000 + 2.5 * 20 - 6, 4700000 - 2.5 * 20 - 6, 350000 + 2.5 * 20 + 6, 4700000 - 2.5 * 20 + 6)
    garden = cells(2, 3, 5, 6)
    cl = classes(soft=[garden], houses=[house])
    yards = pg.yard_cells(cl, shape, T)
    out = mv.build_reason_raster({2: series(house)}, town, yards, shape, T, green=pg.build_mask(cl, shape, T))
    assert out.dtype == np.uint8
    assert out[2, 2] == 7  # the house cell: town land comes before buildings in PRIORITY
    assert out[2, 3] == 0  # garden cell 14 m from the house: a yard, it stays
    assert out[2, 4] == 7 and out[3, 3] == 7  # garden cells further away are town land
    assert out[0, 0] == 7 and out[9, 9] == 7
    assert out[11, 11] == 0 and out[10, 3] == 0  # outside the town
    assert (out[:10, :10] != 0).sum() == 99


def test_build_reason_raster_priority_and_green():
    shape = (3, 3)
    green = np.zeros(shape, dtype=bool)
    green[0, :] = True
    sources = {6: series(cells(0, 0, 1, 1)), 5: series(cells(0, 0, 3, 3))}
    out = mv.build_reason_raster(sources, series(), np.zeros(shape, dtype=bool), shape, T, green=green)
    assert out[0].tolist() == [6, 1, 1]  # park beats green, green beats road
    assert out[1].tolist() == [5, 5, 5]


def test_cemetery_landuse_is_graveyard():
    df = polys([{"landuse": "cemetery", "geometry": cells(0, 0, 1, 1)},
                {"landuse": "religious", "geometry": cells(0, 1, 1, 2)}])
    green = pg.build_mask(pg.classify(df), (1, 2), T)
    out = mv.build_reason_raster(mv.osm_reason_geoms(df), series(), np.zeros((1, 2), dtype=bool), (1, 2), T,
                                 green=green)
    assert out[0].tolist() == [3, 3]


def test_link_roads_take_parent_width():
    road = LineString([(350000, 4699500), (350200, 4699500)])
    got = mv.road_buffers(lines([{"highway": "primary_link", "geometry": road},
                                 {"highway": "tertiary_link", "geometry": road}]))
    half = [4699500 - g.bounds[1] for g in got]
    assert np.allclose(half, [4.5, 3.0])


def test_waterway_buffers():
    river = LineString([(350000, 4699500), (350200, 4699500)])
    got = mv.waterway_buffers(lines([
        {"waterway": "river", "other_tags": '"width"=>"8"', "geometry": river},
        {"waterway": "canal", "other_tags": '"width"=>"3,5"', "geometry": river},
        {"waterway": "river", "geometry": river},  # no width: water polygons and WorldCover cover it
        {"waterway": "stream", "other_tags": '"width"=>"2"', "geometry": river},
    ]))
    assert list(got.index) == [0, 1]
    assert np.allclose([4699500 - g.bounds[1] for g in got], [4.0, 1.75])


def test_protected_reason_and_labels():
    epa = gpd.GeoDataFrame({"vrsta_zp": ["Nacionalni park", "Strogi rezervat prirode", "Posebni rezervat prirode",
                                         "Park prirode", "Spomenik prirode", "Predio izuzetnih odlika"]},
                           geometry=[cells(0, i, 1, i + 1) for i in range(6)], crs=32634)
    reason, label = mv.protected_split(epa)
    assert list(reason.index) == [0, 1, 2]
    assert list(label.index) == [3, 4, 5]


ROAD = LineString([(350000, 4699500), (350200, 4699500)])


def test_road_buffer_skips_tunnels_and_covered_ways():
    got = mv.road_buffers(lines([
        {"highway": "primary", "other_tags": '"tunnel"=>"yes"', "geometry": ROAD},
        {"highway": "residential", "other_tags": '"tunnel"=>"building_passage"', "geometry": ROAD},
        {"highway": "track", "other_tags": '"tunnel"=>"culvert"', "geometry": ROAD},
        {"railway": "rail", "other_tags": '"tunnel"=>"yes"', "geometry": ROAD},
        {"highway": "service", "other_tags": '"covered"=>"yes"', "geometry": ROAD},
        {"highway": "secondary", "other_tags": '"tunnel"=>"no","covered"=>"no"', "geometry": ROAD},
    ]))
    assert len(got) == 1 and 4699500 - got.iloc[0].bounds[1] == pytest.approx(3.25)


def test_road_buffer_width_is_clipped():
    got = mv.road_buffers(lines([{"highway": "primary", "other_tags": '"width"=>"500"', "geometry": ROAD}]))
    assert 4699500 - got.iloc[0].bounds[1] == pytest.approx(16.0)


def test_road_buffer_non_unique_index():
    df = lines([{"highway": "path", "geometry": ROAD},
                {"highway": "secondary", "geometry": ROAD},
                {"highway": "track", "other_tags": '"width"=>"10"', "geometry": ROAD}])
    df.index = [7, 7, 7]
    got = mv.road_buffers(df)
    assert np.allclose([4699500 - g.bounds[1] for g in got], [3.25, 6.0])


def test_military_no_is_not_institution():
    df = polys([{"military": "no", "geometry": cells(0, 0, 1, 1)},
                {"military": "none", "geometry": cells(0, 1, 1, 2)},
                {"military": "yes", "geometry": cells(0, 2, 1, 3)}])
    assert mv.burn_codes(mv.osm_reason_geoms(df), mv.PRIORITY, (1, 3), T)[0].tolist() == [0, 0, 4]


def test_label_order_is_fixed_first_match():
    assert mv.LABEL_ORDER == (1, 2, 3, 4, 5, 6)
    assert mv.LABEL_ORDER == tuple(mv.LABELS)
    geoms = {c: series(cells(0, 0, 1, 1)) for c in (5, 3, 6)}
    assert mv.burn_codes(geoms, mv.LABEL_ORDER, (1, 1), T)[0, 0] == 3


# ---- review fixes for scripts/35 ---------------------------------------------------------------------------------

def _footprints(rows):
    return gpd.GeoDataFrame({"sources": [[{"dataset": d} for d in ds] if ds else None for ds, _ in rows]},
                            geometry=[g for _, g in rows], crs=32634)


def test_overture_houses_leave_out_osm_and_odd_sizes():
    house = box(0, 0, 10, 10)  # 100 m2
    df = _footprints([(["OpenStreetMap"], house), (["Microsoft ML Buildings"], house),
                      (["Microsoft ML Buildings", "OpenStreetMap"], house), (["Google Open Buildings"], house),
                      (["Microsoft ML Buildings"], box(0, 0, 5, 5)), (["Microsoft ML Buildings"], box(0, 0, 30, 30)),
                      (None, house)])
    assert list(_script35().overture_houses(df).index) == [1, 3, 6]


def test_read_overture_keeps_sources(tmp_path):
    path = tmp_path / "b.parquet"
    _footprints([(["OpenStreetMap"], cells(0, 0, 1, 1)), (["Microsoft ML Buildings"], cells(0, 1, 1, 2)),
                 (["OpenStreetMap"], box(0, 0, 10, 10))]).to_crs(4326).to_parquet(path)
    got = _script35().read_overture(path, (350000, 4699000, 351000, 4700000))
    assert got.crs.to_epsg() == 32634 and [s[0]["dataset"] for s in got["sources"]] == [
        "OpenStreetMap", "Microsoft ML Buildings"]


def test_read_ppcg_reprojects(tmp_path):
    gpd.GeoDataFrame({"klasa": [TOWN]}, geometry=[cells(0, 0, 2, 2)], crs=32634).to_crs(4326).to_file(
        tmp_path / "ppcg_namjena.gpkg", layer="ppcg_namjena")
    town, _ = _script35().read_ppcg(tmp_path)
    assert town.crs.to_epsg() == 32634 and town.area.iloc[0] == pytest.approx(1600, rel=1e-3)


def _world(tmp_path, monkeypatch, polys_n=2, lines_n=1, overture_n=1):
    """scripts/35 with every input replaced by a 6 x 6 synthetic one"""
    import rasterio

    m = _script35()
    grid, cover, pbf, parquet = (tmp_path / n for n in ("terrain.tif", "cover.tif", "x.pbf", "b.parquet"))
    for path in (grid, cover):
        with rasterio.open(path, "w", driver="GTiff", dtype="uint8", count=1, width=6, height=6, crs="EPSG:32634",
                           transform=T) as dst:
            dst.write(np.full((6, 6), 40, dtype="uint8"), 1)
    pbf.touch(), parquet.touch()
    src = tmp_path / "sources"
    src.mkdir()
    gpd.GeoDataFrame({"klasa": [TOWN]}, geometry=[cells(0, 0, 2, 2)], crs=32634).to_file(
        src / "ppcg_namjena.gpkg", layer="ppcg_namjena")
    gpd.GeoDataFrame({"vrsta_zp": ["Park prirode"], "nazivzpd": ["x"]}, geometry=[cells(5, 5, 6, 6)],
                     crs=32634).to_file(src / "epa_protected.gpkg")
    for name in ("wis_emerald", "wis_potential", "wis_water_protection"):
        gpd.GeoDataFrame({"a": [1]}, geometry=[cells(4, 4, 5, 5)], crs=32634).to_file(src / f"{name}.gpkg")
    gpd.GeoDataFrame({"a": [1]}, geometry=[cells(3, 3, 4, 4)], crs=32634).to_file(tmp_path / "plant.gpkg")
    corine = tmp_path / "corine.tif"
    with rasterio.open(corine, "w", driver="GTiff", dtype="float32", count=1, width=6, height=6, crs="EPSG:32634",
                       transform=T, nodata=np.nan) as dst:
        c = np.full((6, 6), 312, dtype="float32")  # forest
        c[0, 0] = 231  # pasture on town land
        dst.write(c, 1)
    for name, value in (("PBF", pbf), ("OVERTURE", parquet), ("GRID", grid), ("LANDCOVER", cover)):
        monkeypatch.setattr(m, name, value)
    monkeypatch.setattr(m.layers, "CORINE_TIF", corine)
    monkeypatch.setattr(m.layers, "PLANTATIONS", tmp_path / "plant.gpkg")
    monkeypatch.setattr(m.layers, "municipality_geometries", lambda: {"a": cells(0, 0, 6, 6)})
    full = ["leisure", "landuse", "building", "amenity", "tourism", "shop", "office", "aeroway", "military",
            "man_made", "other_tags"]
    p = gpd.GeoDataFrame([{**dict.fromkeys(full), "amenity": "school", "geometry": cells(2, 2, 3, 3)},
                          {**dict.fromkeys(full), "landuse": "farmland", "geometry": cells(1, 0, 2, 1)}],
                         geometry="geometry", crs=32634)
    li = lines([{"highway": "track", "geometry": LineString([(350000, 4699910), (350120, 4699910)])}])
    ov = _footprints([(["Microsoft ML Buildings"], cells(1, 4, 2, 5))])
    monkeypatch.setattr(m, "read_osm_polygons", lambda path: p.iloc[:polys_n])
    monkeypatch.setattr(m, "read_osm_lines", lambda path: li.iloc[:lines_n])
    monkeypatch.setattr(m, "read_overture", lambda path, bounds: ov.iloc[:overture_n])
    return m, ["--sources", str(src), "--out", str(tmp_path / "out")]


def test_build_writes_both_rasters(tmp_path, monkeypatch):
    m, argv = _world(tmp_path, monkeypatch)
    m.main(argv)
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["label_20m.tif", "reason_20m.tif", "report.json"]


@pytest.mark.parametrize("empty", ["polys_n", "lines_n", "overture_n"])
def test_empty_building_or_road_input_stops(tmp_path, monkeypatch, capsys, empty):
    m, argv = _world(tmp_path, monkeypatch, **{empty: 0})
    with pytest.raises(SystemExit) as e:
        m.main(argv)
    assert e.value.code == 2 and not (tmp_path / "out").exists()
    assert "empty" in capsys.readouterr().err


@pytest.mark.parametrize("locked", ["label", "reason"])
def test_failed_replace_keeps_partials_and_never_updates_reason_alone(tmp_path, monkeypatch, capsys, locked):
    m, argv = _world(tmp_path, monkeypatch)
    out = tmp_path / "out"
    out.mkdir()
    (out / "reason_20m.tif").write_bytes(b"old reason")
    (out / "label_20m.tif").write_bytes(b"old label")
    real = Path.replace

    def replace(self, target):
        if Path(target).name == f"{locked}_20m.tif":
            raise PermissionError("locked")
        return real(self, target)

    monkeypatch.setattr(Path, "replace", replace)
    with pytest.raises(SystemExit) as e:
        m.main(argv)
    assert e.value.code != 0
    assert (out / "reason_20m.tif").read_bytes() == b"old reason"
    assert (out / "reason_20m.partial.tif").exists()
    assert (out / "label_20m.partial.tif").exists() == (locked == "label")
    assert not (out / "report.json").exists()
    err = capsys.readouterr().err
    assert f"{locked}_20m.tif" in err and "partial" in err


def test_bands_do_not_change_the_result():
    m = _script35()
    house = box(350000 + 2.5 * 20 - 6, 4700000 - 1.5 * 20 - 6, 350000 + 2.5 * 20 + 6, 4700000 - 1.5 * 20 + 6)
    cl = classes(soft=[cells(2, 1, 5, 5)], houses=[house])  # house in row 1, garden from row 2
    sources = {2: series(house), 5: series(cells(5, 0, 6, 6))}
    town, labels = series(cells(0, 0, 4, 6)), {1: series(cells(0, 3, 6, 6))}

    def run(rows):
        parts = [m.burn_band(r0, min(rows, 6 - r0), 6, T, cl, sources, town, labels) for r0 in range(0, 6, rows)]
        return [np.vstack([p[i] for p in parts]) for i in (0, 1)]

    whole, banded = run(6), run(1)
    assert whole[0][2, 2] == 0 and whole[0][3, 2] == 7  # the yard next to the house stays, further garden does not
    assert np.array_equal(whole[0], banded[0]) and np.array_equal(whole[1], banded[1])


def test_plantation_in_town_land_stays_gradable():
    shape = (6, 6)
    town = series(cells(0, 0, 6, 6))
    plant = series(cells(0, 0, 4, 4))
    sources = {2: series(cells(1, 1, 2, 2)), 5: series(cells(2, 2, 3, 3)), 6: series(cells(3, 3, 4, 4))}
    out = mv.build_reason_raster(sources, town, np.zeros(shape, dtype=bool), shape, T, plantations=plant)
    assert out[0, 0] == 0  # plantation on town land: gradable
    assert out[1, 1] == 2 and out[2, 2] == 5  # building and road keep their reason
    assert out[3, 3] == 6  # national park keeps its reason
    assert out[5, 5] == 7 and out[0, 5] == 7 and out[4, 0] == 7  # other town land stays removed
    base = mv.build_reason_raster(sources, town, np.zeros(shape, dtype=bool), shape, T)
    assert base[0, 0] == 7  # without plantations nothing changes


def test_plantation_cells_kept_in_town_counts_only_cells_left_free():
    shape = (6, 6)
    town = series(cells(0, 0, 6, 6))
    plant = series(cells(0, 0, 2, 2))
    yards = np.zeros(shape, dtype=bool)
    yards[0, 0] = True  # a yard cell is kept by the yard rule, not by the plantation rule
    reason = mv.build_reason_raster({2: series(cells(1, 1, 2, 2))}, town, yards, shape, T, plantations=plant)
    assert mv.plantation_kept_cells(town, plant, yards, reason, shape, T).sum() == 2  # (0,1) and (1,0)


def test_corine_farmland_is_the_agricultural_classes():
    corine = np.array([[211, 222, 231, 244], [112, 142, 312, np.nan]], dtype="float32")
    assert mv.corine_farmland(corine).tolist() == [[True, True, True, True], [False, False, False, False]]


def test_farmland_on_town_land_stays_gradable():
    shape = (6, 6)
    town = series(cells(0, 0, 6, 6))
    farm = np.zeros(shape, dtype=bool)
    farm[:4, :4] = True
    sources = {2: series(cells(1, 1, 2, 2)), 4: series(cells(0, 3, 1, 4)), 5: series(cells(2, 2, 3, 3)),
               6: series(cells(3, 3, 4, 4))}
    out = mv.build_reason_raster(sources, town, np.zeros(shape, dtype=bool), shape, T, farmland=farm)
    assert out[0, 0] == 0  # a field on town land: gradable
    assert out[1, 1] == 2 and out[0, 3] == 4 and out[2, 2] == 5 and out[3, 3] == 6  # every other reason stays
    assert out[5, 5] == 7 and out[0, 5] == 7  # town land that is no field stays removed
    kept = mv.town_kept_cells(town, farm, np.zeros(shape, dtype=bool), out, shape, T)
    assert kept.sum() == 16 - 4  # field cells on town land left free: not the building, institution, road, park


def test_build_keeps_corine_and_osm_farmland_on_town_land(tmp_path, monkeypatch):
    import json

    import rasterio

    m, argv = _world(tmp_path, monkeypatch)
    m.main(argv)
    with rasterio.open(tmp_path / "out" / "reason_20m.tif") as src:
        reason = src.read(1)
    assert reason[0, 0] == 0  # CORINE pasture on town land
    assert reason[1, 0] == 0  # OSM landuse=farmland on town land
    assert reason[0, 1] == 7 and reason[1, 1] == 7  # town land under forest stays removed
    report = json.loads((tmp_path / "out" / "report.json").read_text(encoding="utf-8"))
    assert report["farmland_kept_in_town_ha"] == 0.1  # 2 cells of 400 m2 (rounded to 0.1 ha)

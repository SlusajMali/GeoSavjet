import json

from geosavjet.boundaries import build_boundaries, osm_slugs


def test_has_one_feature_per_municipality_with_matching_slugs():
    fc = build_boundaries()
    slugs = {f["properties"]["slug"] for f in fc["features"]}
    assert len(fc["features"]) == 25
    assert slugs == set(osm_slugs())
    assert {"tuzi", "zeta", "podgorica", "gusinje", "petnjica"} <= slugs


def test_features_carry_display_names_and_stay_inside_montenegro():
    fc = build_boundaries()
    names = {f["properties"]["slug"]: f["properties"]["name"] for f in fc["features"]}
    assert names["niksic"] == "Nikšić"
    assert names["savnik"] == "Šavnik"
    for f in fc["features"]:
        rings = f["geometry"]["coordinates"]
        flat = [pt for poly in (rings if f["geometry"]["type"] == "MultiPolygon" else [rings]) for ring in poly for pt in ring]
        assert all(18.3 < lon < 20.5 and 41.7 < lat < 43.7 for lon, lat in flat)


def test_geoboundaries_fallback_still_builds_23_units():
    assert len(build_boundaries("geoboundaries")["features"]) == 23


def test_file_is_small_enough_for_the_web():
    assert len(json.dumps(build_boundaries(), separators=(",", ":"))) < 400_000

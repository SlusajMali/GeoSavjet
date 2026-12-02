import numpy as np

from geosavjet import roofs

DROP = {"ruins", "construction", "greenhouse", "shed", "roof", "church", "mosque"}


def test_kind_from_tags_only():
    assert roofs.building_kind({"building": "house"}, DROP) == "house"
    assert roofs.building_kind({"building": "apartments"}, DROP) == "apartments"
    assert roofs.building_kind({"building": "yes"}, DROP) == "other"
    assert roofs.building_kind({"building": "retail"}, DROP) == "other"


def test_dropped_buildings():
    for b in DROP:
        assert roofs.building_kind({"building": b}, DROP) is None
    assert roofs.building_kind({"building": "house", "ruins": "yes"}, DROP) is None
    assert roofs.building_kind({"name": "x"}, DROP) is None
    assert roofs.building_kind({"building": "no"}, DROP) is None


def test_parse_number():
    assert roofs.parse_number("12") == 12
    assert roofs.parse_number("12,5 m") == 12.5
    assert roofs.parse_number("high") is None
    assert roofs.parse_number(None) is None


def test_azimuth_is_folded_and_uses_longest_edge():
    east_west = [(0, 0), (0, 5), (20, 5), (20, 0), (0, 0)]  # long edge runs east: 90 degrees
    assert roofs.longest_edge_azimuth(east_west) == 90
    north_south = [(0, 0), (5, 0), (5, 20), (0, 20), (0, 0)]
    assert roofs.longest_edge_azimuth(north_south) == 0
    south_to_north_reversed = [(0, 20), (0, 0), (5, 0), (5, 20), (0, 20)]
    assert roofs.longest_edge_azimuth(south_to_north_reversed) == 0  # 180 folds to 0


def test_yield_lookup_and_nodata():
    meta = {"x0": 0.0, "y1": 1000.0, "cell_m": 100, "width": 10, "height": 10, "base": 600.0, "step": 4.0, "nodata": 255}
    grid = np.full((10, 10), 255, dtype="uint8")
    grid[0, 0] = 200  # 600 + 4 * 200 = 1400
    assert roofs.yield_at(grid, meta, 50, 950) == 1400
    assert roofs.yield_at(grid, meta, 250, 750) == 1400  # nearest valid cell within 2 cells
    assert roofs.yield_at(grid, meta, 850, 150) is None
    assert roofs.yield_at(grid, meta, -500, 950) is None  # outside the grid


def test_kwh_per_m2():
    assert roofs.kwh_per_m2(1400, 0.2, 0.4) == 112
    assert roofs.kwh_per_m2(None, 0.2, 0.4) is None


def test_cyrillic_names_become_latin():
    assert roofs.to_latin("Ђурђевића Тара") == "Đurđevića Tara"
    assert roofs.to_latin("Љешанска нахија") == "Lješanska nahija"
    assert roofs.place_name({"name": "Njeguši"}) == "Njeguši"
    assert roofs.place_name({"name": "Цетиње", "name:sr-Latn": "Cetinje"}) == "Cetinje"

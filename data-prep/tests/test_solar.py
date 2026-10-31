import json
from pathlib import Path

import numpy as np

from geosavjet import solar

CFG = json.loads((Path(__file__).resolve().parents[1] / "config" / "solar.json").read_text(encoding="utf-8"))["model"]
NO_HORIZON = np.zeros((solar.N_AZ, 1), dtype="float32")


def run(lat=42.4, elev=50.0, precip=1500.0, tilt=30.0, az=180.0, hor=NO_HORIZON):
    r = solar.plane_irradiation(np.array([lat]), np.array([elev]), np.array([precip]), np.array([14.0]), hor, tilt, az, CFG)
    return r["H_plane"].sum(), r["E"].sum()


def test_annual_irradiation_is_in_the_known_range_for_montenegro():
    h, e = run()
    assert 1500 < h < 2000  # kWh/m2 on a 30 deg south plane
    assert 1100 < e < 1600  # kWh per kWp


def test_south_30_beats_flat_and_north_facing():
    south = run(tilt=30, az=180)[0]
    assert south > run(tilt=0)[0] > run(tilt=30, az=0)[0]


def test_terrain_horizon_reduces_yield_and_a_wall_to_the_south_hurts_most():
    south_wall = np.zeros((solar.N_AZ, 1), dtype="float32")
    south_wall[10:15] = 30.0  # 150..210 deg blocked up to 30 deg elevation
    north_wall = np.zeros((solar.N_AZ, 1), dtype="float32")
    north_wall[[22, 23, 0, 1, 2]] = 30.0
    free = run()[1]
    assert run(hor=south_wall)[1] < run(hor=north_wall)[1] < free


def test_more_clouds_less_energy_and_higher_ground_more_clear_sky_light():
    assert run(precip=1500)[0] > 0
    wet = dict(CFG, cloud_a=CFG["cloud_a"] - 0.1)
    r = solar.plane_irradiation(np.array([42.4]), np.array([50.0]), np.array([1500.0]), np.array([14.0]), NO_HORIZON, 30.0, 180.0, wet)
    assert r["H_plane"].sum() < run()[0]
    ghi_low, _ = solar.clear_sky_ineichen(np.array([0.8]), 1367.0, np.array([0.0]), 3.0)
    ghi_high, _ = solar.clear_sky_ineichen(np.array([0.8]), 1367.0, np.array([2000.0]), 3.0)
    assert ghi_high > ghi_low


def test_horizon_of_a_peak_and_a_pit():
    dem = np.zeros((101, 101), dtype="float32")
    dem[50, 55] = 500.0  # a 500 m peak 500 m east of the centre cell
    h = solar.horizon_angles(dem)
    east = h[6, 50, 50]  # azimuth 90 deg = index 6
    assert 40 < east < 50  # atan(500 / 500) = 45 deg minus a little curvature
    assert h[18, 50, 50] < 1  # west is open

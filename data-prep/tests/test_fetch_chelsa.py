"""Tests for scripts/36_fetch_chelsa.py (range checks, grid checks, elev_mean rebuild). No network."""
import importlib.util
from pathlib import Path

import numpy as np
import pytest
import rasterio
from affine import Affine

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "36_fetch_chelsa.py"
GRID = Affine(0.5, 0, 18.0, 0, -0.5, 44.0)  # 6 x 6 cells
SHAPE = (6, 6)
BBOX = (18.0, 41.0, 21.0, 44.0)  # the whole grid


def _tif(path, data, transform=GRID, description=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(path, "w", driver="GTiff", dtype="float32", count=1, width=data.shape[1], height=data.shape[0],
                       crs="EPSG:4326", transform=transform, nodata=np.nan) as dst:
        dst.write(data.astype("float32"), 1)
        if description:
            dst.set_band_description(1, description)


@pytest.fixture
def chelsa(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("fetch36", SCRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    monkeypatch.setattr(m, "CHELSA_DIR", tmp_path / "chelsa")
    monkeypatch.setattr(m, "RASTER_DIR", tmp_path)
    monkeypatch.setattr(m, "SOURCE", str(tmp_path / "src"))
    monkeypatch.setattr(m, "BBOX", BBOX)
    monkeypatch.setattr(m, "VARIABLES", {"bio6": "bio6.tif", "pr_01": "pr_01.tif"})
    monkeypatch.setattr(m, "check_zabljak", lambda: None)
    monkeypatch.setattr(m.sys, "argv", ["36"])
    _tif(tmp_path / "src" / "bio6.tif", np.full(SHAPE, -3.0))
    _tif(tmp_path / "src" / "pr_01.tif", np.full(SHAPE, 100.0))
    _tif(tmp_path / "terrain_20m.tif", np.full(SHAPE, 800.0), description="elevation")
    (tmp_path / "chelsa").mkdir()
    return m


@pytest.mark.parametrize("name, value", [("bio6", 2701.0), ("tas_07", -41.0), ("pr_01", 1501.0), ("pr_12", -1.0),
                                         ("gdd10", 6001.0), ("gdd10", -1.0), ("bio6", np.nan)])
def test_implausible_values_are_not_written(chelsa, name, value):
    _tif(Path(chelsa.SOURCE) / "x.tif", np.full(SHAPE, value))
    with pytest.raises(ValueError, match=name):
        chelsa.fetch(name, "x.tif")
    assert not (chelsa.CHELSA_DIR / f"chelsa_{name}.tif").exists()


@pytest.mark.parametrize("name, value", [("bio6", -40.0), ("tas_07", 40.0), ("pr_11", 1500.0), ("gdd10", 6000.0),
                                         ("gdd10", 0.0), ("ngd10", 0.0)])
def test_plausible_values_are_written(chelsa, name, value):
    _tif(Path(chelsa.SOURCE) / "x.tif", np.full(SHAPE, value))
    chelsa.fetch(name, "x.tif")
    assert (chelsa.CHELSA_DIR / f"chelsa_{name}.tif").exists()


def _elev(m):
    with rasterio.open(m.CHELSA_DIR / "chelsa_elev_mean.tif") as src:
        return src.transform, src.shape


@pytest.mark.parametrize("transform, shape", [(Affine(0.5, 0, 17.0, 0, -0.5, 44.0), SHAPE), (GRID, (5, 6))])
def test_stale_elev_mean_is_rebuilt(chelsa, transform, shape):
    _tif(chelsa.CHELSA_DIR / "chelsa_elev_mean.tif", np.zeros(shape), transform)
    chelsa.main()
    assert _elev(chelsa) == (GRID, SHAPE)


def test_matching_elev_mean_is_kept(chelsa):
    _tif(chelsa.CHELSA_DIR / "chelsa_elev_mean.tif", np.full(SHAPE, 7.0))
    chelsa.main()
    with rasterio.open(chelsa.CHELSA_DIR / "chelsa_elev_mean.tif") as src:
        assert (src.read(1) == 7.0).all()


def test_kept_file_after_a_fetched_one_is_checked_against_the_grid(chelsa):
    _tif(chelsa.CHELSA_DIR / "chelsa_pr_01.tif", np.full((5, 6), 100.0))
    with pytest.raises(ValueError, match="pr_01"):
        chelsa.main()


def test_two_kept_files_on_different_grids_stop(chelsa):
    _tif(chelsa.CHELSA_DIR / "chelsa_bio6.tif", np.full(SHAPE, 1.0))
    _tif(chelsa.CHELSA_DIR / "chelsa_pr_01.tif", np.full((5, 6), 100.0))
    with pytest.raises(ValueError, match="pr_01"):
        chelsa.main()

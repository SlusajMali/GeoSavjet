"""Inputs of the solar model on the 100 m grid: terrain, climate, row latitudes and the cached terrain horizon."""
from __future__ import annotations

import numpy as np
from pyproj import Transformer

from geosavjet import layers, solar

DERIVED = layers.DATA_DIR / "derived" / "solar"
HORIZON_NPY = DERIVED / "horizon_100m_u8.npy"  # (24, H, W) uint8, half degrees


def load_grid():
    """(stack, transform): elevation, slope, northness, eastness, land cover and climate on the 100 m grid."""
    stack, transform = layers.load_stack(100, with_ndvi=False, with_climate=True)
    return stack, transform


def row_latitudes(transform, shape) -> np.ndarray:
    """Latitude of every row (centre column; the UTM distortion across Montenegro is below 0.05 deg)."""
    x = transform.c + transform.a * shape[1] / 2
    ys = transform.f + transform.e * (np.arange(shape[0]) + 0.5)
    _, lat = Transformer.from_crs(layers.CRS, "EPSG:4326", always_xy=True).transform(np.full(shape[0], x), ys)
    return np.asarray(lat)


def horizon(dem: np.ndarray) -> np.ndarray:
    """Terrain horizon in degrees, shape (24, H, W) float32. Computed once, cached as uint8 half-degrees."""
    if HORIZON_NPY.exists():
        return np.load(HORIZON_NPY).astype("float32") / 2.0
    DERIVED.mkdir(parents=True, exist_ok=True)
    h = solar.horizon_angles(dem)
    np.save(HORIZON_NPY, np.clip(np.rint(h * 2), 0, 255).astype("uint8"))
    return np.load(HORIZON_NPY).astype("float32") / 2.0

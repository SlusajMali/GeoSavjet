"""Canyon mask at real places, on small windows of the 20 m rasters (no build needed).
The expectations come from what these places are, not from tuning the model to pass."""
import numpy as np
import pytest
from pyproj import Transformer
from rasterio.windows import Window

from geosavjet import layers
from geosavjet.config import load_config

pytestmark = [pytest.mark.slow, pytest.mark.skipif(not (layers.RASTER_DIR / "terrain_20m.tif").exists(),
                                                   reason="terrain_20m.tif not exported")]
_TO_UTM = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True)
CANYON = load_config()["canyon"]
X0, Y1, CELL = 288300.0, 4824700.0, 20.0
HALF = 50  # cells: the window is 101 x 101 cells, about 2 km x 2 km around the point


def canyon_around(lon: float, lat: float) -> tuple[np.ndarray, float]:
    """(canyon layer of the 2 km window, value at the point)."""
    x, y = _TO_UTM.transform(lon, lat)
    col, row = int((x - X0) / CELL), int((Y1 - y) / CELL)
    layer, _ = layers.load_canyon(20, Window(col - HALF, row - HALF, 2 * HALF + 1, 2 * HALF + 1), CANYON)
    return layer, float(layer[HALF, HALF])


def test_kolasin_moraca_canyon_point_is_masked():  # Vasilije's example: no sun, cold air, not reachable
    layer, at_point = canyon_around(19.37729, 42.65872)
    assert at_point == 1.0
    assert np.nanmean(layer) > 0.1  # not a lone cell: a band of canyon around it (about 20 % of 2 km x 2 km)


PLAINS = {
    "cemovsko_polje": (19.28, 42.33),
    "plantaze": (19.20, 42.35),
    "zeta_plain": (19.17, 42.31),
    "niksic_field": (18.90, 42.78),
    "bar_olive_hills": (19.21047, 42.02508),  # centre of the best old Bar olive zone (above Dobra Voda)
}


@pytest.mark.parametrize("name", sorted(PLAINS))
def test_plains_and_farmland_are_at_most_2_percent_masked(name):
    layer, at_point = canyon_around(*PLAINS[name])
    assert at_point == 0.0
    assert np.nanmean(layer) <= 0.02

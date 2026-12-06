"""Fetch CHELSA v2.1 1981-2010 climatologies (Karger et al. 2017, CC0 1.0, doi 10.16904/envidat.228) for Montenegro.

Only a window over Montenegro (bbox 18.4, 41.8, 20.4, 43.6) is read from each global file, by HTTP range reads
(rasterio /vsicurl/), a few hundred kB per variable instead of the whole planet.

Output: DATA_DIR/raw/climate/chelsa/chelsa_<var>.tif (EPSG:4326, 30 arc-seconds, float32, physical units, NaN = no
data); an existing file is not fetched again (--force fetches all again):
  bio6           mean daily minimum temperature of the coldest month, deg C
  gdd10          heat sum above 10 C, whole year, deg C days
  ngd10          days above 10 C (layers.load_chelsa shifts gdd10 for elevation with it)
  tas_04..tas_10 monthly mean temperature, deg C
  pr_01..pr_12   monthly precipitation, mm
  elev_mean      mean Copernicus DEM elevation (terrain_20m.tif) inside each CHELSA cell, m; layers.load_chelsa
                 shifts the temperatures from it to the elevation of each 20 m cell
Then prints the coldest-month minimum the crop stack (load_stack era5=True) reads at the Žabljak station against
the ZHMS normal (docs/research/2026-12-05-data-layers.md, station check).

Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/36_fetch_chelsa.py [--force]
"""
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.warp import Resampling, reproject
from rasterio.windows import from_bounds
from rasterio.windows import transform as window_transform

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet.layers import CHELSA_DIR, RASTER_DIR  # noqa: E402

BASE = "https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010"
BBOX = (18.4, 41.8, 20.4, 43.6)  # west, south, east, north
# name in CHELSA_DIR -> path under BASE
VARIABLES = {
    "bio6": "bio/CHELSA_bio6_1981-2010_V.2.1.tif",
    "gdd10": "bio/CHELSA_gdd10_1981-2010_V.2.1.tif",
    "ngd10": "bio/CHELSA_ngd10_1981-2010_V.2.1.tif",
    **{f"tas_{m:02d}": f"tas/CHELSA_tas_{m:02d}_1981-2010_V.2.1.tif" for m in range(4, 11)},
    **{f"pr_{m:02d}": f"pr/CHELSA_pr_{m:02d}_1981-2010_V.2.1.tif" for m in range(1, 13)},
}
SOURCE = f"/vsicurl/{BASE}"
# plausible values by variable prefix: a file without its scale and offset tags (K x 10, mm x 10) falls outside
PLAUSIBLE = {"bio6": (-40.0, 40.0), "tas": (-40.0, 40.0), "pr": (0.0, 1500.0), "gdd10": (0.0, 6000.0)}
# ngd10 declares 0 as no data, but 0 days above 10 C is a real count on the highest peaks
ZERO_IS_VALUE = {"ngd10"}
# Žabljak station (NOAA ISD list, 1450 m) and its January mean minimum: ZHMS 1961-1990, and moved to 1981-2010 by the
# ERA5-Land change between the periods (data-layers report, station check table)
ZABLJAK = (19.133, 43.150, 1450.0)
ZABLJAK_ZHMS_1961_1990 = -8.8
ZABLJAK_ZHMS_1981_2010 = -8.1


def _profile(transform, shape) -> dict:
    return dict(driver="GTiff", dtype="float32", count=1, width=shape[1], height=shape[0], crs="EPSG:4326",
                transform=transform, nodata=np.nan, compress="deflate")


def check_range(name: str, data: np.ndarray) -> None:
    """Raises ValueError when `data` is all no data or outside PLAUSIBLE (variables not listed there pass)."""
    limits = PLAUSIBLE.get(name.split("_")[0])
    if np.isnan(data).all():
        raise ValueError(f"{name}: no data in the window, nothing written")
    if limits and (np.nanmin(data) < limits[0] or np.nanmax(data) > limits[1]):
        raise ValueError(f"{name}: values {np.nanmin(data):.1f}..{np.nanmax(data):.1f} outside the plausible "
                         f"{limits[0]:.0f}..{limits[1]:.0f}, nothing written (scale/offset tags missing?)")


def _same_grid(a: tuple, b: tuple) -> bool:
    return a[1] == b[1] and a[0].almost_equals(b[0], 1e-9)


def _grid_of(path: Path) -> tuple:
    with rasterio.open(path) as src:
        return src.transform, src.shape


def fetch(name: str, path: str) -> tuple:
    """Read the BBOX window of one CHELSA file, apply its scale and offset, write it; returns (transform, shape)."""
    with rasterio.open(f"{SOURCE}/{path}") as src:
        win = from_bounds(*BBOX, transform=src.transform).round_offsets().round_lengths()
        raw = src.read(1, window=win)
        scale, offset, nodata = src.scales[0], src.offsets[0], src.nodata
        transform = window_transform(win, src.transform)
    data = raw.astype("float64") * scale + offset
    if nodata is not None and name not in ZERO_IS_VALUE:
        data[raw == nodata] = np.nan
    if raw.dtype == np.uint16 and nodata is None:
        data[raw == np.iinfo(np.uint16).max] = np.nan
    out = data.astype("float32")
    check_range(name, out)
    with rasterio.open(CHELSA_DIR / f"chelsa_{name}.tif", "w", **_profile(transform, out.shape)) as dst:
        dst.write(out, 1)
    print(f"{name:7s} {out.shape} min {np.nanmin(out):9.2f} max {np.nanmax(out):9.2f} "
          f"no data {int(np.isnan(out).sum())}")
    return transform, out.shape


def elevation_mean(transform, shape) -> None:
    """Mean of the 20 m elevation inside each CHELSA cell (NaN where the DEM has no land)."""
    mean = np.full(shape, np.nan, dtype="float32")
    with rasterio.open(RASTER_DIR / "terrain_20m.tif") as terr:
        band = list(terr.descriptions).index("elevation") + 1
        reproject(rasterio.band(terr, band), mean, dst_transform=transform, dst_crs="EPSG:4326",
                  resampling=Resampling.average, src_nodata=np.nan, dst_nodata=np.nan)
    with rasterio.open(CHELSA_DIR / "chelsa_elev_mean.tif", "w", **_profile(transform, shape)) as dst:
        dst.write(mean, 1)
    print(f"elev_mean {shape} min {np.nanmin(mean):7.1f} max {np.nanmax(mean):7.1f} "
          f"cells without DEM {int(np.isnan(mean).sum())}")


def check_zabljak() -> None:
    from pyproj import Transformer
    from rasterio.windows import Window

    from geosavjet import layers

    lon, lat, station_m = ZABLJAK
    x, y = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True).transform(lon, lat)
    with rasterio.open(RASTER_DIR / "terrain_20m.tif") as src:
        col, row = (int(v) for v in ~src.transform * (x, y))
    win = Window(col - 60, row - 60, 121, 121)  # 2.4 km around the station, so the cold-air index has its margin
    stack, _ = layers.load_stack(20, window=win, with_ndvi=False, with_climate=True, era5=True)
    dem_m = float(stack["elevation"][60, 60])
    tmin = float(stack["tmin_coldest"][60, 60])
    at_station = tmin + layers.LAPSE * (station_m - dem_m)
    print(f"\nŽabljak station {lat:.3f} N {lon:.3f} E, station {station_m:.0f} m, DEM cell {dem_m:.0f} m")
    print(f"  stack tmin_coldest (CHELSA bio6, lapse-adjusted) at the DEM cell  {tmin:6.2f} C")
    print(f"  same, moved to the station elevation                               {at_station:6.2f} C")
    print(f"  ZHMS January mean minimum 1961-1990                                {ZABLJAK_ZHMS_1961_1990:6.2f} C")
    print(f"  ZHMS moved to 1981-2010 (ERA5-Land shift, report)                  {ZABLJAK_ZHMS_1981_2010:6.2f} C")
    diff = at_station - ZABLJAK_ZHMS_1981_2010
    print(f"  difference to the 1981-2010 station value {diff:+.2f} C -> {'OK' if abs(diff) < 1.0 else 'OVER 1 C'}")


def main() -> None:
    force = "--force" in sys.argv
    CHELSA_DIR.mkdir(parents=True, exist_ok=True)
    grid = None
    for name, path in VARIABLES.items():
        target = CHELSA_DIR / f"chelsa_{name}.tif"
        if target.exists() and not force:
            got = _grid_of(target)
            print(f"{name:7s} kept ({target.name})")
        else:
            got = fetch(name, path)
        if grid is not None and not _same_grid(got, grid):
            raise ValueError(f"{name}: window {got} differs from the first window {grid}")
        grid = got
    elev = CHELSA_DIR / "chelsa_elev_mean.tif"
    if force or not elev.exists() or not _same_grid(_grid_of(elev), grid):
        elevation_mean(*grid)
    check_zabljak()


if __name__ == "__main__":
    main()

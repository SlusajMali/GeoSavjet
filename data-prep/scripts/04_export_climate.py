"""Export climate grids (1 km) for Montenegro from Earth Engine.

Output: DATA_DIR/raw/climate/climate_1km.tif, EPSG:32634, 1000 m cells aligned with the
20 m grid (origin x0=288300, y1=4824700), bands:
  tmin_coldest   mean daily minimum temperature of the coldest month, deg C (WorldClim bio06)
  tmean_growing  mean temperature April-September, deg C (WorldClim monthly)
  tmean_annual   mean annual temperature, deg C (WorldClim bio01)
  precip_annual  annual precipitation, mm (WorldClim bio12)
  rh_growing     mean relative humidity April-September, % (ERA5-Land 2001-2020, about 11 km)
WorldClim is a 1960-1990 climate normal, not today's weather.
"""
import io
import os
import sys
from pathlib import Path

import ee
import numpy as np
import rasterio
import requests
from dotenv import load_dotenv
from rasterio.transform import from_origin

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
OUT = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw" / "climate"
CRS, X0, Y1, CELL, NX, NY = "EPSG:32634", 288300.0, 4824700.0, 1000.0, 161, 192


def climate_image() -> ee.Image:
    bio = ee.Image("WORLDCLIM/V1/BIO")
    monthly = ee.ImageCollection("WORLDCLIM/V1/MONTHLY").filter(ee.Filter.rangeContains("month", 4, 9))
    tgrow = monthly.select("tavg").mean().divide(10).rename("tmean_growing")

    def rh(img):
        t = img.select("temperature_2m").subtract(273.15)
        td = img.select("dewpoint_temperature_2m").subtract(273.15)
        e = lambda x: x.multiply(17.625).divide(x.add(243.04)).exp()
        return e(td).divide(e(t)).multiply(100).rename("rh").copyProperties(img, ["system:time_start"])

    era = (ee.ImageCollection("ECMWF/ERA5_LAND/MONTHLY_AGGR")
           .filterDate("2001-01-01", "2021-01-01")
           .filter(ee.Filter.calendarRange(4, 9, "month")).map(rh))
    return ee.Image.cat(
        bio.select("bio06").divide(10).rename("tmin_coldest"),
        tgrow,
        bio.select("bio01").divide(10).rename("tmean_annual"),
        bio.select("bio12").rename("precip_annual"),
        era.mean().rename("rh_growing"),
    ).toFloat()


def main() -> None:
    ee.Initialize(project=os.environ["EE_PROJECT"])
    OUT.mkdir(parents=True, exist_ok=True)
    region = ee.Geometry.Rectangle([X0, Y1 - NY * CELL, X0 + NX * CELL, Y1], proj=CRS, geodesic=False)
    url = climate_image().getDownloadURL({"format": "GEO_TIFF", "crs": CRS, "region": region, "scale": CELL})
    data = requests.get(url, timeout=600).content
    with rasterio.open(io.BytesIO(data)) as s:
        arr = s.read().astype("float32")
        t = s.transform
    arr[~np.isfinite(arr)] = np.nan
    # Earth Engine snaps its 1 km grid to round coordinates, so it is offset from our 20 m grid;
    # the loader resamples by coordinates, not by index
    names = ["tmin_coldest", "tmean_growing", "tmean_annual", "precip_annual", "rh_growing"]
    profile = dict(driver="GTiff", dtype="float32", count=len(names), width=arr.shape[2], height=arr.shape[1],
                   crs=CRS, transform=from_origin(t.c, t.f, CELL, CELL), nodata=np.nan, compress="deflate")
    with rasterio.open(OUT / "climate_1km.tif", "w", **profile) as dst:
        dst.write(arr)
        for i, n in enumerate(names, 1):
            dst.set_band_description(i, n)
    print("done", OUT / "climate_1km.tif", arr.shape)


if __name__ == "__main__":
    main()

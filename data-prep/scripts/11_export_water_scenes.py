"""Export per-day Sentinel-2 water statistics for every lake from Earth Engine (unpaid use).

Reads:  DATA_DIR/raw/water/lakes.geojson (from 10_extract_lakes.py), data-prep/config/water_lakes.json.
Writes: DATA_DIR/raw/water/scenes/<lake>_<year>.json (one file per lake and year; resumable).

For each lake and each Sentinel-2 granule (one row per image; 12_build_water_json.py merges rows of the
same day) it stores satellite INDICES computed over clear pixels only. Nothing here is a laboratory measurement.
  clear   pixels that are in the image, not cloud (CloudScore+ cs_cdf >= 0.60) and not shadow, snow/ice,
          saturated or cirrus (Scene Classification Layer 1, 3, 8, 9, 10, 11)
  water   clear pixels with MNDWI = (B3 - B11) / (B3 + B11) > 0   (surface-water extent)
  ice     pixels classified as snow/ice (SCL 11)
  ndci    median of NDCI = (B5 - B4) / (B5 + B4) over clear water pixels in the lake core
          (pixels where B4 + B5 < 0.01 are dropped: both bands near zero, the ratio is noise)
          (chlorophyll-a PROXY, red-edge ratio; not calibrated to mg/m3)
  red     median red reflectance B4 over the same pixels (turbidity PROXY)
Counts are pixels at `scale_m` metres. Run: 11_export_water_scenes.py [lake_id ...]
"""
import json
import os
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import ee
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RAW = DATA / "raw" / "water"
CFG = json.loads((ROOT / "data-prep" / "config" / "water_lakes.json").read_text(encoding="utf-8"))
CRS = "EPSG:32634"
CLEAR_MIN = 0.60  # same CloudScore+ threshold as 02_export_raster.py
FIRST_YEAR = 2019
MIN_REFL_SUM = 0.01  # B4 + B5 below this: both bands are near zero, the ratio is noise
BAD_SCL = [1, 3, 8, 9, 10, 11]  # saturated, cloud shadow, cloud (medium, high), thin cirrus, snow/ice


def last_complete_month_end(today=None):
    """Day after the last day of the last complete calendar month (exclusive end date)."""
    today = today or date.today()
    return today.replace(day=1)


def derive():
    """Return a function that turns one S2 image into the derived bands used for the statistics."""

    def f(im):
        b = lambda n: im.select(n).divide(10000)  # noqa: E731 - surface reflectance 0..1
        foot = im.select("B3").mask()
        scl = im.select("SCL")
        csv = im.select("cs_cdf").unmask(0)
        clear = foot.And(csv.gte(CLEAR_MIN)).And(scl.remap(BAD_SCL, [0] * len(BAD_SCL), 1).eq(1))
        mndwi = b("B3").subtract(b("B11")).divide(b("B3").add(b("B11")))
        water = clear.And(mndwi.gt(0))
        ndci = b("B5").subtract(b("B4")).divide(b("B5").add(b("B4"))).rename("ndci")
        red = b("B4").rename("red")
        wm = water.And(b("B4").gt(0))
        wn = wm.And(b("B4").add(b("B5")).gte(MIN_REFL_SUM))
        out = ee.Image.cat([
            foot.rename("foot"), clear.rename("clear"), water.rename("water"),
            scl.eq(11).rename("ice"),
            ndci.updateMask(wn), red.updateMask(wn),
        ]).toFloat()
        out = out.updateMask(foot)
        return out.set("day", im.date().format("YYYY-MM-dd")).set("gid", im.get("system:index"))

    return f


def build_col(geom, start, end):
    s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterDate(start, end).filterBounds(geom)
    cs = ee.ImageCollection("GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED").filterDate(start, end).filterBounds(geom)
    return s2.linkCollection(cs, ["cs_cdf"])


def fetch_year(lake, feat, start, end, retries=4):
    geom_outer = ee.Geometry(feat["outer"])
    geom_core = ee.Geometry(feat["core"])
    scale = lake["scale_m"]
    kw = dict(scale=scale, crs=CRS, maxPixels=1e9, bestEffort=False)
    col = build_col(geom_outer, start, end).map(derive())
    ones = ee.Image.constant(1)
    outer_px = ones.reduceRegion(ee.Reducer.sum(), geom_outer, **kw).get("constant")
    core_px = ones.reduceRegion(ee.Reducer.sum(), geom_core, **kw).get("constant")

    def per_image(im):
        counts = im.select(["foot", "clear", "water", "ice"]).unmask(0).reduceRegion(ee.Reducer.sum(), geom_outer, **kw)
        stats = im.select(["ndci", "red"]).reduceRegion(
            ee.Reducer.median().combine(ee.Reducer.count(), sharedInputs=True), geom_core, **kw)
        return ee.Feature(None, counts.combine(stats)).set("date", im.get("day")).set("gid", im.get("gid"))

    fc = col.map(per_image)
    for attempt in range(retries):
        try:
            res = ee.Dictionary({"outer_px": outer_px, "core_px": core_px, "rows": fc.toList(3000).map(lambda f: ee.Feature(f).toDictionary())}).getInfo()
            return res
        except Exception as e:  # noqa: BLE001 - retry any EE hiccup
            if attempt == retries - 1:
                raise
            print(f"   retry {attempt + 1} after: {str(e)[:150]}")
            time.sleep(8 * (attempt + 1))


def main():
    ee.Initialize(project=os.environ["EE_PROJECT"])
    only = set(sys.argv[1:])
    lakes = json.loads((RAW / "lakes.geojson").read_text(encoding="utf-8"))["features"]
    by_id = {f["properties"]["id"]: f for f in lakes}
    end_excl = last_complete_month_end()
    (RAW / "scenes").mkdir(parents=True, exist_ok=True)
    for lake in CFG["lakes"]:
        if only and lake["id"] not in only:
            continue
        feat = by_id[lake["id"]]
        for year in range(FIRST_YEAR, end_excl.year + 1):
            start = date(year, 1, 1)
            stop = min(date(year + 1, 1, 1), end_excl)
            if stop <= start:
                continue
            dest = RAW / "scenes" / f"{lake['id']}_{year}.json"
            if dest.exists() and json.loads(dest.read_text(encoding="utf-8")).get("to") == stop.isoformat():
                print(f"skip   {dest.name}")
                continue
            t0 = time.time()
            res = fetch_year(lake, feat, start.isoformat(), stop.isoformat())
            rows = sorted(res["rows"], key=lambda r: r["date"])
            payload = {"lake": lake["id"], "from": start.isoformat(), "to": stop.isoformat(), "scale_m": lake["scale_m"],
                       "outer_px": res["outer_px"], "core_px": res["core_px"], "rows": rows}
            dest.write_text(json.dumps(payload), encoding="utf-8")
            print(f"done   {dest.name}: {len(rows)} days, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()

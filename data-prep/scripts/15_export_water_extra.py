"""Export per-day Sentinel-2 statistics for the extra water bodies (more lakes, wide river stretches, sea strips).

Reads:  DATA_DIR/raw/water/extra.geojson (14_extract_water_extra.py). Earth Engine, unpaid use.
Writes: DATA_DIR/raw/water/scenes_extra/<body>_<year>.json (one file per body and year; resumable).
Same per-granule statistics as 11_export_water_scenes.py (clear / water / ice pixel counts, median NDCI and red over
clear water pixels), with two differences for the SEA: pixels with sun glint or bright foam are dropped (NIR band B8 above
0.03 or SWIR B11 above 0.02) and the reflectance floor is lower, because open water is much darker than a lake.
Nothing here is a laboratory measurement. Run: 15_export_water_extra.py [body_id ...]   (several processes can share the list).
"""
import json
import os
import sys
import time
from datetime import date
from pathlib import Path

import ee
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RAW = DATA / "raw" / "water"
CFG = json.loads((ROOT / "data-prep" / "config" / "water_extra.json").read_text(encoding="utf-8"))
CRS = "EPSG:32634"
CLEAR_MIN = 0.60
FIRST_YEAR = 2019
END_EXCL = date(2026, 10, 1)  # same last month (September 2026) as the first ten lakes
BAD_SCL = [1, 3, 8, 9, 10, 11]
SCALE = {c["id"]: c["scale_m"] for k in ("lakes", "rivers", "sea") for c in CFG[k]}


def derive(sea: bool):
    min_sum = 0.004 if sea else 0.01

    def f(im):
        b = lambda n: im.select(n).divide(10000)  # noqa: E731
        foot = im.select("B3").mask()
        scl = im.select("SCL")
        csv = im.select("cs_cdf").unmask(0)
        clear = foot.And(csv.gte(CLEAR_MIN)).And(scl.remap(BAD_SCL, [0] * len(BAD_SCL), 1).eq(1))
        mndwi = b("B3").subtract(b("B11")).divide(b("B3").add(b("B11")))
        water = clear.And(mndwi.gt(0))
        ndci = b("B5").subtract(b("B4")).divide(b("B5").add(b("B4"))).rename("ndci")
        red = b("B4").rename("red")
        wm = water.And(b("B4").gt(0))
        if sea:
            wm = wm.And(b("B8").lt(0.03)).And(b("B11").lt(0.02))
        wn = wm.And(b("B4").add(b("B5")).gte(min_sum))
        out = ee.Image.cat([
            foot.rename("foot"), clear.rename("clear"), water.rename("water"), scl.eq(11).rename("ice"),
            ndci.updateMask(wn), red.updateMask(wn),
        ]).toFloat().updateMask(foot)
        return out.set("day", im.date().format("YYYY-MM-dd")).set("gid", im.get("system:index"))

    return f


def fetch_year(feat, scale, sea, start, end, retries=9):
    geom_outer = ee.Geometry(feat["outer"])
    geom_core = ee.Geometry(feat["core"])
    kw = dict(scale=scale, crs=CRS, maxPixels=1e10, bestEffort=False)
    s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterDate(start, end).filterBounds(geom_outer)
    cs = ee.ImageCollection("GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED").filterDate(start, end).filterBounds(geom_outer)
    col = s2.linkCollection(cs, ["cs_cdf"]).map(derive(sea))
    ones = ee.Image.constant(1)
    outer_px = ones.reduceRegion(ee.Reducer.sum(), geom_outer, **kw).get("constant")
    core_px = ones.reduceRegion(ee.Reducer.sum(), geom_core, **kw).get("constant")

    def per_image(im):
        counts = im.select(["foot", "clear", "water", "ice"]).unmask(0).reduceRegion(ee.Reducer.sum(), geom_outer, **kw)
        stats = im.select(["ndci", "red"]).reduceRegion(ee.Reducer.median().combine(ee.Reducer.count(), sharedInputs=True), geom_core, **kw)
        return ee.Feature(None, counts.combine(stats)).set("date", im.get("day")).set("gid", im.get("gid"))

    fc = col.map(per_image)
    for attempt in range(retries):
        try:
            return ee.Dictionary({"outer_px": outer_px, "core_px": core_px, "rows": fc.toList(4000).map(lambda f: ee.Feature(f).toDictionary())}).getInfo()
        except Exception as e:  # noqa: BLE001
            if attempt == retries - 1:
                raise
            print(f"   retry {attempt + 1} after: {str(e)[:150]}", flush=True)
            time.sleep(12 * (attempt + 1))


def main():
    ee.Initialize(project=os.environ["EE_PROJECT"])
    only = set(sys.argv[1:])
    feats = {f["properties"]["id"]: f for f in json.loads((RAW / "extra.geojson").read_text(encoding="utf-8"))["features"]}
    (RAW / "scenes_extra").mkdir(parents=True, exist_ok=True)
    for bid, feat in feats.items():
        if only and bid not in only:
            continue
        sea = feat["properties"]["type"] == "sea"
        for year in range(FIRST_YEAR, END_EXCL.year + 1):
            start, stop = date(year, 1, 1), min(date(year + 1, 1, 1), END_EXCL)
            if stop <= start:
                continue
            dest = RAW / "scenes_extra" / f"{bid}_{year}.json"
            if dest.exists() and json.loads(dest.read_text(encoding="utf-8")).get("to") == stop.isoformat():
                print(f"skip   {dest.name}", flush=True)
                continue
            t0 = time.time()
            res = fetch_year(feat, SCALE[bid], sea, start.isoformat(), stop.isoformat())
            rows = sorted(res["rows"], key=lambda r: r["date"])
            dest.write_text(json.dumps({"body": bid, "from": start.isoformat(), "to": stop.isoformat(), "scale_m": SCALE[bid],
                                        "outer_px": res["outer_px"], "core_px": res["core_px"], "rows": rows}), encoding="utf-8")
            print(f"done   {dest.name}: {len(rows)} granules, {time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    main()

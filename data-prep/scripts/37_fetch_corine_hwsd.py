"""Fetch the rock and regional soil layers of suitability v2 (plan 2026-12-06, Task B3).

1. CORINE Land Cover 2018 (Copernicus Land Monitoring Service, free and open; Earth Engine
   COPERNICUS/CORINE/V20/100m/2018, band landcover) on the 100 m master grid of terrain.tif (EPSG:32634), class code
   as float32, NaN outside CORINE coverage. Classes 332 (bare rocks) and 333 (sparsely vegetated areas) feed the
   rock criterion; CORINE maps patches of 25 ha and more only.
   Output: DATA_DIR/raw/landcover/corine_2018_100m.tif
2. HWSD v2.0 (FAO and IIASA 2023, CC BY-NC-SA 3.0 IGO): the mapping-unit raster (30 arc-seconds) cut to Montenegro
   (bbox 18.4, 41.8, 20.4, 43.6) and one row per unit found inside the borders, from the soil components of the top
   layer D1 (geosavjet.layers.hwsd_unit_summary: Leptosol share, CaCO3, rootable depth class, drainage class).
   The .mdb is read once with access-parser (pure Python; the Access ODBC drivers on this machine are 32-bit only)
   and its D1 rows are kept in hwsd2_layers_d1.csv, so later runs skip the 5-minute read.
   Output: DATA_DIR/raw/soil/hwsd2/hwsd_units_me.tif (uint16, 65535 = none), hwsd_units_me.csv
   An existing output is not made again (--force makes all again).

Prints the CORINE hectares of classes 332 and 333 inside Montenegro and the HWSD units with their Leptosol shares
(compare docs/research/2026-12-05-data-layers.md, unit 10535 = 0.55).

Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/37_fetch_corine_hwsd.py [--force]
"""
import csv
import io
import os
import sys
import zipfile
from pathlib import Path

import numpy as np
import rasterio
import requests
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds
from rasterio.windows import transform as window_transform
import shapely
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import layers  # noqa: E402  (also loads .env with EE_PROJECT)

CORINE_ASSET = "COPERNICUS/CORINE/V20/100m/2018"
HWSD_URL = "https://s3.eu-west-1.amazonaws.com/data.gaezdev.aws.fao.org/HWSD"
BBOX = (18.4, 41.8, 20.4, 43.6)  # west, south, east, north
D1_CSV = layers.HWSD_DIR / "hwsd2_layers_d1.csv"
D1_COLUMNS = ("HWSD2_SMU_ID", "SEQUENCE", "SHARE", "WRB2", "WRB4", "ROOT_DEPTH", "DRAINAGE", "TCARBON_EQ", "LAYER")
CSV_COLUMNS = ("unit", "leptosol_share", "rootable_depth_class", "caco3_pct", "drainage_class", "cells_me",
               "components")


def montenegro_geometry(crs: str):
    """Union of the municipality borders (layers._borders) in `crs`."""
    from pyproj import Transformer
    geom = unary_union(list(layers.municipality_geometries().values()))
    if crs == layers.CRS:
        return geom
    return shapely.transform(geom, lambda xy: np.column_stack(
        Transformer.from_crs(layers.CRS, crs, always_xy=True).transform(xy[:, 0], xy[:, 1])))


# ---- CORINE ----

def fetch_corine(force: bool) -> None:
    dest = layers.CORINE_TIF
    if dest.exists() and not force:
        print(f"CORINE: {dest} exists")
        return
    import ee
    ee.Initialize(project=os.environ["EE_PROJECT"])
    with rasterio.open(layers.RASTER_DIR / "terrain.tif") as src:
        t, (h, w) = src.transform, src.shape
    image = ee.Image(CORINE_ASSET).select("landcover").toFloat()
    params = {"format": "GEO_TIFF", "crs": layers.CRS, "crs_transform": [t.a, t.b, t.c, t.d, t.e, t.f],
              "dimensions": f"{w}x{h}"}
    r = requests.get(image.getDownloadURL(params), timeout=900)
    r.raise_for_status()
    data = r.content
    if data[:2] == b"PK":  # zip with one tif
        z = zipfile.ZipFile(io.BytesIO(data))
        data = z.read(z.namelist()[0])
    with rasterio.open(io.BytesIO(data)) as s:
        arr = s.read(1).astype("float32")
        got = s.transform
    if arr.shape != (h, w) or not got.almost_equals(t):
        raise ValueError(f"CORINE came back {arr.shape} at {got}, expected {(h, w)} at {t}")
    arr[~np.isfinite(arr) | (arr <= 0)] = np.nan  # masked = outside CORINE coverage
    dest.parent.mkdir(parents=True, exist_ok=True)
    profile = dict(driver="GTiff", dtype="float32", count=1, width=w, height=h, crs=layers.CRS, transform=t,
                   nodata=np.nan, compress="deflate")
    with rasterio.open(dest, "w", **profile) as dst:
        dst.write(arr, 1)
        dst.update_tags(source=f"Earth Engine {CORINE_ASSET} band landcover, nearest onto the terrain.tif grid")
    print(f"CORINE: wrote {dest}")


def report_corine() -> None:
    with rasterio.open(layers.CORINE_TIF) as src:
        c = src.read(1)
        t = src.transform
    inside = geometry_mask([montenegro_geometry(layers.CRS)], out_shape=c.shape, transform=t, invert=True)
    ha_per_cell = abs(t.a * t.e) / 10_000
    print(f"CORINE 2018 in Montenegro ({inside.sum() * ha_per_cell:,.0f} ha inside the borders, "
          f"{np.isnan(c[inside]).sum()} cells without coverage):")
    for code, label in ((332, "bare rocks"), (333, "sparsely vegetated areas")):
        n = int((c[inside] == code).sum())
        print(f"  {code} {label}: {n * ha_per_cell:,.0f} ha ({100 * n / inside.sum():.2f} %)")


# ---- HWSD v2 ----

def _zip(name: str, force: bool) -> Path:
    path = layers.HWSD_DIR / name
    if path.exists() and not force:
        return path
    layers.HWSD_DIR.mkdir(parents=True, exist_ok=True)
    print(f"HWSD: downloading {name}")
    with requests.get(f"{HWSD_URL}/{name}", stream=True, timeout=900) as r:
        r.raise_for_status()
        with open(path, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
    return path


def cut_hwsd_raster(force: bool) -> None:
    if layers.HWSD_TIF.exists() and not force:
        print(f"HWSD: {layers.HWSD_TIF} exists")
        return
    zip_path = _zip("HWSD2_RASTER.zip", force)
    with rasterio.open(f"/vsizip/{zip_path.as_posix()}/HWSD2.bil") as src:
        win = from_bounds(*BBOX, transform=src.transform).round_offsets().round_lengths()
        arr = src.read(1, window=win)
        profile = dict(driver="GTiff", dtype="uint16", count=1, width=arr.shape[1], height=arr.shape[0],
                       crs="EPSG:4326", transform=window_transform(win, src.transform), nodata=65535,
                       compress="deflate")
    with rasterio.open(layers.HWSD_TIF, "w", **profile) as dst:
        dst.write(arr, 1)
    print(f"HWSD: wrote {layers.HWSD_TIF}")


def d1_rows(force: bool) -> list[dict]:
    """Rows of HWSD2_LAYERS for layer D1 (all units), cached in D1_CSV."""
    if not D1_CSV.exists() or force:
        mdb = layers.HWSD_DIR / "HWSD2.mdb"
        if not mdb.exists() or force:
            with zipfile.ZipFile(_zip("HWSD2_DB.zip", force)) as z:
                z.extract("HWSD2.mdb", layers.HWSD_DIR)
        from access_parser import AccessParser
        print("HWSD: reading HWSD2_LAYERS from the .mdb (about 5 minutes, once)")
        table = AccessParser(str(mdb)).parse_table("HWSD2_LAYERS")
        n = len(table["LAYER"])
        with open(D1_CSV, "w", encoding="utf-8", newline="") as f:
            out = csv.writer(f)
            out.writerow(D1_COLUMNS)
            for i in range(n):
                if table["LAYER"][i] == "D1":
                    out.writerow(["" if table[c][i] is None else table[c][i] for c in D1_COLUMNS])
    num = lambda s: float(s) if s != "" else None
    with open(D1_CSV, encoding="utf-8", newline="") as f:
        return [{**r, "HWSD2_SMU_ID": int(r["HWSD2_SMU_ID"]), "SHARE": num(r["SHARE"]),
                 "ROOT_DEPTH": int(float(r["ROOT_DEPTH"])) if r["ROOT_DEPTH"] != "" else None,
                 "TCARBON_EQ": num(r["TCARBON_EQ"]), "DRAINAGE": r["DRAINAGE"] or None}
                for r in csv.DictReader(f)]


def write_hwsd_table(force: bool) -> None:
    # every unit a 1 km cell of which touches Montenegro is listed, so a 20 m cell on the border always finds its
    # unit; cells_me counts the 1 km cells whose centre lies inside the borders (0 for a unit only on the edge)
    with rasterio.open(layers.HWSD_TIF) as src:
        units = src.read(1)
        geom = montenegro_geometry("EPSG:4326")
        centre = geometry_mask([geom], out_shape=units.shape, transform=src.transform, invert=True)
        touch = geometry_mask([geom], out_shape=units.shape, transform=src.transform, invert=True, all_touched=True)
    listed = np.unique(units[touch & (units != 65535)]).tolist()
    ids, counts = np.unique(units[centre & (units != 65535)], return_counts=True)
    cells = {u: 0 for u in listed} | dict(zip(ids.tolist(), counts.tolist()))
    rows = [r for r in d1_rows(force) if r["HWSD2_SMU_ID"] in cells]
    summary = layers.hwsd_unit_summary(rows)
    comps = {}
    for r in sorted(rows, key=lambda r: (r["HWSD2_SMU_ID"], -(r["SHARE"] or 0))):
        comps.setdefault(r["HWSD2_SMU_ID"], []).append(f"{r['WRB4']} {r['SHARE']:g}")
    with open(layers.HWSD_CSV, "w", encoding="utf-8", newline="") as f:
        out = csv.writer(f)
        out.writerow(CSV_COLUMNS)
        for unit in sorted(cells, key=cells.get, reverse=True):
            s = summary.get(unit, {})
            fmt = lambda v: "" if v is None else (f"{v:.4f}" if isinstance(v, float) else v)
            out.writerow([unit, fmt(s.get("leptosol_share")), fmt(s.get("rootable_depth_class")),
                          fmt(s.get("caco3_pct")), fmt(s.get("drainage_class")), cells[unit],
                          ", ".join(comps.get(unit, []))])
    layers._hwsd_table.cache_clear()
    print(f"HWSD: wrote {layers.HWSD_CSV}")
    print(f"HWSD v2 units touching Montenegro: {len(cells)}; {sum(cells.values())} cells of 30 arc-seconds with "
          f"their centre inside, {int(touch.sum())} touching")
    print(f"  {'unit':>6} {'cells':>6} {'leptosol':>8} {'depth':>5} {'drain':>5} {'CaCO3':>6}  D1 components")
    for unit in sorted(cells, key=cells.get, reverse=True):
        s = summary.get(unit)
        if s is None:
            print(f"  {unit:>6} {cells[unit]:>6}  no soil in D1 ({', '.join(comps.get(unit, []))}; NaN in the layers)")
            continue
        caco3 = "" if s["caco3_pct"] is None else f"{s['caco3_pct']:.1f}"
        print(f"  {unit:>6} {cells[unit]:>6} {s['leptosol_share']:>8.2f} {s['rootable_depth_class'] or '':>5} "
              f"{s['drainage_class'] or '':>5} {caco3:>6}  {', '.join(comps[unit])}")


def main() -> None:
    force = "--force" in sys.argv
    fetch_corine(force)
    report_corine()
    cut_hwsd_raster(force)
    write_hwsd_table(force)


if __name__ == "__main__":
    main()

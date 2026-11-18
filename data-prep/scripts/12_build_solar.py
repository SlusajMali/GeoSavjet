"""Build the Solarni potencijal files.

Reads: terrain.tif and landcover.tif (100 m, EPSG:32634), climate (via geosavjet.layers), OSM extract (roads, power lines,
settlements), the 25 OSM opštine (geosavjet.boundaries, from 17_location_boundaries.py; until 2026-11-10 the 23-unit
geoBoundaries file), data-prep/config/solar.json (fitted cloud parameters from 11_solar_calibrate.py).
Writes (web/public/data/solar/; the folder is created; existing files are only replaced when run with --overwrite):
  config.json          site-score weights and thresholds (the web app reads it)
  yield_100m.bin.gz    uint8 per 100 m cell: round((kWh per kWp per year - 600) / 4), 255 = no data (outside Montenegro)
  yield_meta.json      grid description for the file above
  features_r8.json     one record per H3 resolution 8 hexagon that touches Montenegro (fields listed in "fields")

Yield = modelled energy of a fixed 30 deg south-facing 1 kWp plant (14 % system losses) with terrain shading.
Everything here is computed (procjena) or counted from sources (stvarni podaci); the ranking happens in TypeScript.
"""
import gzip
import json
import math
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import h3
import numpy as np
import osmium
import rasterio
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import boundaries, layers, solar, solar_grid  # noqa: E402

OVERWRITE = "--overwrite" in sys.argv

CFG = json.loads((ROOT / "data-prep" / "config" / "solar.json").read_text(encoding="utf-8"))
OUT = ROOT / "web" / "public" / "data" / "solar"
OSM = layers.DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
TILT, AZ = 30.0, 180.0
YIELD_BASE, YIELD_STEP = 600.0, 4.0
CHUNK = 250_000
FIELDS = ["id", "muni", "yieldAll", "shadeLossPct", "elevM", "eligibleHa", "yieldEligible", "slopeDeg", "aspectDeg",
          "shareBare", "shareGrass", "shareShrub", "shareCrop", "roadM", "gridM", "settlementM", "settlementIdx", "builtHa"]


def write_new(path: Path, data: bytes) -> None:
    if path.exists() and not OVERWRITE:
        raise FileExistsError(f"{path} exists; nothing was overwritten. Ask Vasilije to remove it or choose another folder.")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def high_voltage(tags) -> bool:
    """Grid a plant can connect to: voltage >= osm.min_voltage_v where tagged (OSM often gives "110000;35000"), untagged counts."""
    v = [int(x) * (1000 if int(x) < 1000 else 1) for x in re.findall(r"\d+", tags.get("voltage") or "")]  # "110" means kV
    return not v or max(v) >= CFG["osm"]["min_voltage_v"]


def read_osm():
    """Return road sample points, power sample points, place list [(x, y, name)] in EPSG:32634 metres."""
    to_utm = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True)
    road_ways, power_ways, places, subst = [], [], [], []
    classes = set(CFG["osm"]["road_classes"])
    place_classes = set(CFG["osm"]["place_classes"])
    power_lines = set(CFG["osm"]["power_lines"])
    fp = osmium.FileProcessor(str(OSM), osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for o in fp:
        tags = o.tags
        if len(tags) == 0:
            continue
        if o.is_node():
            if not o.location.valid():
                continue
            pl = tags.get("place")
            if pl in place_classes and tags.get("name"):
                places.append((o.location.lon, o.location.lat, tags.get("name")))
            elif tags.get("power") == "substation" and high_voltage(tags) and tags.get("substation") != "minor_distribution":
                subst.append((o.location.lon, o.location.lat))
        elif o.is_way():
            hw, pw = tags.get("highway"), tags.get("power")
            if hw in classes:
                road_ways.append([(n.lon, n.lat) for n in o.nodes if n.location.valid()])
            elif pw in power_lines and high_voltage(tags):
                power_ways.append([(n.lon, n.lat) for n in o.nodes if n.location.valid()])
            elif pw == "substation" and high_voltage(tags) and tags.get("substation") != "minor_distribution":
                pts = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
                if pts:
                    subst.append((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)))

    def densify(ways, step=50.0):
        xs, ys = [], []
        for w in ways:
            if len(w) < 2:
                continue
            a = np.array(w)
            x, y = to_utm.transform(a[:, 0], a[:, 1])
            x, y = np.asarray(x), np.asarray(y)
            for i in range(len(x) - 1):
                n = max(1, int(math.hypot(x[i + 1] - x[i], y[i + 1] - y[i]) / step))
                t = np.linspace(0, 1, n + 1)
                xs.append(x[i] + (x[i + 1] - x[i]) * t)
                ys.append(y[i] + (y[i + 1] - y[i]) * t)
        return np.concatenate(xs), np.concatenate(ys)

    rx, ry = densify(road_ways)
    px, py = densify(power_ways)
    if subst:
        s = np.array(subst)
        sx, sy = to_utm.transform(s[:, 0], s[:, 1])
        px, py = np.concatenate([px, sx]), np.concatenate([py, sy])
    pl_arr = np.array([(a, b) for a, b, _ in places])
    plx, ply = to_utm.transform(pl_arr[:, 0], pl_arr[:, 1])
    return (rx, ry), (px, py), (np.asarray(plx), np.asarray(ply), [n for _, _, n in places])


def distance_grid(xy, transform, shape) -> np.ndarray:
    """Distance in metres from each 100 m cell to the nearest sample point (straight line)."""
    x, y = xy
    col = np.floor((x - transform.c) / transform.a).astype(int)
    row = np.floor((y - transform.f) / transform.e).astype(int)
    ok = (row >= 0) & (row < shape[0]) & (col >= 0) & (col < shape[1])
    mark = np.zeros(shape, dtype=bool)
    mark[row[ok], col[ok]] = True
    return (distance_transform_edt(~mark) * abs(transform.a)).astype("float32")


def main():
    t0 = time.time()
    stack, transform = solar_grid.load_grid()
    shape = stack["elevation"].shape
    elev, slope = stack["elevation"], stack["slope"]
    lc = rasterio.open(layers.RASTER_DIR / "landcover.tif").read(1)
    horizon = solar_grid.horizon(elev)
    row_lat = solar_grid.row_latitudes(transform, shape)
    p = CFG["model"]

    names_by_slug = boundaries.osm_slugs()
    slugs = list(names_by_slug)
    masks = boundaries.osm_masks(shape, transform)
    muni = np.full(shape, -1, dtype="int16")
    for i, s in enumerate(slugs):
        muni[masks[s] & (muni < 0)] = i
    land = (muni >= 0) & ~np.isnan(elev)
    rows, cols = np.where(land)
    print(f"{len(rows)} land cells ({time.time() - t0:.0f} s)")

    # 1. yield per cell (fixed 30 deg south plane), with and without terrain shading
    ey = np.full(shape, np.nan, dtype="float32")
    loss = np.full(shape, np.nan, dtype="float32")
    for a in range(0, len(rows), CHUNK):
        r, c = rows[a:a + CHUNK], cols[a:a + CHUNK]
        args = (row_lat[r], elev[r, c], stack["precip_annual"][r, c], stack["tmean_annual"][r, c])
        sh = solar.plane_irradiation(*args, horizon[:, r, c], TILT, AZ, p)
        free = solar.plane_irradiation(*args, np.zeros_like(horizon[:, r, c]), TILT, AZ, p)
        e_sh = sh["E"].sum(0)
        shaded = sh["H_plane"].sum(0)
        ey[r, c] = e_sh
        loss[r, c] = 100.0 * (1.0 - shaded / free["H_plane"].sum(0))
        print(f"  yield {a + len(r)}/{len(rows)} ({time.time() - t0:.0f} s)")
    v = ey[land]
    print(f"yield kWh/kWp/yr: min {v.min():.0f} p5 {np.percentile(v, 5):.0f} median {np.median(v):.0f} p95 {np.percentile(v, 95):.0f} max {v.max():.0f}")

    # 2. OSM distances (straight line)
    print("read OSM ...")
    road_xy, power_xy, (plx, ply, plnames) = read_osm()
    print(f"  {len(road_xy[0])} road samples, {len(power_xy[0])} power samples, {len(plnames)} places ({time.time() - t0:.0f} s)")
    road_d = distance_grid(road_xy, transform, shape)
    grid_d = distance_grid(power_xy, transform, shape)
    tree = cKDTree(np.column_stack([plx, ply]))

    # 3. eligibility of 100 m cells for a ground plant
    el = CFG["eligible"]
    allowed = {int(k): v for k, v in el["classes"].items()}
    lcn = np.nan_to_num(lc, nan=0).astype(int)
    cls_ok = np.isin(lcn, list(allowed))
    eligible = land & cls_ok & (slope <= el["max_slope_deg"]) & (elev <= el["max_elevation_m"])
    print(f"eligible 100 m cells: {int(eligible.sum())} = {int(eligible.sum())} ha ({100 * eligible.sum() / land.sum():.1f} % of land)")

    # 4. aggregate to H3 res 8
    to_ll = Transformer.from_crs(layers.CRS, "EPSG:4326", always_xy=True)
    xs = transform.c + transform.a * (cols + 0.5)
    ys = transform.f + transform.e * (rows + 0.5)
    lon, lat = to_ll.transform(xs, ys)
    print("assign hexagons ...")
    ids = [h3.latlng_to_cell(float(a), float(b), 8) for a, b in zip(lat, lon)]
    uniq = {h: i for i, h in enumerate(dict.fromkeys(ids))}
    hid = np.fromiter((uniq[h] for h in ids), dtype=np.int64, count=len(ids))
    n_hex = len(uniq)
    hex_ids = list(uniq)
    is_el = eligible[rows, cols]
    el_idx = np.where(is_el)[0]
    near_d, near_i = tree.query(np.column_stack([xs[el_idx], ys[el_idx]]))
    place_dist_el = near_d
    place_idx_el = near_i

    def agg(values, weights=None):
        return np.bincount(hid, weights=values if weights is None else weights, minlength=n_hex)

    cnt_all = agg(np.ones(len(hid)))
    y_all = agg(ey[rows, cols]) / cnt_all
    loss_all = agg(loss[rows, cols]) / cnt_all
    el_all = agg(elev[rows, cols]) / cnt_all
    built = agg((lcn[rows, cols] == 50).astype(float))
    # modal municipality
    mm = np.zeros((n_hex, len(slugs)), dtype=np.int32)
    np.add.at(mm, (hid, muni[rows, cols]), 1)
    hmuni = mm.argmax(1)

    hid_e = hid[el_idx]
    r_e, c_e = rows[el_idx], cols[el_idx]
    cnt_e = np.bincount(hid_e, minlength=n_hex).astype(float)
    safe = np.maximum(cnt_e, 1)
    y_e = np.bincount(hid_e, weights=ey[r_e, c_e], minlength=n_hex) / safe
    sl_e = np.bincount(hid_e, weights=slope[r_e, c_e], minlength=n_hex) / safe
    nn = np.bincount(hid_e, weights=stack["northness"][r_e, c_e], minlength=n_hex)
    ee = np.bincount(hid_e, weights=stack["eastness"][r_e, c_e], minlength=n_hex)
    asp = (np.degrees(np.arctan2(ee, nn)) + 360) % 360
    share = {k: np.bincount(hid_e, weights=(lcn[r_e, c_e] == code).astype(float), minlength=n_hex) / safe
             for code, k in ((60, "bare"), (30, "grass"), (20, "shrub"), (40, "crop"))}
    # nearest road / grid / settlement of any eligible cell in the hexagon (best plot of the hexagon)
    big = 1e9
    road_m = np.full(n_hex, big)
    grid_m = np.full(n_hex, big)
    set_m = np.full(n_hex, big)
    set_i = np.full(n_hex, -1, dtype=int)
    np.minimum.at(road_m, hid_e, road_d[r_e, c_e])
    np.minimum.at(grid_m, hid_e, grid_d[r_e, c_e])
    np.minimum.at(set_m, hid_e, place_dist_el)
    order = np.argsort(place_dist_el)[::-1]  # write the farthest first so the nearest overwrites
    set_i[hid_e[order]] = place_idx_el[order]
    # drop settlement index where the nearest value does not come from the stored cell (the stored cell is the closest by construction)

    cells = []
    for h in range(n_hex):
        e = int(cnt_e[h])
        base = [hex_ids[h], int(hmuni[h]), round(float(y_all[h])), round(float(loss_all[h]), 1), round(float(el_all[h])), e]
        if e == 0:
            cells.append(base + [None] * 12 + [int(built[h])])
            continue
        cells.append(base + [round(float(y_e[h])), round(float(sl_e[h]), 1), round(float(asp[h])),
                             round(float(share["bare"][h]), 2), round(float(share["grass"][h]), 2), round(float(share["shrub"][h]), 2), round(float(share["crop"][h]), 2),
                             round(float(road_m[h])), round(float(grid_m[h])), round(float(set_m[h])), int(set_i[h]), int(built[h])])
    meta = {"res": 8, "fields": FIELDS, "municipalities": [names_by_slug[s] for s in slugs], "slugs": slugs, "places": plnames,
            "tilt_deg": TILT, "azimuth_deg": AZ, "cell_ha": 1.0}
    write_new(OUT / "features_r8.json", json.dumps(dict(meta, cells=cells), ensure_ascii=False, separators=(",", ":")).encode("utf-8"))

    # 5. yield raster
    byte = np.full(shape, 255, dtype="uint8")
    byte[rows, cols] = np.clip(np.rint((ey[rows, cols] - YIELD_BASE) / YIELD_STEP), 0, 254).astype("uint8")
    write_new(OUT / "yield_100m.bin.gz", gzip.compress(byte.tobytes(), compresslevel=9, mtime=0))
    write_new(OUT / "yield_meta.json", json.dumps({
        "crs": layers.CRS, "x0": transform.c, "y1": transform.f, "cell_m": 100, "width": shape[1], "height": shape[0],
        "base": YIELD_BASE, "step": YIELD_STEP, "nodata": 255, "unit": "kWh po kWp godisnje", "tilt_deg": TILT, "azimuth_deg": AZ}).encode("utf-8"))
    web_cfg = {"model": {k: CFG["model"][k] for k in ("system_loss",)}, "eligible": CFG["eligible"], "site_score": CFG["site_score"], "confidence": CFG["confidence"],
               "note": "privremene tezine, ceka potvrdu strucnjaka"}
    write_new(OUT / "config.json", json.dumps(web_cfg, ensure_ascii=False, indent=1).encode("utf-8"))
    for f in sorted(OUT.iterdir()):
        print(f"  {f.name:22s} {f.stat().st_size / 1e6:.2f} MB")
    print(f"hexagons {n_hex}, with eligible land {int((cnt_e > 0).sum())}; done in {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()

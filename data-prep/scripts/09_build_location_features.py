r"""Build the H3 feature files for Poslovna lokacija (round 7 method: hard rules, Huff, drive-time reach, coverage).

Reads (all in C:\geosavjet-data):
  raw/osm/montenegro-latest.osm.pbf           places, buildings, landuse, roads, pedestrian/old-town features
  derived/location/municipalities25.gpkg      25 current opštine (17_location_boundaries.py)
  raw/census2023/tabela1.xlsx, tabela4.xlsx   MONSTAT Popis 2023, totals and 5-year age groups per opština
  raw/population/ghsl_built_v_2020.tif        GHSL built-up volume, total and non-residential (18_export_ghsl_volume.py)
  raw/population/mne_ppp_2020_constrained.tif WorldPop 2020 total (only for the child share and the comparison)
  raw/population/age/mne_{f,m}_{5,10}_2020_constrained.tif  WorldPop 2020 age groups 5-9 and 10-14
  raw/raster/terrain.tif, landcover.tif       slope (Copernicus DEM) and land/water/tree shares (ESA WorldCover 2021)
  (road network: location_network.py, imported; drive graph built from the same OSM extract)
  data-prep/config/business_types.json        categories, types, rules (copied to the web)
Writes (web/public/data/location/):
  config.json, features_r8.json (whole country), features_r9/<slug>.json (one opština + 12 rings of neighbours)
  population_check.json (census vs our sums per opština, WorldPop vs GHSL in town centres)

Cell record: [h3, muni, pop, kids, [count per category], [value per field in `fields`]]
Population per cell = census 2023 of the opština x the cell's share of the opština's residential built volume (GHSL).
Children 6-14 = population x WorldPop child share of the cell, scaled so each opština matches the census
(4/5 of the 5-9 group + the 10-14 group). Shares of land, trees, landuse and the slope are means over 49 sample
points per cell (H3 two levels finer). No scoring here; the rules and the model live in web/src/analysis/location.ts.
"""
import json
import os
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

import geopandas as gpd
import h3
import numpy as np
import osmium
import pandas as pd
import rasterio
from dotenv import load_dotenv
from pyproj import Transformer
from rasterio import features as rfeatures
from rasterio.transform import from_origin
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely import wkb
from shapely.geometry import Point

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RAW = DATA / "raw"
DER = DATA / "derived" / "location"
OUT = ROOT / "web" / "public" / "data" / "location"
CONFIG = json.loads((ROOT / "data-prep" / "config" / "business_types.json").read_text(encoding="utf-8"))
CATS = list(CONFIG["categories"].keys())
BUFFER_RINGS = 12  # res 9: at least 3.7 km in every direction; E2SFCA at 1.6 km needs 2 x 1.6 km. Škola (4 km, needs 8 km) runs on res 8 only (max_res 8)
MAX_NAMES = 3
FINE = 20  # metres per cell of the helper rasters
TO_UTM = Transformer.from_crs(4326, 32634, always_xy=True)

DRIVABLE = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service",
            "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "road"}
NO_TRUCK_HW = {"pedestrian", "living_street", "steps"}
OLD_TOWN_HISTORIC = {"citywalls", "city_walls", "castle", "fort"}
FIELDS = ["land", "tree", "built", "slope", "bld", "lu_res", "lu_com", "lu_ind", "drive_m", "main_m", "no_truck", "heritage", "school_m",
          "r15_pop", "r15_shop", "r15_food", "r30_pop", "r30_shop", "r30_food"]


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def categories_of(tags) -> list:
    found = []
    for cat, rules in CONFIG["categories"].items():
        excl = rules.get("_exclude_name")
        for key, values in rules.items():
            if key.startswith("_"):
                continue
            v = tags.get(key)
            if v is None or not ("*" in values or v in values):
                continue
            if excl and re.search(excl, tags.get("name") or ""):
                continue
            found.append(cat)
            break
    return found


# ---------------------------------------------------------------- OSM
def read_osm():
    """Places (lon, lat, cats, name), building centroids, and shapely geometries (lon/lat) for the helper rasters."""
    pois, buildings = [], []
    geoms = defaultdict(list)  # key -> list of geometries in lon/lat
    fab = osmium.geom.WKBFactory()
    fp = osmium.FileProcessor(str(RAW / "osm" / "montenegro-latest.osm.pbf")).with_locations().with_areas()
    for o in fp:
        t = o.tags
        if o.is_node():
            if len(t) == 0 or not o.location.valid():
                continue
            cats = categories_of(t)
            if cats:
                pois.append((o.location.lon, o.location.lat, cats, t.get("name")))
            nm = t.get("name") or ""
            if t.get("place") in ("quarter", "neighbourhood", "suburb") and re.match(r"(?i)stari grad|stari bar|old town", nm):
                geoms["oldtown_pt"].append(Point(o.location.lon, o.location.lat))
            continue
        if o.is_way():
            hw = t.get("highway")
            if hw is None and len(t) and categories_of(t):
                locs = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
                if locs:
                    pois.append((sum(p[0] for p in locs) / len(locs), sum(p[1] for p in locs) / len(locs), categories_of(t), t.get("name")))
            if hw is not None and t.get("area") != "yes":
                try:
                    line = wkb.loads(fab.create_linestring(o), hex=True)
                except Exception:  # noqa: BLE001 - broken ways
                    continue
                if hw in DRIVABLE and t.get("access") not in ("no", "private"):
                    geoms["drive"].append(line)
                    if hw in ("motorway", "trunk", "primary", "secondary"):
                        geoms["main"].append(line)
                if hw in NO_TRUCK_HW:
                    geoms["notruck"].append(line)
            continue
        if o.is_area():
            try:
                poly = wkb.loads(fab.create_multipolygon(o), hex=True)
            except Exception:  # noqa: BLE001
                continue
            if "building" in t:
                c = poly.centroid
                buildings.append((c.x, c.y))
                continue
            lu = t.get("landuse")
            if lu == "residential":
                geoms["lu_res"].append(poly)
            elif lu in ("commercial", "retail"):
                geoms["lu_com"].append(poly)
            elif lu == "industrial":
                geoms["lu_ind"].append(poly)
            if t.get("highway") == "pedestrian":
                geoms["notruck"].append(poly)
            if t.get("historic") in OLD_TOWN_HISTORIC or "heritage" in t:
                geoms["heritage"].append(poly)
            if not o.from_way() and t.get("amenity") and categories_of(t):
                c = poly.centroid
                pois.append((c.x, c.y, categories_of(t), t.get("name")))
    return pois, buildings, geoms


# ---------------------------------------------------------------- grids
def master_grid():
    with rasterio.open(RAW / "raster" / "terrain.tif") as ds:
        return ds.transform, ds.width, ds.height


def to_utm(geoms):
    import shapely
    return [shapely.transform(g, lambda xy: np.column_stack(TO_UTM.transform(xy[:, 0], xy[:, 1]))) for g in geoms]


def fine_raster(geoms, shape, transform, buffer_m=0.0):
    if not geoms:
        return np.zeros(shape, dtype=bool)
    gs = to_utm(geoms)
    if buffer_m:
        gs = [g.buffer(buffer_m) for g in gs]
    return rfeatures.rasterize(((g, 1) for g in gs), out_shape=shape, transform=transform, fill=0, dtype="uint8", all_touched=True).astype(bool)


def build_helpers(geoms):
    """20 m rasters: landuse masks, no-truck mask, heritage mask, distance to drivable road."""
    tr100, w100, h100 = master_grid()
    x0, y1 = tr100.c, tr100.f
    shape = (h100 * 5, w100 * 5)
    tr = from_origin(x0, y1, FINE, FINE)
    print(f"  helper rasters {shape[1]} x {shape[0]} at {FINE} m")
    out = {}
    for k in ("lu_res", "lu_com", "lu_ind"):
        out[k] = fine_raster(geoms[k], shape, tr)
    out["no_truck"] = fine_raster(geoms["notruck"], shape, tr, buffer_m=10)
    out["heritage"] = fine_raster(geoms["heritage"], shape, tr) | fine_raster(geoms["oldtown_pt"], shape, tr, buffer_m=250)
    drive = fine_raster(geoms["drive"], shape, tr)
    out["drive_m"] = (ndimage.distance_transform_edt(~drive) * FINE).astype("float32")
    del drive
    return out, tr




def sample(arr, tr, xs, ys):
    """Value of a 2-D raster at UTM points (nearest pixel), NaN outside."""
    col = np.floor((xs - tr.c) / tr.a).astype(int)
    row = np.floor((ys - tr.f) / tr.e).astype(int)
    ok = (row >= 0) & (row < arr.shape[0]) & (col >= 0) & (col < arr.shape[1])
    out = np.full(xs.shape, np.nan, dtype="float64")
    out[ok] = arr[row[ok], col[ok]]
    return out


# ---------------------------------------------------------------- population
def census_tables():
    t1 = pd.read_excel(RAW / "census2023" / "tabela1.xlsx", header=None)
    total = {str(n).strip(): int(v) for n, v in zip(t1[0], t1[1]) if isinstance(v, (int, float)) and n not in ("Opština", "Crna Gora")}
    t4 = pd.read_excel(RAW / "census2023" / "tabela4.xlsx", header=None)
    head = [str(x) for x in t4.iloc[0]]
    i59, i1014 = head.index("5-9"), head.index("10-14")
    kids = {}
    for _, r in t4.iterrows():
        n = str(r[0]).strip()
        if n in total:
            kids[n] = {"5-9": int(r[i59]), "10-14": int(r[i1014]), "6-14": 0.8 * int(r[i59]) + int(r[i1014])}
    return total, kids


def pixel_cells(path, band):
    """Sum of a raster's non-empty pixels per res-9 cell (pixel centre decides the cell)."""
    with rasterio.open(path) as ds:
        a = ds.read(band).astype("float64")
        if ds.nodata is not None and not np.isnan(ds.nodata):
            a[a == ds.nodata] = 0
        a[~np.isfinite(a)] = 0
        a[a < 0] = 0
        rows, cols = np.nonzero(a > 0)
        xs, ys = rasterio.transform.xy(ds.transform, rows, cols)
        xs, ys = np.asarray(xs), np.asarray(ys)
        if ds.crs.to_epsg() != 4326:
            xs, ys = Transformer.from_crs(ds.crs, 4326, always_xy=True).transform(xs, ys)
        vals = a[rows, cols]
    d = defaultdict(float)
    for lo, la, v in zip(xs, ys, vals):
        d[h3.latlng_to_cell(float(la), float(lo), 9)] += float(v)
    return d


def assign_munis(cell_ids, munis):
    pts = gpd.GeoDataFrame({"cell": cell_ids}, geometry=[Point(h3.cell_to_latlng(c)[1], h3.cell_to_latlng(c)[0]) for c in cell_ids], crs=4326)
    j = gpd.sjoin(pts, munis[["idx", "geometry"]], how="left", predicate="within")
    j = j[~j.index.duplicated()]
    miss = j["idx"].isna()
    if miss.any():
        near = gpd.sjoin_nearest(pts[miss.values].to_crs(32634), munis.to_crs(32634)[["idx", "geometry"]], how="left", max_distance=1500)
        near = near[~near.index.duplicated()]
        j.loc[miss, "idx"] = near["idx"].reindex(j.index[miss]).values
    return j["idx"].to_numpy()


def country_cells(munis, res):
    """Every H3 cell whose centre is inside Montenegro or within 1.5 km of it (coast, border)."""
    poly = gpd.GeoSeries([munis.to_crs(32634).union_all().buffer(1500)], crs=32634).to_crs(4326).iloc[0]
    out = set()
    for g in getattr(poly, "geoms", [poly]):
        out.update(h3.geo_to_cells(h3.geo_to_h3shape(g), res))
    return out


def add(d, key, vec):
    if key in d:
        d[key] = [a + b for a, b in zip(d[key], vec)]
    else:
        d[key] = list(vec)


# ---------------------------------------------------------------- main
def main():
    import location_network as net

    for p in (OUT / "features_r8.json", OUT / "features_r9"):
        if p.exists() and not os.environ.get("LOCATION_OVERWRITE"):
            sys.exit(f"{p} already exists; remove it (or set LOCATION_OVERWRITE=1 after telling the owner) first")
    munis = gpd.read_file(DER / "municipalities25.gpkg").to_crs(4326).sort_values("name").reset_index(drop=True)
    munis["idx"] = munis.index
    names = munis["name"].tolist()
    census, kids_census = census_tables()
    pbf = RAW / "osm" / "montenegro-latest.osm.pbf"

    print("read OSM ...")
    pois, buildings, geoms = read_osm()
    print(f"  {len(pois)} places, {len(buildings)} buildings, " + ", ".join(f"{k} {len(v)}" for k, v in geoms.items()))

    # ---- phase 1: res 9 cells, opština, population, children, places
    print("population ...")
    vol = pixel_cells(RAW / "population" / "ghsl_built_v_2020.tif", 1)
    nres = pixel_cells(RAW / "population" / "ghsl_built_v_2020.tif", 2)
    vol = {c: max(0.0, v - nres.get(c, 0.0)) for c, v in vol.items()}
    wp = pixel_cells(RAW / "population" / "mne_ppp_2020_constrained.tif", 1)
    kidwp = defaultdict(float)
    for sex in ("f", "m"):
        for age, f in (("5", 0.8), ("10", 1.0)):
            for c, v in pixel_cells(RAW / "population" / "age" / f"mne_{sex}_{age}_2020_constrained.tif", 1).items():
                kidwp[c] += v * f
    cells9 = sorted(country_cells(munis, 9) | set(vol) | set(wp))
    m9 = assign_munis(cells9, munis)
    muni9 = {c: int(m) for c, m in zip(cells9, m9) if m == m}
    cells9 = sorted(muni9)
    print(f"  {len(cells9):,} res-9 cells in the 25 opština")
    vm, wpm, kwm = defaultdict(float), defaultdict(float), defaultdict(float)
    for c in cells9:
        vm[muni9[c]] += vol.get(c, 0.0)
        wpm[muni9[c]] += wp.get(c, 0.0)
        kwm[muni9[c]] += kidwp.get(c, 0.0)
    pop9 = {c: census[names[muni9[c]]] * vol.get(c, 0.0) / vm[muni9[c]] for c in cells9 if vm[muni9[c]] > 0 and vol.get(c, 0.0) > 0}
    kraw = {}
    for c, p in pop9.items():
        m = muni9[c]
        r = kidwp[c] / wp[c] if wp.get(c, 0) > 1 else (kwm[m] / wpm[m] if wpm[m] else 0.0)
        kraw[c] = p * r
    ksum = defaultdict(float)
    for c, v in kraw.items():
        ksum[muni9[c]] += v
    kids9 = {c: v * kids_census[names[muni9[c]]]["6-14"] / ksum[muni9[c]] for c, v in kraw.items() if ksum[muni9[c]] > 0}

    cnt9, names9 = {}, defaultdict(lambda: defaultdict(list))
    for lon, lat, cs, name in pois:
        c = h3.latlng_to_cell(lat, lon, 9)
        vec = [0] * len(CATS)
        for cat in cs:
            vec[CATS.index(cat)] += 1
            if name and len(names9[c][cat]) < MAX_NAMES and name not in names9[c][cat]:
                names9[c][cat].append(name)
        add(cnt9, c, vec)
    bld9 = defaultdict(int)
    for lon, lat in buildings:
        bld9[h3.latlng_to_cell(lat, lon, 9)] += 1

    # res 8 = parents of res 9 (sums), opština by centre
    cells8 = sorted({h3.cell_to_parent(c, 8) for c in cells9})
    m8 = assign_munis(cells8, munis)
    muni8 = {c: int(m) for c, m in zip(cells8, m8) if m == m}
    cells8 = sorted(muni8)
    pop8, kids8, cnt8, bld8 = defaultdict(float), defaultdict(float), {}, defaultdict(int)
    names8 = defaultdict(lambda: defaultdict(list))
    for c, v in pop9.items():
        pop8[h3.cell_to_parent(c, 8)] += v
    for c, v in kids9.items():
        kids8[h3.cell_to_parent(c, 8)] += v
    for c, v in cnt9.items():
        add(cnt8, h3.cell_to_parent(c, 8), v)
    for c, v in bld9.items():
        bld8[h3.cell_to_parent(c, 8)] += v
    for c, d in list(names9.items()):
        p = h3.cell_to_parent(c, 8)
        for cat, ns in d.items():
            for nm in ns:
                if len(names8[p][cat]) < MAX_NAMES and nm not in names8[p][cat]:
                    names8[p][cat].append(nm)

    # ---- phase 2: road network (main-road distance, school distance, drive-time reach)
    print("road network ...")
    ci = {k: CATS.index(k) for k in ("shop_any", "restaurant", "courier", "primary_school")}
    dest = [c for c in cells9 if pop9.get(c, 0) > 0 or c in cnt9]
    dval = [(pop9.get(c, 0.0), cnt9[c][ci["shop_any"]] if c in cnt9 else 0, cnt9[c][ci["restaurant"]] if c in cnt9 else 0) for c in dest]
    schools = [(lon, lat) for lon, lat, cs, _ in pois if "primary_school" in cs]
    courier = {9: {c for c, v in cnt9.items() if v[ci["courier"]]}, 8: {c for c, v in cnt8.items() if v[ci["courier"]]}}
    print(f"  {len(schools)} primary schools, {len(courier[9])} res-9 cells with a courier or post office")
    netv = net.compute(pbf, {9: cells9, 8: cells8}, dest, dval, schools, courier)

    # ---- phase 3: per-cell shares from rasters, records, files
    print("helper rasters ...")
    helpers, ftr = build_helpers(geoms)
    with rasterio.open(RAW / "raster" / "terrain.tif") as ds:
        slope_r, ttr = ds.read(2), ds.transform
    with rasterio.open(RAW / "raster" / "landcover.tif") as ds:
        tree_r, built_r, water_r, ltr = ds.read(2), ds.read(4), ds.read(5), ds.transform

    meta_common = {"categories": CATS, "fields": FIELDS, "municipalities": names, "slugs": [slug(x) for x in names], "census2023": [census[x] for x in names]}
    totals = [{"pop": 0.0, "kids": 0.0, "cnt": [0] * len(CATS)} for _ in names]
    for c in cells9:
        t = totals[muni9[c]]
        t["pop"] += pop9.get(c, 0.0)
        t["kids"] += kids9.get(c, 0.0)
        if c in cnt9:
            t["cnt"] = [a + b for a, b in zip(t["cnt"], cnt9[c])]
    meta_common["muniTotals"] = [{"pop": round(t["pop"]), "kids": round(t["kids"]), "cnt": t["cnt"]} for t in totals]

    OUT.mkdir(parents=True, exist_ok=True)
    jobs = ((9, cells9, muni9, pop9, kids9, cnt9, bld9, names9), (8, cells8, muni8, pop8, kids8, cnt8, bld8, names8))
    for res, cells, muni_of, pop, kids, cnt, bld, nms in jobs:
        n = len(cells)
        print(f"res {res}: sampling {n * 49:,} points ...")
        lat_s, lon_s = np.empty(n * 49), np.empty(n * 49)
        k = 0
        for c in cells:
            for ch in h3.cell_to_children(c, res + 2):
                lat_s[k], lon_s[k] = h3.cell_to_latlng(ch)
                k += 1
        xs, ys = TO_UTM.transform(lon_s[:k], lat_s[:k])
        S = lambda a: a.reshape(n, 49)  # noqa: E731
        water = S(sample(water_r, ltr, xs, ys))
        land = 1 - np.where(np.isnan(water), 1.0, water)
        slope = S(sample(slope_r, ttr, xs, ys))
        with np.errstate(all="ignore"):
            fv = {
                "land": land.mean(1),
                "tree": np.nan_to_num(S(sample(tree_r, ltr, xs, ys))).mean(1),
                "built": np.nan_to_num(S(sample(built_r, ltr, xs, ys))).mean(1),
                "slope": np.nan_to_num(np.nanmean(np.where(land > 0.5, slope, np.nan), 1), nan=0.0),
                "lu_res": np.nan_to_num(S(sample(helpers["lu_res"], ftr, xs, ys))).mean(1),
                "lu_com": np.nan_to_num(S(sample(helpers["lu_com"], ftr, xs, ys))).mean(1),
                "lu_ind": np.nan_to_num(S(sample(helpers["lu_ind"], ftr, xs, ys))).mean(1),
                "no_truck": np.nan_to_num(S(sample(helpers["no_truck"], ftr, xs, ys))).mean(1),
                "heritage": np.nan_to_num(S(sample(helpers["heritage"], ftr, xs, ys))).mean(1),
                "drive_m": np.nan_to_num(np.nanmin(S(sample(helpers["drive_m"], ftr, xs, ys)), 1), nan=9999),
                "bld": np.array([bld.get(c, 0) for c in cells], dtype=float),
            }
        for j, key in enumerate(["main_m", "school_m", "r15_pop", "r15_shop", "r15_food", "r30_pop", "r30_shop", "r30_food"]):
            fv[key] = netv[res][:, j]

        def rec(i, c):
            f = []
            for key in FIELDS:
                v = float(fv[key][i])
                if v != v:
                    f.append(None)
                elif key in ("land", "tree", "built", "lu_res", "lu_com", "lu_ind", "no_truck", "heritage"):
                    f.append(round(v, 2))
                elif key == "slope":
                    f.append(round(v, 1))
                else:
                    f.append(int(round(v)))
            return [c, muni_of[c], round(pop.get(c, 0.0), 1), round(kids.get(c, 0.0), 1), cnt.get(c, [0] * len(CATS)), f]

        relevant = [i for i, c in enumerate(cells) if pop.get(c, 0) > 0 or c in cnt or fv["bld"][i] > 0 or fv["drive_m"][i] <= 300]
        print(f"  {len(relevant):,} of {n:,} cells kept (people, places, buildings or a drivable road within 300 m)")
        if res == 8:
            payload = dict(meta_common, res=8, cells=[rec(i, cells[i]) for i in relevant],
                           names={cells[i]: dict(nms[cells[i]]) for i in relevant if cells[i] in nms})
            f = OUT / "features_r8.json"
            f.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"  wrote {f.name} ({f.stat().st_size / 1e6:.2f} MB)")
        else:
            (OUT / "features_r9").mkdir(exist_ok=True)
            pos = {cells[i]: i for i in relevant}
            by_m = defaultdict(list)
            for c in pos:
                by_m[muni_of[c]].append(c)
            for m, own in sorted(by_m.items()):
                wanted = set(own)
                for c in own:
                    wanted.update(x for x in h3.grid_disk(c, BUFFER_RINGS) if x in pos)
                payload = dict(meta_common, res=9, municipality=m, cells=[rec(pos[c], c) for c in sorted(wanted)],
                               names={c: dict(nms[c]) for c in wanted if c in nms})
                f = OUT / "features_r9" / f"{slug(names[m])}.json"
                f.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                print(f"  {names[m]:<14} own {len(own):>6}, file {len(wanted):>6} cells, {f.stat().st_size / 1e6:.2f} MB")

    (OUT / "config.json").write_text(json.dumps(CONFIG, ensure_ascii=False, indent=1), encoding="utf-8")
    check = population_check(names, census, kids_census, muni9, pop9, kids9, wp)
    (OUT / "population_check.json").write_text(json.dumps(check, ensure_ascii=False, indent=1), encoding="utf-8")


def population_check(names, census, kids_census, muni9, pop9, kids9, wp):
    """Census vs our sums, WorldPop for comparison, and people around four town centres (both methods)."""
    wpm, pm, km = defaultdict(float), defaultdict(float), defaultdict(float)
    for c, m in muni9.items():
        wpm[m] += wp.get(c, 0.0)
        pm[m] += pop9.get(c, 0.0)
        km[m] += kids9.get(c, 0.0)
    rows = [{"opstina": n, "census2023": census[n], "ours": round(pm[i]), "worldpop2020": round(wpm[i]),
             "worldpop_to_census": round(wpm[i] / census[n], 3),
             "children_6_14_census": round(kids_census[n]["6-14"]), "children_6_14_ours": round(km[i])} for i, n in enumerate(names)]
    centres = {"Podgorica, Trg nezavisnosti": (42.4411, 19.2627), "Nikšić, Trg slobode": (42.7731, 18.9445),
               "Budva, Stari grad": (42.2780, 18.8380), "Bijelo Polje, centar": (43.0383, 19.7476)}
    near = {}
    for name, (la, lo) in centres.items():
        disk = h3.grid_disk(h3.latlng_to_cell(la, lo, 9), 1)  # 7 cells, about 0.74 km2
        near[name] = {"ours_ghsl_census": round(sum(pop9.get(c, 0) for c in disk)), "worldpop": round(sum(wp.get(c, 0) for c in disk))}
    zero = sum(v for c, v in wp.items() if c in muni9 and pop9.get(c, 0) == 0)
    for r in rows:
        print(f"  {r['opstina']:<14} census {r['census2023']:>7,} ours {r['ours']:>7,} WorldPop {r['worldpop2020']:>7,} children {r['children_6_14_ours']:>6,}")
    print("  centres (7 res-9 cells, about 0.74 km2):", near)
    print(f"  WorldPop people in cells with no residential volume: {zero:,.0f}")
    return {"built": "2026-11-10",
            "method": "population per opština = MONSTAT Popis 2023 (Tabela 1), spread inside the opština by GHSL residential built volume 2020 (total minus non-residential); children 6-14 = 4/5 of age 5-9 + age 10-14 (Tabela 4), spread by the WorldPop 2020 child share; WorldPop 2020 constrained shown for comparison",
            "municipalities": rows, "centres_7_cells": near,
            "worldpop_people_in_cells_without_ghsl_residential_volume": round(zero)}


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main()

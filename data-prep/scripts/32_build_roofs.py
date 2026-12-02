"""Roof calculator data: where real settlements are and one roof estimate per building.

Reads:  C:/geosavjet-data/raw/osm/montenegro-latest.osm.pbf (buildings, place nodes),
        C:/geosavjet-data/derived/location/municipalities25.gpkg (25 municipalities),
        web/public/data/solar/yield_100m.bin.gz + yield_meta.json + terrain_100m.bin.gz (kWh per kWp, land cover),
        data-prep/config/solar.json ("roofs" block).
Writes (web/public/data/solar/roofs/, an existing folder is first copied to C:/geosavjet-data/derived/roofs-before-<date>):
  settlement_mask.json.gz  GeoJSON of built-up areas (40 m buffer, closed, >= 8 buildings, minus water and forest)
  <slug>.json.gz           buildings of one municipality: {fields, kinds, rows}, see "fields" inside
  settlements.json         name, municipality, lon, lat, building count (text search without network)
  sources.json             source, licence and honesty notes
Intermediate parse is cached in C:/geosavjet-data/derived/roofs/ so reruns skip the 3 minute OSM read (delete to refresh).
Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/32_build_roofs.py
"""
import gzip
import json
import shutil
import sys
from collections import Counter
from datetime import date
from pathlib import Path

import geopandas as gpd
import numpy as np
import osmium
import shapely
from scipy.spatial import cKDTree
from shapely import wkb
from shapely.geometry import mapping
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import layers, roofs  # noqa: E402

SOLAR = ROOT / "web" / "public" / "data" / "solar"
OUT = SOLAR / "roofs"
OSM = layers.DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
CACHE = layers.DATA_DIR / "derived" / "roofs"
CFG = json.loads((ROOT / "data-prep" / "config" / "solar.json").read_text(encoding="utf-8"))["roofs"]
KINDS = ["house", "apartments", "other"]
PLACES = {"city", "town", "village", "hamlet", "suburb", "neighbourhood"}
FOREST_WATER_COVER = {10, 80, 90, 95}  # ESA WorldCover: tree, water, wetland, mangrove


def read_osm():
    """(buildings GeoDataFrame in EPSG:4326, places DataFrame-like list). Buildings are kept as OSM polygons."""
    drop = set(CFG["drop_building"])
    wkbf = osmium.geom.WKBFactory()
    rows, places, dropped = [], [], Counter()
    fp = osmium.FileProcessor(str(OSM), osmium.osm.NODE | osmium.osm.WAY | osmium.osm.AREA).with_locations().with_areas()
    for o in fp:
        t = o.tags
        if len(t) == 0:
            continue
        if o.is_node():
            if t.get("place") in PLACES and o.location.valid():
                name = roofs.place_name(t)
                if name:
                    places.append((name, o.location.lon, o.location.lat))
        elif o.is_area() and "building" in t:
            kind = roofs.building_kind(t, drop)
            if kind is None:
                dropped[t.get("building")] += 1
                continue
            try:
                g = wkb.loads(wkbf.create_multipolygon(o), hex=True)
            except Exception:
                continue
            rows.append({"kind": kind, "height": roofs.parse_number(t.get("height")),
                         "levels": roofs.parse_number(t.get("building:levels")), "geometry": g})
    print(f"buildings read {len(rows)}; dropped by type {sum(dropped.values())}: {dropped.most_common(8)}")
    return gpd.GeoDataFrame(rows, geometry="geometry", crs="EPSG:4326"), places


def load_buildings():
    gp, pp = CACHE / "buildings.gpkg", CACHE / "places.json"
    if gp.exists() and pp.exists():
        print("using cached OSM parse")
        return gpd.read_file(gp), json.loads(pp.read_text(encoding="utf-8"))
    CACHE.mkdir(parents=True, exist_ok=True)
    b, places = read_osm()
    b.to_file(gp, driver="GPKG")
    pp.write_text(json.dumps(places, ensure_ascii=False), encoding="utf-8")
    return b, places


def prepare(b, munis):
    """Footprint filter, UTM geometry, municipality, azimuth, yield. Returns the GeoDataFrame in EPSG:32634."""
    b = b.to_crs(layers.CRS)
    b["area"] = b.geometry.area
    n0 = len(b)
    b = b[b["area"] >= CFG["min_footprint_m2"]].copy()
    print(f"footprints under {CFG['min_footprint_m2']} m2 removed: {n0 - len(b)}; kept {len(b)}")
    b["cen"] = b.geometry.centroid
    pts = gpd.GeoDataFrame(b[["cen"]].rename(columns={"cen": "geometry"}), geometry="geometry", crs=layers.CRS)
    mu = munis.to_crs(layers.CRS)[["slug", "name", "geometry"]]
    j = gpd.sjoin(pts, mu, how="left", predicate="within")
    j = j[~j.index.duplicated()]
    lost = j["slug"].isna()
    if lost.any():  # coast and border slivers: nearest municipality within 500 m, else dropped
        near = gpd.sjoin_nearest(pts[lost.values], mu, how="left", max_distance=500)
        near = near[~near.index.duplicated()]
        j.loc[near.index, ["slug", "name"]] = near[["slug", "name"]].values
    b["slug"], b["muni"] = j["slug"], j["name"]
    print(f"outside every municipality (dropped): {int(b['slug'].isna().sum())}")
    b = b[b["slug"].notna()].copy()
    az = []
    for g in b.geometry:
        poly = max(g.geoms, key=lambda p: p.area) if g.geom_type == "MultiPolygon" else g
        az.append(roofs.longest_edge_azimuth(list(poly.exterior.coords)))
    b["az"] = az
    meta = json.loads((SOLAR / "yield_meta.json").read_text(encoding="utf-8"))
    grid = np.frombuffer(gzip.decompress((SOLAR / "yield_100m.bin.gz").read_bytes()), dtype="uint8").reshape(meta["height"], meta["width"])
    y = [roofs.yield_at(grid, meta, c.x, c.y) for c in b["cen"]]
    b["yield"] = y
    b["kwh"] = [roofs.kwh_per_m2(v, CFG["kwp_per_m2"], CFG["usable_roof_share"]) for v in y]
    print(f"buildings with no yield value (outside grid): {sum(v is None for v in y)}")
    return b, meta


def settlement_mask(b, meta):
    """Built-up polygons in EPSG:32634 (before simplifying), and the building count of each kept group."""
    buf, close, min_n = CFG["settlement_buffer_m"], CFG["settlement_close_m"], CFG["min_group_buildings"]
    kp = CACHE / "groups_kept.gpkg"
    if kp.exists():
        keep = gpd.read_file(kp)
        print(f"using cached groups: {len(keep)}", flush=True)
    else:
        # coarse buffers (quad_segs=2) and 2 m simplified footprints: the union of 220 000 round polygons is far too slow
        merged = shapely.union_all(shapely.buffer(shapely.simplify(b.geometry.values, 2), buf, quad_segs=2))
        closed = merged.buffer(close, quad_segs=2).buffer(-close, quad_segs=2)
        parts = list(closed.geoms) if closed.geom_type == "MultiPolygon" else [closed]
        groups = gpd.GeoDataFrame(geometry=parts, crs=layers.CRS)
        cen = gpd.GeoDataFrame(geometry=b["cen"].values, crs=layers.CRS)
        cnt = gpd.sjoin(cen, groups, predicate="within").groupby("index_right").size()
        keep = groups.loc[cnt[cnt >= min_n].index]
        keep.to_file(kp, driver="GPKG")
        print(f"groups {len(groups)}, kept with >= {min_n} buildings: {len(keep)}", flush=True)
    # water and forest from the 100 m land-cover plane; the buildings themselves stay (a house in a tree cell is still a house)
    tm = json.loads((SOLAR / "terrain_meta.json").read_text(encoding="utf-8"))
    raw = np.frombuffer(gzip.decompress((SOLAR / "terrain_100m.bin.gz").read_bytes()), dtype="uint8")
    cover = raw.reshape(3, tm["height"], tm["width"])[2].astype("int32") * 10
    bad = np.isin(cover, list(FOREST_WATER_COVER))
    rows, cols = np.nonzero(bad)
    x0, y1, cm = meta["x0"], meta["y1"], meta["cell_m"]
    cells = shapely.box(x0 + cols * cm, y1 - (rows + 1) * cm, x0 + (cols + 1) * cm, y1 - rows * cm)
    tree = shapely.STRtree(cells)
    area_before = keep.geometry.area.sum()
    houses = shapely.STRtree(shapely.buffer(b.geometry.values, 8, quad_segs=2))
    out = []
    for g in keep.geometry:  # per group: only the nature cells that touch it, so no country-wide polygon is ever built
        hit = tree.query(g, predicate="intersects")
        if len(hit):
            g = g.difference(shapely.union_all(cells[hit]))
        near = houses.query(g.envelope)  # a house in a tree cell is still a house: put every building back
        if len(near):
            g = g.union(shapely.union_all(shapely.buffer(b.geometry.values[near], 8, quad_segs=2)))
        out.append(g)
    masked = unary_union(out)
    print(f"mask area {area_before / 1e6:.1f} km2 before, {masked.area / 1e6:.1f} km2 after water and forest", flush=True)
    return masked


def write_mask(masked):
    parts = list(masked.geoms) if masked.geom_type == "MultiPolygon" else [masked]
    parts = [p.simplify(CFG["simplify_m"], preserve_topology=True) for p in parts if p.area > 800]
    g = gpd.GeoDataFrame(geometry=parts, crs=layers.CRS).to_crs("EPSG:4326")

    def rc(c):
        return [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], (int, float)) else [rc(x) for x in c]
    fc = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {}, "geometry": {"type": mapping(p)["type"], "coordinates": rc(mapping(p)["coordinates"])}}
        for p in g.geometry]}
    data = json.dumps(fc, separators=(",", ":")).encode()
    (OUT / "settlement_mask.json.gz").write_bytes(gzip.compress(data, 9, mtime=0))
    print(f"settlement_mask.json.gz: {len(parts)} polygons, {len(data) / 1e6:.2f} MB raw, "
          f"{(OUT / 'settlement_mask.json.gz').stat().st_size / 1e6:.2f} MB gz")


def write_municipalities(b):
    g = b.copy()
    g["lon"], g["lat"] = (gpd.GeoSeries(g["cen"], crs=layers.CRS).to_crs("EPSG:4326").x,
                          gpd.GeoSeries(g["cen"], crs=layers.CRS).to_crs("EPSG:4326").y)
    stats = {}
    for slug, d in g.groupby("slug"):
        rows = [[round(r.lon, 5), round(r.lat, 5), int(round(r.area)),
                 None if np.isnan(r.height) else round(float(r.height), 1),
                 None if np.isnan(r.levels) else int(r.levels),
                 int(r.az), KINDS.index(r.kind),
                 None if r.kwh is None or np.isnan(r.kwh) else int(round(r.kwh))] for r in d.itertuples()]
        doc = {"slug": slug, "name": d["muni"].iloc[0], "count": len(rows),
               "fields": ["lon", "lat", "area_m2", "height_m", "levels", "azimuth_deg", "kind", "kwh_m2_year"],
               "kinds": KINDS,
               "note": "OSM footprints, not roofs. kwh_m2_year = yield_100m x kwp_per_m2 x usable_roof_share per m2 of footprint; "
                       "roof pitch is unknown. azimuth_deg is the longest footprint edge (0..179), not the roof slope direction.",
               "usable_roof_share": CFG["usable_roof_share"], "kwp_per_m2": CFG["kwp_per_m2"], "rows": rows}
        path = OUT / f"{slug}.json.gz"
        path.write_bytes(gzip.compress(json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))
        stats[slug] = (len(rows), path.stat().st_size)
    big = {k: v for k, v in stats.items() if v[1] > 5e6}
    print(f"municipality files {len(stats)}, largest {max(stats.items(), key=lambda kv: kv[1][1])}, over 5 MB: {big or 'none'}")
    return g


def write_settlements(g, places, munis):
    ps = gpd.GeoDataFrame({"name": [p[0] for p in places]}, geometry=gpd.points_from_xy([p[1] for p in places], [p[2] for p in places]),
                          crs="EPSG:4326").to_crs(layers.CRS)
    xy = np.c_[ps.geometry.x, ps.geometry.y]
    bx = np.c_[g["cen"].x, g["cen"].y]
    dist, idx = cKDTree(xy).query(bx, distance_upper_bound=CFG["place_max_dist_m"])
    ok = np.isfinite(dist)
    counts = np.bincount(idx[ok], minlength=len(ps))
    mu = munis.to_crs(layers.CRS)[["name", "geometry"]].rename(columns={"name": "municipality"})
    ps["count"] = counts
    ps = ps[ps["count"] >= CFG["min_group_buildings"]]
    ps = gpd.sjoin(ps, mu, how="left", predicate="within")
    ps = ps[~ps.index.duplicated()]
    ll = ps.to_crs("EPSG:4326")
    out = [{"name": r.name, "municipality": None if r.municipality != r.municipality else r.municipality,
            "lon": round(r.geometry.x, 5), "lat": round(r.geometry.y, 5), "buildings": int(r.count)}
           for r in ll.itertuples()]
    out.sort(key=lambda d: -d["buildings"])
    (OUT / "settlements.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"settlements.json: {len(out)} places with >= {CFG['min_group_buildings']} buildings within {CFG['place_max_dist_m']} m; "
          f"{sum(d['municipality'] is None for d in out)} outside the 25 municipalities")


def write_sources(b):
    n = len(b)
    info = {
        "source": "OpenStreetMap contributors, Geofabrik extract montenegro-latest.osm.pbf (ODbL). Yield: yield_100m.bin.gz (PVGIS-calibrated model). "
                  "Water and forest: ESA WorldCover 10 m (CC BY 4.0).",
        "buildings": n,
        "tags_present": {"height": int(b["height"].notna().sum()), "levels": int(b["levels"].notna().sum()),
                         "kind_house": int((b["kind"] == "house").sum()), "kind_apartments": int((b["kind"] == "apartments").sum()),
                         "kind_other_untagged_or_other": int((b["kind"] == "other").sum())},
        "cannot_see": "These are OSM footprints, not roofs. Roof pitch, shape, material, shading from trees and neighbours, "
                      "obstacles (chimneys, dormers) and missing buildings are unknown. Height or storeys are tagged on a small share only. "
                      "Most buildings are tagged only as 'yes', so their kind is 'other', not a guess.",
        "assumptions": {"usable_roof_share": CFG["usable_roof_share"], "kwp_per_m2": CFG["kwp_per_m2"],
                        "note": "privremeno, ceka potvrdu strucnjaka (data-prep/config/solar.json, block roofs)"},
        "privacy": "No owner names, no house numbers, no addresses are stored.",
        "built": str(date.today()),
    }
    (OUT / "sources.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    print("tags present:", info["tags_present"])


def main():
    if OUT.exists() and any(OUT.iterdir()):
        bak = layers.DATA_DIR / "derived" / f"roofs-before-{date.today()}"
        if not bak.exists():
            shutil.copytree(OUT, bak)
            print(f"previous output copied to {bak}")
    OUT.mkdir(parents=True, exist_ok=True)
    munis = gpd.read_file(layers.BORDERS_25)
    raw, places = load_buildings()
    b, meta = prepare(raw, munis)
    write_mask(settlement_mask(b, meta))
    g = write_municipalities(b)
    write_settlements(g, places, munis)
    write_sources(b)


if __name__ == "__main__":
    main()

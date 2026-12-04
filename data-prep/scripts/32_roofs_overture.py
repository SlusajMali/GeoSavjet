"""Rebuild the per-municipality roof files from OSM roofs (priority 1) + Overture buildings that are not OSM-sourced
and do not intersect any OSM building (priority 2, src "ml"). Adds one field "src" ("osm" | "ml") to every row.
OSM rows are read from the backup of the pure-OSM files (C:/geosavjet-data/derived/roofs-osm-backup-2026-12-04), so reruns are stable.
Reads: that backup, C:/geosavjet-data/derived/roofs/buildings.gpkg (OSM polygons, cached by 32_build_roofs.py),
       C:/geosavjet-data/raw/overture-buildings/mne_buildings.parquet, me.json.
Writes: web/public/data/solar/roofs/<slug>.json.gz and web/public/data/solar/roofs-ml/<slug>.json.gz (GeoJSON outlines of the
        src "ml" rows only, property i = row index in the roofs file; the base map already draws the OSM ones) (first run copies the current files to the backup folder).
Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/32_roofs_overture.py"""
import gzip, importlib.util, json, shutil, sys
from pathlib import Path
import geopandas as gpd, numpy as np, shapely

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import layers, roofs  # noqa: E402

spec = importlib.util.spec_from_file_location("build_roofs", ROOT / "data-prep/scripts/32_build_roofs.py")
br = importlib.util.module_from_spec(spec)
spec.loader.exec_module(br)

OUT = br.OUT
BAK = layers.DATA_DIR / "derived" / "roofs-osm-backup-2026-12-04"
PQ = layers.DATA_DIR / "raw" / "overture-buildings" / "mne_buildings.parquet"
ZATON = (19.7913, 43.0003)
OUT_ML = OUT.parent / "roofs-ml"


def box_count(rows, lon, lat, half=0.5):
    dy, dx = half / 111.2, half / (111.2 * np.cos(np.radians(lat)))
    return sum(1 for r in rows if abs(r[0] - lon) <= dx and abs(r[1] - lat) <= dy)


def main():
    if not BAK.exists():
        shutil.copytree(OUT, BAK)
        print(f"backup -> {BAK}")
    g = gpd.read_parquet(PQ, columns=["geometry", "sources", "height", "num_floors", "subtype", "class"])
    cen = g.geometry.centroid
    me = shapely.union_all([shapely.geometry.shape(f["geometry"]) for f in json.load(open(ROOT / "me.json"))["features"]])
    ds = g["sources"].map(lambda s: {x["dataset"] for x in s} if s is not None and len(s) else set())
    keep = shapely.contains_xy(me, cen.x.values, cen.y.values) & ~ds.map(lambda s: "OpenStreetMap" in s).values
    g = g[keep]
    print("Overture inside Montenegro, not OSM-sourced:", len(g))
    # drop those touching any OSM building
    osm, _ = br.load_buildings()
    hit = gpd.sjoin(g[["geometry"]], osm[["geometry"]], predicate="intersects").index.unique()
    g = g[~g.index.isin(hit)]
    print("after removing OSM overlaps:", len(g))
    drop = set(br.CFG["drop_building"])
    kinds = [roofs.building_kind({"building": c or s or "yes"}, drop) for c, s in zip(g["class"], g["subtype"])]
    b = gpd.GeoDataFrame({"kind": kinds, "height": g["height"].astype(float).values,
                          "levels": g["num_floors"].astype(float).values}, geometry=g.geometry.values, crs=g.crs)
    b = b[b["kind"].notna()]
    munis = gpd.read_file(layers.BORDERS_25)
    b, _ = br.prepare(b, munis)
    b["lon"] = gpd.GeoSeries(b["cen"], crs=layers.CRS).to_crs("EPSG:4326").x.values
    b["lat"] = gpd.GeoSeries(b["cen"], crs=layers.CRS).to_crs("EPSG:4326").y.values
    OUT_ML.mkdir(exist_ok=True)
    b["geom"] = gpd.GeoSeries(b.geometry, crs=layers.CRS).to_crs("EPSG:4326").values
    tot_b = tot_a = 0
    z_b = z_a = 0
    for f in sorted(BAK.glob("*.json.gz")):
        if f.name == "settlement_mask.json.gz":
            continue
        doc = json.loads(gzip.decompress(f.read_bytes()))
        osm_rows = doc["rows"]
        new, feats = [], []
        for r in b[b["slug"] == doc["slug"]].itertuples():
            feats.append({"type": "Feature", "properties": {"i": len(osm_rows) + len(new)},
                          "geometry": shapely.geometry.mapping(shapely.set_precision(r.geom, 1e-6))})
            new.append([round(r.lon, 5), round(r.lat, 5), int(round(r.area)),
                        None if np.isnan(r.height) else round(float(r.height), 1),
                        None if np.isnan(r.levels) else int(r.levels), int(r.az), br.KINDS.index(r.kind),
                        None if r.kwh is None or np.isnan(r.kwh) else int(round(r.kwh))])
        doc["fields"] = doc["fields"] + ["src"]
        doc["rows"] = [r + ["osm"] for r in osm_rows] + [r + ["ml"] for r in new]
        doc["count"] = len(doc["rows"])
        doc["note"] += " Rows with src 'ml' are Overture buildings (Microsoft ML footprints) that touch no OSM building; src 'osm' are OSM."
        p = OUT / f.name
        p.write_bytes(gzip.compress(json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))
        (OUT_ML / f.name).write_bytes(gzip.compress(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")).encode(), 9, mtime=0))
        z_b += box_count(osm_rows, *ZATON); z_a += box_count(doc["rows"], *ZATON)
        tot_b += len(osm_rows); tot_a += len(doc["rows"])
        print(f"{doc['slug']:14s} {len(osm_rows):6d} -> {len(doc['rows']):6d}  {p.stat().st_size / 1024:.0f} KiB")
    print(f"TOTAL {tot_b} -> {tot_a}; Zaton 1 km box {z_b} -> {z_a}")
    print("largest file MiB:", max(p.stat().st_size for p in OUT.glob("*.json.gz")) / 2**20)
    print("largest ML outline file MiB:", max(p.stat().st_size for p in OUT_ML.glob("*.json.gz")) / 2**20)


if __name__ == "__main__":
    main()

"""Extract lake polygons for Monitoring kvaliteta vode from the OSM extract.

Reads:  OSM extract (natural=water areas), geoBoundaries ADM1 (country outline),
        data-prep/config/water_lakes.json (which lakes, name + bbox).
Writes: DATA_DIR/raw/water/lakes.geojson  (one feature per lake: shore polygon, inner core, outer
        reference area, all in EPSG:4326; the Earth Engine export reads this)
        web/public/data/water/lakes.json   (simplified shore polygons + metadata for the web app)
No scoring here: only geometry. Polygons are volunteer-drawn (OSM) and show a mapped shoreline, not
the water level of any given day.
"""
import json
import os
import warnings
from pathlib import Path

import geopandas as gpd
import osmium
import shapely.wkb as wkb
from dotenv import load_dotenv
from shapely.geometry import box, mapping
from shapely.ops import unary_union

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
CFG = json.loads((ROOT / "data-prep" / "config" / "water_lakes.json").read_text(encoding="utf-8"))
UTM = "EPSG:32634"
SIMPLIFY_M = 25


def read_water_areas():
    """All named natural=water areas: (name, osm id, shapely geometry in WGS84)."""
    wf = osmium.geom.WKBFactory()
    fp = osmium.FileProcessor(
        str(DATA / "raw" / "osm" / "montenegro-latest.osm.pbf"),
        osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION | osmium.osm.AREA,
    ).with_areas()
    out = []
    for o in fp:
        if not o.is_area() or o.tags.get("natural") != "water":
            continue
        name = o.tags.get("name")
        if not name:
            continue
        try:
            geom = wkb.loads(wf.create_multipolygon(o), hex=True)
        except Exception:  # noqa: BLE001 - broken OSM geometry, skip
            continue
        out.append((name, o.orig_id(), geom))
    return out


def to_4326(g):
    return gpd.GeoSeries([g], crs=UTM).to_crs(4326).iloc[0]


def rnd(c):
    return [rnd(x) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], 5), round(c[1], 5)]


def main():
    areas = read_water_areas()
    country = gpd.read_file(DATA / "raw" / "boundaries" / "geoBoundaries-MNE-ADM1.geojson").to_crs(4326).geometry.union_all()  # me.json is too coarse at the lake
    rows, web = [], []
    for lake in CFG["lakes"]:
        w, s, e, n = lake["bbox"]
        window = box(w, s, e, n)
        parts = [(i, g) for name, i, g in areas if lake["osm_name"].lower() in name.lower() and g.intersects(window)]
        if not parts:
            raise SystemExit(f"no OSM polygon for {lake['id']}")
        geom = unary_union([g for _, g in parts])
        if lake.get("clip_to_country"):
            geom = geom.intersection(country)
        shore = gpd.GeoSeries([geom], crs=4326).to_crs(UTM).iloc[0]
        inner = shore.buffer(-lake["inner_m"])
        if inner.is_empty:
            raise SystemExit(f"core of {lake['id']} is empty after pulling in {lake['inner_m']} m")
        outer = shore.buffer(lake.get("outer_m", CFG["outer_m"]))
        area_km2 = shore.area / 1e6
        print(f"{lake['id']:<11} osm ids {[i for i, _ in parts]}  shore {area_km2:7.2f} km2  core {inner.area / 1e6:7.2f} km2  outer {outer.area / 1e6:7.2f} km2")
        rows.append({
            "type": "Feature",
            "properties": {"id": lake["id"], "shore_km2": area_km2, "core_km2": inner.area / 1e6, "outer_km2": outer.area / 1e6},
            "geometry": mapping(to_4326(shore)),
            "core": mapping(to_4326(inner)),
            "outer": mapping(to_4326(outer)),
        })
        simple = to_4326(shore.simplify(SIMPLIFY_M))
        geo = json.loads(json.dumps(mapping(simple), default=float))
        geo["coordinates"] = rnd(geo["coordinates"])
        web.append({
            "id": lake["id"], "label": lake["label"], "kind": lake["kind"], "region": lake["region"],
            "area_km2": round(area_km2, 2), "scale_m": lake["scale_m"],
            "centre": [round(simple.centroid.x, 5), round(simple.centroid.y, 5)],
            "geometry": geo,
        })

    raw_out = DATA / "raw" / "water"
    raw_out.mkdir(parents=True, exist_ok=True)
    (raw_out / "lakes.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": rows}), encoding="utf-8")
    out = ROOT / "web" / "public" / "data" / "water"
    out.mkdir(parents=True, exist_ok=True)
    payload = {"lakes": web, "excluded": CFG["excluded"], "simplified_m": SIMPLIFY_M}
    (out / "lakes.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote lakes.json ({(out / 'lakes.json').stat().st_size / 1e3:.0f} kB)")


if __name__ == "__main__":
    main()

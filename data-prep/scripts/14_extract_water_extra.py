"""Geometry of the extra monitored water bodies (more lakes, wide rivers, the sea off six coastal municipalities).

Reads:  OSM extract (natural=water areas, natural=coastline), web/public/data/boundaries.json,
        web/public/data/water/rivers.json (our OSM river lines), data-prep/config/water_extra.json.
Writes: DATA_DIR/raw/water/extra.geojson   one feature per body with `core` and `outer` geometry (Earth Engine reads this)
        web/public/data/water/monitor.json   small metadata + simplified shapes for the browser
Nothing is scored here. The sea strip is the water between 60 m and 2.5 km off the OSM coastline (right-hand side of the
coastline direction, OSM keeps land on the left), cut per municipality by the nearest coastline pieces.
"""
import json
import os
import warnings
from pathlib import Path

import geopandas as gpd
import osmium
import shapely.wkb as wkb
from dotenv import load_dotenv
from shapely.geometry import LineString, MultiLineString, mapping, shape
from shapely.ops import linemerge, unary_union

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
CFG = json.loads((ROOT / "data-prep" / "config" / "water_extra.json").read_text(encoding="utf-8"))
WEB = ROOT / "web" / "public" / "data"
UTM = "EPSG:32634"


def to4326(g):
    return gpd.GeoSeries([g], crs=UTM).to_crs(4326).iloc[0]


def to_utm(g):
    return gpd.GeoSeries([g], crs=4326).to_crs(UTM).iloc[0]


def rnd(c, nd=5):
    return [rnd(x, nd) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], nd), round(c[1], nd)]


def gj(geom, nd=5):
    m = json.loads(json.dumps(mapping(geom), default=float))
    m["coordinates"] = rnd(m["coordinates"], nd)
    return m


def read_osm():
    names = {c["match_name"] for c in CFG["lakes"]}
    wf = osmium.geom.WKBFactory()
    fp = osmium.FileProcessor(str(DATA / "raw" / "osm" / "montenegro-latest.osm.pbf"), osmium.osm.NODE | osmium.osm.WAY | osmium.osm.AREA).with_areas()
    areas, coast = {}, []
    for o in fp:
        t = o.tags
        if o.is_area():
            n = (t.get("name") or "").lower()
            if n in names and (t.get("natural") == "water" or t.get("landuse") == "reservoir"):
                try:
                    areas.setdefault(n, []).append(wkb.loads(wf.create_multipolygon(o), hex=True))
                except Exception:  # noqa: BLE001
                    pass
        elif t.get("natural") == "coastline":
            try:
                coast.append(wkb.loads(wf.create_linestring(o), hex=True))
            except Exception:  # noqa: BLE001
                pass
    return areas, coast


def municipalities():
    b = json.loads((WEB / "boundaries.json").read_text(encoding="utf-8"))
    return {f["properties"]["slug"]: (f["properties"]["name"], shape(f["geometry"])) for f in b["features"]}


def muni_hits(geom_utm, M_utm, min_share=0.0, by_length=False):
    out = []
    tot = geom_utm.length if by_length else geom_utm.area
    for slug, g in M_utm.items():
        if not geom_utm.intersects(g):
            continue
        part = geom_utm.intersection(g)
        v = part.length if by_length else part.area
        if tot and v / tot > min_share:
            out.append((slug, v))
    out.sort(key=lambda x: -x[1])
    return [s for s, _ in out]


def main():
    areas, coast = read_osm()
    M = municipalities()
    M_utm = {s: to_utm(g) for s, (_, g) in M.items()}
    country = gpd.read_file(DATA / "raw" / "boundaries" / "geoBoundaries-MNE-ADM1.geojson").to_crs(4326).geometry.union_all()
    country_utm = to_utm(country)
    feats, web = [], []

    def add(bid, typ, label, kind, region, scale, shore, core, outer, munis, extra=None, simplify_web=25):
        s_km2 = shore.area / 1e6
        feats.append({
            "type": "Feature",
            "properties": {"id": bid, "type": typ, "shore_km2": s_km2, "core_km2": core.area / 1e6, "outer_km2": outer.area / 1e6},
            "geometry": mapping(to4326(shore.simplify(8))),
            "core": mapping(to4326(core.simplify(8))),
            "outer": mapping(to4326(outer.simplify(8))),
        })
        w = {"id": bid, "type": typ, "label": label, "kind": kind, "region": region, "scale_m": scale, "area_km2": round(s_km2, 2), "m": munis}
        if extra:
            w.update(extra)
        web.append(w)
        return w

    # ---------------------------------------------------------------- lakes
    for c in CFG["lakes"]:
        parts = areas.get(c["match_name"], [])
        if not parts:
            print(f"!! no OSM polygon for {c['id']}")
            continue
        geom = unary_union(parts)
        shore = to_utm(geom)
        if c.get("clip_to_country"):
            shore = shore.intersection(country_utm)
        shore = shore.buffer(0)
        inner = shore.buffer(-c["inner_m"])
        if inner.is_empty:
            inner = shore.buffer(-c["inner_m"] / 2)
        if inner.is_empty:
            print(f"!! core of {c['id']} is empty, skipped")
            continue
        outer = shore.buffer(c.get("outer_m", 40))
        simple = to4326(shore.simplify(15))
        if simple.geom_type == "MultiPolygon":
            simple = max(simple.geoms, key=lambda g: g.area)
        munis = muni_hits(shore, M_utm, 0.02)
        w = add(c["id"], "lake", c["label"], c["kind"], c["region"], c["scale_m"], shore, inner, outer, munis,
                {"centre": [round(simple.centroid.x, 5), round(simple.centroid.y, 5)], "geometry": gj(simple)})
        print(f"lake  {c['id']:<14} {len(parts)} parts, {w['area_km2']:6.3f} km2, core {inner.area/1e6:.3f}, {munis}")

    # ---------------------------------------------------------------- rivers
    rivers = json.loads((WEB / "water" / "rivers.json").read_text(encoding="utf-8"))["features"]
    for c in CFG["rivers"]:
        lines = [shape(f["geometry"]) for f in rivers if f["properties"].get("n") == c["name"]]
        if not lines:
            print(f"!! no river lines for {c['name']}")
            continue
        u = unary_union(lines)
        merged = linemerge(u) if u.geom_type == "MultiLineString" else u
        line = to_utm(merged)
        length_km = line.length / 1000
        core, outer = line.buffer(c["core_m"]), line.buffer(c["outer_m"])
        munis = muni_hits(line, M_utm, 0.02, by_length=True)
        b = merged.bounds
        simple = to4326(line.simplify(15))
        w = add(c["id"], "river", c["label"], "rijeka", c["region"], c["scale_m"], core, core, outer, munis,
                {"river": c["name"], "length_km": round(length_km, 1), "bb": [round(x, 4) for x in b],
                 "centre": [round((b[0] + b[2]) / 2, 5), round((b[1] + b[3]) / 2, 5)]})
        w["area_km2"] = round(core.area / 1e6, 3)
        print(f"river {c['id']:<14} {length_km:6.1f} km, core {core.area/1e6:.3f} km2, outer {outer.area/1e6:.3f}, {munis}")

    # ---------------------------------------------------------------- sea
    coast_utm = [to_utm(g) for g in coast]
    merged = linemerge(MultiLineString([g for g in coast_utm if g.length > 0]))
    lines = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
    # single-sided buffer: negative distance = right-hand side = the sea (OSM coastline keeps land on the left)
    d0, d1 = CFG["sea_inner_m"], CFG["sea_outer_m"]
    claimed = None
    for c in CFG["sea"]:
        zone = M_utm[c["muni"]].buffer(200)
        piece = unary_union([ln.intersection(zone) for ln in lines])
        if claimed is not None:
            piece = piece.difference(claimed.buffer(2))
        claimed = piece if claimed is None else unary_union([claimed, piece])
        segs = [g for g in (piece.geoms if hasattr(piece, "geoms") else [piece]) if g.geom_type in ("LineString", "LinearRing") and g.length > 20]
        if not segs:
            print(f"!! no coastline for {c['id']}")
            continue
        far = unary_union([s.buffer(-d1, single_sided=True, cap_style="flat") for s in segs])
        near = unary_union([s.buffer(-d0, single_sided=True, cap_style="flat") for s in segs])
        strip = far.difference(near).buffer(0)
        strip = strip.buffer(-5).buffer(5).simplify(20)
        coast_km = sum(s.length for s in segs) / 1000
        simple = to4326(strip.simplify(40))
        w = add(c["id"], "sea", c["label"], "more", M[c["muni"]][0], c["scale_m"], strip, strip, strip, [c["muni"]],
                {"centre": [round(simple.centroid.x, 5), round(simple.centroid.y, 5)], "geometry": gj(simple, 4), "coast_km": round(coast_km, 1)})
        print(f"sea   {c['id']:<14} coast {coast_km:5.1f} km, strip {strip.area/1e6:6.1f} km2")

    (DATA / "raw" / "water").mkdir(parents=True, exist_ok=True)
    (DATA / "raw" / "water" / "extra.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}), encoding="utf-8")
    out = WEB / "water" / "monitor.json"
    out.write_text(json.dumps({"bodies": web}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote extra.geojson ({len(feats)} bodies) and monitor.json ({out.stat().st_size / 1e3:.0f} kB)")


if __name__ == "__main__":
    main()

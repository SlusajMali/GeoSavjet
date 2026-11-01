"""Build the small overlay layers for the Solarni potencijal page from the OSM extract we already hold.

Reads:  C:/geosavjet-data/raw/osm/montenegro-latest.osm.pbf, C:/geosavjet-data/raw/solar/pvgis/*.json (PVGIS monthly output),
        C:/geosavjet-data/raw/solar/points.json (names of the 10 validation places).
Writes (web/public/data/solar/, existing files are never overwritten):
  protected.json     GeoJSON, polygons tagged boundary=national_park / protected_area / leisure=nature_reserve in OSM (simplified)
  grid_lines.json    GeoJSON, power=line / minor_line / cable and substation points from OSM
  pvgis_monthly.json monthly PV energy (kWh per kWp) from PVGIS for the 10 named validation places
  layers_sources.json  source, licence and honesty notes for the files above
OSM protected areas are incomplete (Natura 2000 is mostly missing), so the page labels the layer "djelimicno, iz OSM-a".
"""
import json
import sys
from pathlib import Path

import osmium
from shapely import wkb
from shapely.geometry import mapping, shape

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import layers  # noqa: E402

OUT = ROOT / "web" / "public" / "data" / "solar"
OSM = layers.DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
PVGIS = layers.DATA_DIR / "raw" / "solar" / "pvgis"
POINTS = layers.DATA_DIR / "raw" / "solar" / "points.json"
BBOX = (18.3, 41.8, 20.5, 43.7)


def write_new(path: Path, obj) -> None:
    if path.exists():
        raise FileExistsError(f"{path} exists; nothing was overwritten.")
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")


def round_coords(geom, nd=4):
    def rc(c):
        return [round(c[0], nd), round(c[1], nd)] if isinstance(c[0], (int, float)) else [rc(x) for x in c]
    g = mapping(geom)
    g["coordinates"] = rc(g["coordinates"])
    return g


def in_bbox(x, y):
    return BBOX[0] <= x <= BBOX[2] and BBOX[1] <= y <= BBOX[3]


def read_osm():
    wkbf = osmium.geom.WKBFactory()
    protected, lines, subst = [], [], []
    fp = osmium.FileProcessor(str(OSM), osmium.osm.NODE | osmium.osm.WAY | osmium.osm.AREA).with_locations().with_areas()
    for o in fp:
        t = o.tags
        if len(t) == 0:
            continue
        if o.is_area():
            b, lei = t.get("boundary"), t.get("leisure")
            if b in ("national_park", "protected_area") or lei == "nature_reserve":
                try:
                    g = wkb.loads(wkbf.create_multipolygon(o), hex=True)
                except Exception:
                    continue
                c = g.representative_point()
                if not in_bbox(c.x, c.y):
                    continue
                protected.append((g, t.get("name") or t.get("name:sr") or "", t.get("protect_class") or "", b or lei))
        elif o.is_way():
            if t.get("power") in ("line", "minor_line", "cable"):
                pts = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
                if len(pts) > 1 and in_bbox(*pts[0]):
                    lines.append((pts, t.get("power"), t.get("voltage") or ""))
        elif o.is_node():
            if t.get("power") == "substation" and o.location.valid() and in_bbox(o.location.lon, o.location.lat):
                subst.append((o.location.lon, o.location.lat))
    return protected, lines, subst


def main():
    protected, lines, subst = read_osm()
    feats = []
    for g, name, pclass, kind in protected:
        g = g.simplify(0.0008, preserve_topology=True)
        if g.is_empty:
            continue
        feats.append({"type": "Feature", "properties": {"name": name, "class": pclass, "kind": kind}, "geometry": round_coords(g)})
    write_new(OUT / "protected.json", {"type": "FeatureCollection", "features": feats})

    lf = [
        {"type": "Feature", "properties": {"kind": k, "voltage": v}, "geometry": {"type": "LineString", "coordinates": [[round(x, 4), round(y, 4)] for x, y in pts]}}
        for pts, k, v in lines
    ]
    lf += [{"type": "Feature", "properties": {"kind": "substation"}, "geometry": {"type": "Point", "coordinates": [round(x, 4), round(y, 4)]}} for x, y in subst]
    write_new(OUT / "grid_lines.json", {"type": "FeatureCollection", "features": lf})

    pts = json.loads(POINTS.read_text(encoding="utf-8"))["validation"]
    monthly = []
    for name, lat, lon in pts:
        f = PVGIS / f"{lat:.4f}_{lon:.4f}.json"
        if not f.exists():
            print("missing", f.name)
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        months = [round(m["E_m"], 1) for m in d["outputs"]["monthly"]["fixed"]]
        year = round(d["outputs"]["totals"]["fixed"]["E_y"], 0)
        monthly.append({"name": name, "lat": lat, "lon": lon, "E_m": months, "E_y": year})
    write_new(OUT / "pvgis_monthly.json", {"unit": "kWh po kWp mjesecno", "source": "PVGIS v5.2 (EU JRC), 30 deg tilt, south, 14 % loss", "places": monthly})

    write_new(OUT / "layers_sources.json", {
        "protected.json": {"source": "OpenStreetMap contributors via Geofabrik extract montenegro-latest", "licence": "ODbL 1.0", "note": "boundary=national_park, boundary=protected_area, leisure=nature_reserve. Incomplete: Natura 2000 and many reserves are not mapped. Procjena, not a legal register."},
        "grid_lines.json": {"source": "OpenStreetMap contributors via Geofabrik extract montenegro-latest", "licence": "ODbL 1.0", "note": "power=line, minor_line, cable and substations. Registered lines only, free capacity is unknown."},
        "pvgis_monthly.json": {"source": "PVGIS v5.2, European Commission JRC", "licence": "free to use with attribution", "note": "satellite-based model output at 10 named places, not ground measurements"},
    })


if __name__ == "__main__":
    main()

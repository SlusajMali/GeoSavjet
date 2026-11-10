r"""Extract the real OSM points of interest and the road network for the Poslovna lokacija map layers.

Reads: C:\geosavjet-data\raw\osm\montenegro-latest.osm.pbf, categories from data-prep/config/business_types.json.
Writes (web/public/data/location/):
  points.json  {categories, points: {category: [[lon, lat, name|null], ...]}}  (stvarni podaci, OpenStreetMap)
  roads.json   {classes, lines: {class: [[[lon, lat], ...], ...]}}             (motorway..tertiary, simplified ~8 m)
Nothing is scored here. Source and licence: OpenStreetMap contributors, ODbL (see sources.json next to the files).
"""
import json
import os
import re
from pathlib import Path

import osmium
from dotenv import load_dotenv
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
RAW = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw"
OUT = ROOT / "web" / "public" / "data" / "location"
CONFIG = json.loads((ROOT / "data-prep" / "config" / "business_types.json").read_text(encoding="utf-8"))
CATS = list(CONFIG["categories"].keys())
ROAD_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary"]


def categories_of(tags):
    """Same rules as 09_build_location_features.py: keys starting with "_" are options (`_exclude_name` = regex on the name)."""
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


def main():
    points = {c: [] for c in CATS}
    lines = {c: [] for c in ROAD_CLASSES}
    fp = osmium.FileProcessor(str(RAW / "osm" / "montenegro-latest.osm.pbf"), osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for o in fp:
        tags = o.tags
        if o.is_node():
            if len(tags) == 0 or not o.location.valid():
                continue
            lon, lat = o.location.lon, o.location.lat
        else:
            hw = tags.get("highway")
            locs = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
            if len(locs) < 2:
                continue
            if hw in ROAD_CLASSES:
                s = LineString(locs).simplify(0.00008)
                lines[hw].append([[round(x, 5), round(y, 5)] for x, y in s.coords])
                continue
            if len(tags) == 0:
                continue
            lon = sum(p[0] for p in locs) / len(locs)
            lat = sum(p[1] for p in locs) / len(locs)
        for cat in categories_of(tags):
            points[cat].append([round(lon, 5), round(lat, 5), tags.get("name")])
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "points.json").write_text(json.dumps({"categories": CATS, "points": points}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT / "roads.json").write_text(json.dumps({"classes": ROAD_CLASSES, "lines": lines}, separators=(",", ":")), encoding="utf-8")
    (OUT / "sources.json").write_text(json.dumps({
        "points.json": "OpenStreetMap contributors via Geofabrik montenegro-latest.osm.pbf (downloaded 2026-10-29), ODbL",
        "roads.json": "OpenStreetMap contributors via Geofabrik montenegro-latest.osm.pbf, ODbL; highway motorway, trunk, primary, secondary, tertiary, simplified 0.00008 deg",
        "features_r8.json / features_r9": "OSM places, buildings, landuse, roads counted per H3 cell; population MONSTAT Popis 2023 per opština (data.gov.me, CC BY) spread by GHSL GHS-BUILT-V R2023A 2020 residential volume (EU JRC, CC BY 4.0); children by WorldPop 2020 age structures (CC BY 4.0); land, tree and built shares ESA WorldCover 2021; slope Copernicus DEM GLO-30; drive times on the OSM road network with OSRM car-profile speeds",
        "municipalities.json": "25 opština, OpenStreetMap admin_level=6 (ODbL), extract 2026-10-29",
        "live_services (called from the browser, not stored)": {
            "OpenFreeMap vector tiles": "https://openfreemap.org, OpenMapTiles schema, data OpenStreetMap contributors, ODbL; free, no key",
            "EOX Sentinel-2 cloudless satellite tiles": "https://s2maps.eu, contains modified Copernicus Sentinel data, CC BY-NC 4.0 (non-commercial; check before any commercial use)",
            "Photon geocoder": "https://photon.komoot.io, OpenStreetMap data ODbL; free fair-use, no key",
            "Overpass API": "https://overpass-api.de, OpenStreetMap data ODbL; free fair-use, no key",
            "Valhalla routing (FOSSGIS)": "https://valhalla1.openstreetmap.de, OpenStreetMap data ODbL; free fair-use, no key",
            "Google Places": "not used; needs a key, only through a future server-side proxy",
        },
        "built_by": "data-prep/scripts/13_build_location_points.py, 17_location_boundaries.py, 18_export_ghsl_volume.py, 09_build_location_features.py (+ location_network.py), 20_validate_location.ts",
    }, indent=1), encoding="utf-8")
    for c in CATS:
        print(c, len(points[c]))
    for c in ROAD_CLASSES:
        print(c, len(lines[c]))


if __name__ == "__main__":
    main()

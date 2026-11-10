r"""Current municipality boundaries (25 opština) from the OpenStreetMap extract, for Poslovna lokacija.

Why: our geoBoundaries file has 23 units and predates Tuzi (2018) and Zeta (2022) as separate opštine, and its
Petnjica/Gusinje lines do not match today's borders. MONSTAT's 2023 census reports 25 opštine, so the population
calibration needs the same 25 units.

Reads: C:\geosavjet-data\raw\osm\montenegro-latest.osm.pbf (relations boundary=administrative, admin_level=6,
       ISO3166-2 = ME-*), C:\geosavjet-data\raw\census2023\tabela1.xlsx (names and totals, to check the match).
Writes: C:\geosavjet-data\derived\location\municipalities25.gpkg (full detail, EPSG:4326)
        web/public/data/location/municipalities.json (simplified ~30 m, {slug, name, iso, census2023})
Stops if the count is not 25 or a name does not match the census table.
"""
import json
import os
import re
import sys
import unicodedata
from pathlib import Path

import geopandas as gpd
import osmium
import pandas as pd
from dotenv import load_dotenv
from shapely import wkb

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RAW = DATA / "raw"
DERIVED = DATA / "derived" / "location"
OUT = ROOT / "web" / "public" / "data" / "location" / "municipalities.json"


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def short_name(osm_name: str) -> str:
    """'Opština Ulcinj - Komuna e Ulqinit' -> 'Ulcinj', 'Glavni grad Podgorica' -> 'Podgorica'."""
    n = osm_name.split(" - ")[0]
    for p in ("Opština ", "Glavni grad ", "Prijestolnica "):
        if n.startswith(p):
            n = n[len(p):]
    return n.strip()


def census_totals() -> dict:
    t = pd.read_excel(RAW / "census2023" / "tabela1.xlsx", header=None)
    out = {}
    for name, total in zip(t[0], t[1]):
        if isinstance(total, (int, float)) and name not in ("Opština", "Crna Gora"):
            out[str(name).strip()] = int(total)
    return out


def main():
    if OUT.exists():
        sys.exit(f"{OUT} already exists, remove it first")
    fab = osmium.geom.WKBFactory()
    rows = []
    fp = osmium.FileProcessor(str(RAW / "osm" / "montenegro-latest.osm.pbf")).with_areas().with_filter(osmium.filter.KeyFilter("boundary"))
    for o in fp:
        if not o.is_area() or o.from_way():
            continue
        t = o.tags
        if t.get("boundary") != "administrative" or t.get("admin_level") != "6" or not str(t.get("ISO3166-2", "")).startswith("ME-"):
            continue
        geom = wkb.loads(fab.create_multipolygon(o), hex=True)
        name = short_name(t.get("name:sr-Latn") or t.get("name"))
        rows.append({"name": name, "slug": slug(name), "iso": t.get("ISO3166-2"), "osm_relation": o.orig_id(), "geometry": geom})
    gdf = gpd.GeoDataFrame(rows, crs="EPSG:4326").sort_values("name").reset_index(drop=True)
    census = census_totals()
    print(f"{len(gdf)} opština in OSM, {len(census)} in the census table")
    missing = sorted(set(census) - set(gdf["name"]))
    extra = sorted(set(gdf["name"]) - set(census))
    if len(gdf) != 25 or missing or extra:
        sys.exit(f"mismatch: missing {missing}, extra {extra}")
    gdf["census2023"] = gdf["name"].map(census)
    area = gdf.to_crs(32634).area / 1e6
    for n, a, c in zip(gdf["name"], area, gdf["census2023"]):
        print(f"  {n:<14} {a:8.1f} km2  census {c:>7,}")
    DERIVED.mkdir(parents=True, exist_ok=True)
    gdf.to_file(DERIVED / "municipalities25.gpkg", driver="GPKG")
    simple = gdf.copy()
    simple["geometry"] = simple.to_crs(32634).simplify(30).to_crs(4326)
    fc = json.loads(simple[["slug", "name", "iso", "census2023", "geometry"]].to_json(drop_id=True))
    for f in fc["features"]:
        f["geometry"]["coordinates"] = json.loads(json.dumps(f["geometry"]["coordinates"]), parse_float=lambda x: round(float(x), 5))
    fc["source"] = "OpenStreetMap contributors (ODbL), relations boundary=administrative admin_level=6 ISO3166-2 ME-*, Geofabrik extract 2026-10-29; census2023 = MONSTAT Popis 2023, Tabela 1 (data.gov.me, CC BY)"
    OUT.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e3:.0f} kB)")


if __name__ == "__main__":
    main()

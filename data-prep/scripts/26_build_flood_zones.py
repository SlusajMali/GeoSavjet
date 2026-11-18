"""Flood-risk zones HQ10 / HQ100 / HQ500 for the Voda map.

Reads:  C:/geosavjet-data/raw/water/flood/flood.geojson, "Zone rizika od poplava (HQ10, HQ100, HQ500) u Crnoj Gori" (2025),
        Ministarstvo poljoprivrede, sumarstva i vodoprivrede, data.gov.me, licence CC BY, resource
        https://data.gov.me/dataset/b80ef773-a81b-4a25-9212-5af4561cd4a8 (modified 2026-02-25).
Writes: web/public/data/water/flood.json  one MultiPolygon per scenario (dissolved, simplified to about 20 m, 5 decimals).
The file covers only about lon 19.01-19.58, lat 41.85-42.37 (Skadar lake, Zeta and Moraca plain), NOT the whole country;
the page says so. Nothing here is a measurement: it is the ministry's modelled risk map.
"""
import json
import os
from pathlib import Path

import geopandas as gpd
from shapely.geometry import mapping

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw" / "water" / "flood" / "flood.geojson"
OUT = ROOT / "web" / "public" / "data" / "water" / "flood.json"
TOL = 0.0002  # degrees, about 20 m


def rnd(c, nd=5):
    return [rnd(x, nd) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], nd), round(c[1], nd)]


def main():
    g = gpd.read_file(SRC).to_crs(4326)
    feats = []
    for sc in ("HQ500", "HQ100", "HQ10"):  # widest first, so the narrower scenario draws on top
        geom = g[g["scenario"] == sc].geometry.buffer(0).union_all().simplify(TOL, preserve_topology=True)
        m = mapping(geom)
        feats.append({"type": "Feature", "properties": {"s": sc}, "geometry": {"type": m["type"], "coordinates": rnd(m["coordinates"])}})
    meta = {
        "source": "Ministarstvo poljoprivrede, sumarstva i vodoprivrede, Zone rizika od poplava (HQ10, HQ100, HQ500) u Crnoj Gori, 2025, data.gov.me",
        "licence": "CC BY",
        "bounds": [round(float(v), 4) for v in g.total_bounds],
    }
    OUT.write_text(json.dumps({"type": "FeatureCollection", "meta": meta, "features": feats}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(OUT.name, f"{OUT.stat().st_size / 1024:.0f} KB", meta["bounds"])


if __name__ == "__main__":
    main()

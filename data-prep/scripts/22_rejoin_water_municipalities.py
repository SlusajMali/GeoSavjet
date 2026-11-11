"""Re-assign the municipality list `m` of the monitored water bodies that lay in Podgorica (monitor.json) to Podgorica, Zeta and Tuzi
(boundaries.json now has 25 OSM opštine).

Reads:  web/public/data/boundaries.json (25 OSM municipalities), web/public/data/water/monitor.json.
Writes: monitor.json (only the `m` lists change; satellite series and geometry are untouched, no download).
OSM municipality polygons stop at the shore, so a lake that is mostly outside every polygon (Skadarsko jezero,
Malo blato) is shared by the municipalities that touch a 1 km ring around it.
Usage:  python 22_rejoin_water_municipalities.py
"""
import json
from pathlib import Path

import geopandas as gpd
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web" / "public" / "data"
UTM = "EPSG:32634"


def utm(g):
    return gpd.GeoSeries([g], crs=4326).to_crs(UTM).iloc[0]


def hits(geom, M, by_length):
    tot = geom.length if by_length else geom.area
    out = [(s, (geom.intersection(g).length if by_length else geom.intersection(g).area) / tot) for s, g in M.items() if geom.intersects(g)]
    return out


def main():
    b = json.loads((WEB / "boundaries.json").read_text(encoding="utf-8"))
    M = {f["properties"]["slug"]: utm(shape(f["geometry"])) for f in b["features"]}
    path = WEB / "water" / "monitor.json"
    mon = json.loads(path.read_text(encoding="utf-8"))
    rivers = json.loads((WEB / "water" / "rivers.json").read_text(encoding="utf-8"))["features"]
    for w in mon["bodies"]:
        if "podgorica" not in w["m"]:  # only Podgorica was split (Tuzi, Zeta), every other assignment stays as built
            continue
        if w["type"] == "river":
            g = unary_union([utm(shape(f["geometry"])) for f in rivers if f["properties"].get("n") == w["river"]])
            line = True
        else:
            g = utm(shape(w["geometry"]))
            line = False
        h = [x for x in hits(g, M, line) if x[1] > 0.02]
        if not line and sum(x[1] for x in h) < 0.5:
            ring = g.buffer(1000).difference(g)
            h = [x for x in hits(ring, M, False) if x[1] > 0.03]
        new = [s for s, _ in sorted(h, key=lambda x: -x[1])]
        keep = [s for s in w["m"] if s != "podgorica"]
        new = [s for s in new if s in ("podgorica", "zeta", "tuzi")]
        new += keep
        if set(new) != set(w["m"]):
            print(f"{w['id']}: {w['m']} -> {new}")
            w["m"] = new
    path.write_text(json.dumps(mon, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()

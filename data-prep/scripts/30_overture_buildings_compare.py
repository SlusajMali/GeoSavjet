"""Compare Overture building footprints with the OSM buildings the Solarni roof calculator uses.
Reads C:/geosavjet-data/raw/overture-buildings/mne_buildings.parquet (overturemaps download --type=building, bbox 18.4,41.8,20.4,43.6)
and web/public/data/solar/roofs/<slug>.json.gz (OSM centroids). Prints a markdown table."""
import glob, gzip, json
from collections import Counter
import geopandas as gpd, numpy as np, shapely

ROOT = "C:/Users/Korisnik/Desktop/Projects/geosavjet"
PQ = "C:/geosavjet-data/raw/overture-buildings/mne_buildings.parquet"
BOXES = {"Zaton (Bijelo Polje)": (19.7913, 43.0003), "Bijelo Polje centre": (19.7475, 43.0356),
         "Podgorica centre": (19.2636, 42.4410), "Budva centre": (18.8400, 42.2864)}
HALF = 0.5  # km each side -> ~1 km box


def box(lon, lat):
    dy, dx = HALF / 111.2, HALF / (111.2 * np.cos(np.radians(lat)))
    return lon - dx, lat - dy, lon + dx, lat + dy


g = gpd.read_parquet(PQ, columns=["geometry", "sources"])
cen = g.geometry.centroid
me = shapely.union_all([shapely.geometry.shape(f["geometry"]) for f in json.load(open(f"{ROOT}/me.json"))["features"]])
inside = shapely.contains_xy(me, cen.x.values, cen.y.values)
g, cen = g[inside], cen[inside]
ds = g["sources"].map(lambda s: "+".join(sorted({x["dataset"] for x in s})) if s is not None and len(s) else "none")
print("Overture in Montenegro:", len(g), "bbox download:", len(inside))
print(Counter(ds).most_common())

osm = np.array([r[:2] for f in glob.glob(f"{ROOT}/web/public/data/solar/roofs/*.json.gz") if "mask" not in f
                for r in json.load(gzip.open(f))["rows"]])
print("OSM roofs rows total:", len(osm))
print("| box | Overture | Overture OSM-sourced | Overture ML only | OSM roofs file |\n|---|---|---|---|---|")
for n, (lon, lat) in BOXES.items():
    w, s, e, nn = box(lon, lat)
    m = (cen.x >= w) & (cen.x <= e) & (cen.y >= s) & (cen.y <= nn)
    d = ds[m.values]
    o = d.str.contains("OpenStreetMap").sum()
    ml = (~d.str.contains("OpenStreetMap")).sum()
    k = ((osm[:, 0] >= w) & (osm[:, 0] <= e) & (osm[:, 1] >= s) & (osm[:, 1] <= nn)).sum()
    print(f"| {n} | {m.sum()} | {o} | {ml} | {k} |")

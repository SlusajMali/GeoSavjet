"""Build the H3 feature files for the Poslovna lokacija segment.

Reads: OSM extract (points of interest, main roads), WorldPop 2020 population (100 m),
geoBoundaries ADM1 (23 opstine), data-prep/config/business_types.json (categories).
Writes (web/public/data/location/):
  config.json            business types and weights (copied, the web app reads it)
  features_r8.json       whole country, H3 resolution 8
  features_r9/<slug>.json one file per opstina, H3 resolution 9, with a ring buffer
                         around the opstina so catchments near its border are complete

Cell record: [h3, municipality_index, population, [count per category], main_road_km]
All values are counted or summed from the sources (stvarni podaci); no scoring here.
"""
import json
import math
import os
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

import geopandas as gpd
import h3
import numpy as np
import osmium
import rasterio
from dotenv import load_dotenv
from shapely.geometry import Point

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
RAW = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw"
OUT = ROOT / "web" / "public" / "data" / "location"
CONFIG = json.loads((ROOT / "data-prep" / "config" / "business_types.json").read_text(encoding="utf-8"))
CATS = list(CONFIG["categories"].keys())
MAIN_ROADS = {"motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link", "primary_link", "secondary_link"}
BUFFER_RINGS = 13  # 13 rings of res 9 is about 4 km, the largest catchment in the config
MAX_NAMES = 3


def slug(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def categories_of(tags) -> list:
    """Which of our categories does this OSM element belong to."""
    found = []
    for cat, rules in CONFIG["categories"].items():
        for key, values in rules.items():
            v = tags.get(key)
            if v is None:
                continue
            if "*" in values or v in values:
                found.append(cat)
                break
    return found


def haversine_km(lat1, lon1, lat2, lon2) -> float:
    p = math.pi / 180
    a = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def read_osm():
    """Return pois [(lat, lon, cats, name)] and road segments [(lat, lon, km)] (midpoints)."""
    pois, roads = [], []
    fp = osmium.FileProcessor(str(RAW / "osm" / "montenegro-latest.osm.pbf"), osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for o in fp:
        tags = o.tags
        if o.is_node():
            if len(tags) == 0 or not o.location.valid():
                continue
            cats = categories_of(tags)
            if cats:
                pois.append((o.location.lat, o.location.lon, cats, tags.get("name")))
        elif o.is_way():
            hw = tags.get("highway")
            if hw in MAIN_ROADS:
                locs = [(n.lat, n.lon) for n in o.nodes if n.location.valid()]
                for (a, b), (c, d) in zip(locs, locs[1:]):
                    roads.append(((a + c) / 2, (b + d) / 2, haversine_km(a, b, c, d)))
                continue
            if len(tags) == 0:
                continue
            cats = categories_of(tags)
            if cats:
                locs = [(n.lat, n.lon) for n in o.nodes if n.location.valid()]
                if locs:
                    pois.append((sum(p[0] for p in locs) / len(locs), sum(p[1] for p in locs) / len(locs), cats, tags.get("name")))
    return pois, roads


def read_population():
    """Return arrays lat, lon, people for every populated 100 m pixel."""
    path = RAW / "population" / "mne_ppp_2020_constrained.tif"
    with rasterio.open(path) as ds:
        arr = ds.read(1, masked=True)
        rows, cols = np.where((~arr.mask) & (arr.data > 0))
        xs, ys = rasterio.transform.xy(ds.transform, rows, cols)
        vals = arr.data[rows, cols]
    return np.array(ys), np.array(xs), vals.astype("float64")


def build(res, pois, roads, plat, plon, pval):
    cells = defaultdict(lambda: {"pop": 0.0, "cnt": [0] * len(CATS), "road": 0.0, "names": defaultdict(list)})
    for lat, lon, v in zip(plat, plon, pval):
        cells[h3.latlng_to_cell(float(lat), float(lon), res)]["pop"] += float(v)
    for lat, lon, cs, name in pois:
        c = cells[h3.latlng_to_cell(lat, lon, res)]
        for cat in cs:
            c["cnt"][CATS.index(cat)] += 1
            if name and len(c["names"][cat]) < MAX_NAMES and name not in c["names"][cat]:
                c["names"][cat].append(name)
    for lat, lon, km in roads:
        cells[h3.latlng_to_cell(lat, lon, res)]["road"] += km
    return cells


def assign_municipalities(cell_ids, boundaries):
    """Municipality index per cell (centre point inside the polygon, else nearest polygon)."""
    pts = gpd.GeoDataFrame(
        {"cell": cell_ids},
        geometry=[Point(h3.cell_to_latlng(c)[1], h3.cell_to_latlng(c)[0]) for c in cell_ids],
        crs="EPSG:4326",
    )
    joined = gpd.sjoin(pts, boundaries[["idx", "geometry"]], how="left", predicate="within")
    joined = joined[~joined.index.duplicated()]
    missing = joined["idx"].isna()
    if missing.any():
        pm = pts[missing.values].to_crs(32634)
        bm = boundaries.to_crs(32634)[["idx", "geometry"]]
        near = gpd.sjoin_nearest(pm, bm, how="left", max_distance=3000)
        near = near[~near.index.duplicated()]
        joined.loc[missing, "idx"] = near["idx"].reindex(joined.index[missing]).values
    return joined["idx"].tolist()


def record(cell, c, midx):
    return [cell, int(midx), round(c["pop"], 1), c["cnt"], round(c["road"], 2)]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "features_r9").mkdir(exist_ok=True)
    boundaries = gpd.read_file(RAW / "boundaries" / "geoBoundaries-MNE-ADM1.geojson").to_crs(4326)
    boundaries = boundaries.reset_index(drop=True)
    boundaries["idx"] = boundaries.index
    names = [n.replace(" Municipality", "") for n in boundaries["shapeName"].tolist()]
    print("read OSM ...")
    pois, roads = read_osm()
    print(f"  {len(pois)} points of interest, {len(roads)} main-road segments")
    print("read population ...")
    plat, plon, pval = read_population()
    print(f"  {len(pval)} populated pixels, {pval.sum():,.0f} people")
    (OUT / "config.json").write_text(json.dumps(CONFIG, ensure_ascii=False, indent=1), encoding="utf-8")

    meta = {"categories": CATS, "municipalities": names}
    for res in (8, 9):
        cells = build(res, pois, roads, plat, plon, pval)
        ids = list(cells.keys())
        midx = assign_municipalities(ids, boundaries)
        keep = [(cid, m) for cid, m in zip(ids, midx) if m == m]  # drop cells with no municipality (NaN)
        print(f"res {res}: {len(keep)} cells, population {sum(cells[c]['pop'] for c, _ in keep):,.0f}")
        if res == 8:
            payload = dict(meta, res=8, cells=[record(c, cells[c], m) for c, m in keep],
                           names={c: {k: v for k, v in cells[c]["names"].items()} for c, _ in keep if cells[c]["names"]})
            (OUT / "features_r8.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"  wrote features_r8.json ({(OUT / 'features_r8.json').stat().st_size / 1e6:.2f} MB)")
        else:
            by_muni = defaultdict(list)
            for c, m in keep:
                by_muni[int(m)].append(c)
            lookup = {c: int(m) for c, m in keep}
            for m, own in by_muni.items():
                wanted = set(own)
                for c in own:
                    wanted.update(x for x in h3.grid_disk(c, BUFFER_RINGS) if x in lookup)
                payload = dict(meta, res=9, municipality=m,
                               cells=[record(c, cells[c], lookup[c]) for c in sorted(wanted)],
                               names={c: {k: v for k, v in cells[c]["names"].items()} for c in wanted if cells[c]["names"]})
                f = OUT / "features_r9" / f"{slug(names[m])}.json"
                f.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                print(f"  {names[m]:<14} own {len(own):>6} cells, file {len(wanted):>6} cells, {f.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()

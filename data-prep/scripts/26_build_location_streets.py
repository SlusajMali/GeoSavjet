r"""Street-network centrality and footfall points for the Poslovna presence model (kafić, restoran, market).

Reads  C:\geosavjet-data\raw\osm\montenegro-latest.osm.pbf and the cell ids of web/public/data/location/features_r8.json and
       features_r9/<slug>.json (written by 09_build_location_features.py).
Writes web/public/data/location/streets_r8.json and streets_r9/<slug>.json: {"fields": [...], "cells": {h3: [values]}}.

Fields (all point values at the cell centre, so they mean the same at res 8 and res 9):
  reach800   street junctions reachable within 800 m walking along the street network from the node nearest the centre
             ("reach", a local closeness measure: Porta et al. 2009, Environment and Planning B 36, 450-465; Porta et al.
             2012, Urban Studies 49(7), 1471-1488, where local closeness at 800 to 2400 m correlates with shops and services)
  btw1200    local betweenness: how many shortest walks of up to 1200 m between built-up cells (cells with at least one
             mapped building) pass through the busiest junction within 150 m of the centre (through-movement, Porta 2009)
  parking    OSM amenity=parking objects within 400 m (straight line): nodes, ways and multipolygon relations
  market     OSM amenity=marketplace objects within 400 m (straight line): nodes, ways and multipolygon relations
Walking network = every OSM highway way except motorways, tracks and unbuilt roads; one-way tags ignored (people walk both ways).
Cells further than 150 m from any street get 0 for reach800 and btw1200.
Run: C:/geosavjet-venv/Scripts/python.exe data-prep/scripts/26_build_location_streets.py  (about 5 to 15 minutes)
"""
import json
import math
import os
import time
from collections import defaultdict
from pathlib import Path

import h3
import numpy as np
import osmium
from dotenv import load_dotenv
from pyproj import Transformer
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
PBF = DATA / "raw" / "osm" / "montenegro-latest.osm.pbf"
OUT = ROOT / "web" / "public" / "data" / "location"
TO_UTM = Transformer.from_crs(4326, 32634, always_xy=True)
NOT_WALK = {"motorway", "motorway_link", "track", "construction", "proposed", "abandoned", "raceway", "bus_guideway",
            "platform", "elevator", "rest_area", "services", "escape", "bridleway"}
REACH_M, BTW_M, SNAP_M, NEAR_M, POI_M = 800.0, 1200.0, 150.0, 150.0, 400.0
FIELDS = ["reach800", "btw1200", "parking", "market"]


def read_osm():
    ways, count, pois = [], defaultdict(int), {"parking": [], "market": []}
    kind = {"parking": "parking", "marketplace": "market"}
    fp = osmium.FileProcessor(str(PBF), osmium.osm.NODE | osmium.osm.WAY | osmium.osm.AREA).with_locations().with_areas()
    for o in fp:
        a = o.tags.get("amenity")
        if o.is_area():
            # multipolygon relations only (closed ways are read below as ways): mean of the outer ring nodes
            if a in kind and not o.from_way():
                pts = [(n.lon, n.lat) for ring in o.outer_rings() for n in ring if n.location.valid()]
                if pts:
                    pois[kind[a]].append((float(np.mean([q[0] for q in pts])), float(np.mean([q[1] for q in pts]))))
            continue
        if o.is_node():
            if a in kind:
                pois[kind[a]].append((o.location.lon, o.location.lat))
            continue
        if not o.is_way():
            continue
        nodes = [(n.ref, n.lon, n.lat) for n in o.nodes if n.location.valid()]
        if a in kind and nodes:
            pois[kind[a]].append((float(np.mean([n[1] for n in nodes])), float(np.mean([n[2] for n in nodes]))))
        hw = o.tags.get("highway")
        if not hw or hw in NOT_WALK or o.tags.get("area") == "yes" or o.tags.get("access") in ("no", "private") or len(nodes) < 2:
            continue
        ways.append(nodes)
        for i, (ref, _, _) in enumerate(nodes):
            count[ref] += 2 if i in (0, len(nodes) - 1) else 1
    # graph with nodes at junctions and way ends only
    idx, xy, best = {}, [], {}

    def node(ref, lon, lat):
        if ref not in idx:
            idx[ref] = len(xy)
            xy.append((lon, lat))
        return idx[ref]

    # Closed ways (roundabouts) start and end on the same node, which is counted as an end twice, so the ring is split there
    # and at every junction. Two arcs between the same pair of junctions keep only the shorter one: exact for shortest walks.
    for nodes in ways:
        u, acc = node(*nodes[0]), 0.0
        for (_, lo0, la0), (r1, lo1, la1) in zip(nodes, nodes[1:]):
            acc += math.hypot((lo1 - lo0) * 111320 * math.cos(math.radians((la0 + la1) / 2)), (la1 - la0) * 110574)
            if count[r1] > 1 or r1 == nodes[-1][0]:
                v = node(r1, lo1, la1)
                if v != u:
                    k = (min(u, v), max(u, v))  # coo would sum parallel streets, so keep the shortest one
                    best[k] = min(best.get(k, math.inf), max(acc, 0.1))
                u, acc = v, 0.0
    n = len(xy)
    lon, lat = np.array(xy).T
    (rows, cols), lens = zip(*best.keys()), list(best.values())
    g = coo_matrix((lens, (rows, cols)), shape=(n, n)).tocsr()  # one direction stored; dijkstra(directed=False) walks both
    print(f"  walking graph: {n:,} junctions, {len(lens):,} street segments; parking {len(pois['parking'])}, marketplace {len(pois['market'])}")
    return g, np.column_stack(TO_UTM.transform(lon, lat)), pois


def cell_xy(cells):
    ll = np.array([h3.cell_to_latlng(c) for c in cells])
    return np.column_stack(TO_UTM.transform(ll[:, 1], ll[:, 0]))


def main():
    t0 = time.time()
    r8 = json.loads((OUT / "features_r8.json").read_text(encoding="utf-8"))
    files = sorted((OUT / "features_r9").glob("*.json"))
    r9_cells, built = {}, set()
    per_slug = {}
    bi = r8["fields"].index("bld")
    for f in files:
        d = json.loads(f.read_text(encoding="utf-8"))
        per_slug[f.stem] = [c[0] for c in d["cells"]]
        for c in d["cells"]:
            r9_cells[c[0]] = c
            if (c[5][bi] or 0) >= 1:
                built.add(c[0])
    r8_ids = [c[0] for c in r8["cells"]]
    all_ids = list(r9_cells) + r8_ids
    print(f"  cells: {len(r9_cells):,} res 9 ({len(built):,} with a building), {len(r8_ids):,} res 8")

    g, nxy, pois = read_osm()
    tree = cKDTree(nxy)
    cxy = cell_xy(all_ids)
    snap_d, snap_n = tree.query(cxy)
    on_street = snap_d <= SNAP_M
    od = np.zeros(len(nxy), dtype=bool)  # origins and destinations of the betweenness walks: nodes of built-up res-9 cells
    for i, cid in enumerate(all_ids[: len(r9_cells)]):
        if on_street[i] and cid in built:
            od[snap_n[i]] = True
    sources = np.unique(np.concatenate([snap_n[on_street], np.nonzero(od)[0]]))
    print(f"  {len(sources):,} source junctions, {int(od.sum()):,} of them built-up ({time.time() - t0:.0f} s)")

    reach = np.zeros(len(nxy))
    btw = np.zeros(len(nxy))
    B = 48
    t1 = time.time()
    for b in range(0, len(sources), B):
        batch = sources[b:b + B]
        D, P = dijkstra(g, directed=False, indices=batch, limit=BTW_M, return_predecessors=True)
        reach[batch] = (D <= REACH_M).sum(axis=1)
        # every built-up destination reached from a built-up source adds 1 to each junction strictly between them
        rows, cur = np.nonzero(np.isfinite(D) & od[None, :] & od[batch][:, None])
        keep = cur != batch[rows]
        rows, cur = rows[keep], cur[keep]
        while len(cur):
            cur = P[rows, cur]
            ok = (cur >= 0) & (cur != batch[rows])
            rows, cur = rows[ok], cur[ok]
            np.add.at(btw, cur, 1.0)
        if (b // B) % 50 == 0:
            done = min(b + B, len(sources))
            el = time.time() - t1
            print(f"   {done}/{len(sources)} sources, {el:.0f} s, about {el / done * (len(sources) - done):.0f} s left", flush=True)

    vals = np.zeros((len(all_ids), len(FIELDS)))
    vals[:, 0] = np.where(on_street, reach[snap_n], 0)
    for i, near in enumerate(tree.query_ball_point(cxy, NEAR_M)):
        vals[i, 1] = btw[near].max() if near and on_street[i] else 0
    for k, key in enumerate(("parking", "market"), start=2):
        pts = np.array(pois[key])
        pt = cKDTree(np.column_stack(TO_UTM.transform(pts[:, 0], pts[:, 1])))
        vals[:, k] = [len(x) for x in pt.query_ball_point(cxy, POI_M)]

    row = {cid: [round(float(v), 1) if j == 1 else int(v) for j, v in enumerate(vals[i])] for i, cid in enumerate(all_ids)}
    meta = {"fields": FIELDS, "source": "OpenStreetMap extract 2026-10-29 (ODbL), built by data-prep/scripts/26_build_location_streets.py"}
    def write(f, obj):  # temp file + rename, so a crash never leaves half a JSON file for the site
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")
        os.replace(tmp, f)

    write(OUT / "streets_r8.json", {**meta, "cells": {c: row[c] for c in r8_ids}})
    (OUT / "streets_r9").mkdir(exist_ok=True)
    for s, ids in per_slug.items():
        write(OUT / "streets_r9" / f"{s}.json", {**meta, "cells": {c: row[c] for c in ids}})
    # self-check: the busiest junctions must sit in towns, not on empty land
    top = np.argsort(-btw)[:5]
    print("  busiest junctions (lat, lon):", [tuple(np.round(TO_UTM.transform(*nxy[j], direction="INVERSE")[::-1], 4)) for j in top])
    assert vals[:, 0].max() > 100, "reach800 looks empty"
    print(f"wrote streets_r8.json and {len(per_slug)} streets_r9 files ({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    main()

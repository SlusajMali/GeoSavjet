r"""Road network helpers for Poslovna lokacija (imported by 09_build_location_features.py).

Drive graph from the OSM extract: every way with a drivable highway class (motorway to service, no access=no/private),
nodes kept at junctions, way ends and at least every 200 m, undirected (one-way streets are ignored, a simplification
stated on the method page). Travel time uses the default speeds of the OSRM car profile (Project OSRM, profiles/car.lua,
speed table by highway class), with no traffic.

Gives per H3 cell:
  main_m     road distance from the cell to the nearest trunk/primary/secondary road (metres; motorway counts too),
             = straight snap to the nearest graph node + shortest path length; best of the cell's 7 children
  school_m   straight-line distance from the cell centre to the nearest primary school (metres)
  r15_*, r30_* residents, shops and restaurants reachable within 15 and 30 minutes of driving (cumulative-opportunity
             measure), only for cells within 800 m (road) of a main road or holding a courier/post office
"""
import math
import time
from collections import defaultdict

import h3
import numpy as np
import osmium
from pyproj import Transformer
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

TO_UTM = Transformer.from_crs(4326, 32634, always_xy=True)
# OSRM car.lua default speeds, km/h
SPEED = {"motorway": 90, "motorway_link": 45, "trunk": 85, "trunk_link": 40, "primary": 65, "primary_link": 30,
         "secondary": 55, "secondary_link": 25, "tertiary": 40, "tertiary_link": 20, "unclassified": 25,
         "residential": 25, "living_street": 10, "service": 15, "road": 25}
MAIN = {"motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link", "primary_link", "secondary_link"}
SEG_M = 200
ACCESS_KMH = 20  # from the cell to the nearest graph node (short drive or walk on an unmapped track)
SOURCE_MAIN_M = 800  # cells further than this from a main road never pass the delivery rule (300 m), so no reach is computed


def read_graph(pbf):
    ways = []
    count = defaultdict(int)
    fp = osmium.FileProcessor(str(pbf), osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for w in fp:
        if not w.is_way():
            continue
        hw = w.tags.get("highway")
        if hw not in SPEED or w.tags.get("access") in ("no", "private") or w.tags.get("area") == "yes":
            continue
        nodes = [(n.ref, n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if len(nodes) < 2:
            continue
        ways.append((hw, nodes))
        for i, (ref, _, _) in enumerate(nodes):
            count[ref] += 2 if i in (0, len(nodes) - 1) else 1
    idx, xy = {}, []
    rows, cols, secs, metres = [], [], [], []
    main_nodes = set()

    def node(ref, lon, lat):
        if ref not in idx:
            idx[ref] = len(xy)
            xy.append((lon, lat))
        return idx[ref]

    for hw, nodes in ways:
        sp = SPEED[hw] / 3.6
        u = node(*nodes[0])
        acc = 0.0
        for (r0, lo0, la0), (r1, lo1, la1) in zip(nodes, nodes[1:]):
            dx = (lo1 - lo0) * 111320 * math.cos(math.radians((la0 + la1) / 2))
            dy = (la1 - la0) * 110574
            acc += math.hypot(dx, dy)
            if count[r1] > 1 or acc >= SEG_M or r1 == nodes[-1][0]:
                v = node(r1, lo1, la1)
                if v != u:
                    rows.append(u); cols.append(v); secs.append(acc / sp); metres.append(acc)
                    if hw in MAIN:
                        main_nodes.update((u, v))
                u, acc = v, 0.0
    n = len(xy)
    lon, lat = np.array(xy).T
    x, y = TO_UTM.transform(lon, lat)
    t = coo_matrix((secs, (rows, cols)), shape=(n, n)).tocsr()
    d = coo_matrix((metres, (rows, cols)), shape=(n, n)).tocsr()
    print(f"  drive graph: {n:,} nodes, {len(rows):,} edges, {len(main_nodes):,} nodes on main roads")
    return {"t": t, "d": d, "xy": np.column_stack([x, y]), "main": np.array(sorted(main_nodes))}


def cell_xy(cells):
    ll = np.array([h3.cell_to_latlng(c) for c in cells])
    return np.column_stack(TO_UTM.transform(ll[:, 1], ll[:, 0]))


def compute(pbf, cells_by_res, dest_cells, dest_values, school_lonlat, courier_cells):
    """cells_by_res: {res: [h3]}; dest_cells/values: res-9 cells and (pop, shop, food) arrays; returns {res: array n x 8}."""
    g = read_graph(pbf)
    tree = cKDTree(g["xy"])
    t0 = time.time()
    main_dist = dijkstra(g["d"], directed=False, indices=g["main"], min_only=True)
    print(f"  distance to main roads for every node ({time.time() - t0:.0f} s)")
    sch = np.array(school_lonlat)
    sch_tree = cKDTree(np.column_stack(TO_UTM.transform(sch[:, 0], sch[:, 1]))) if len(sch) else None

    # destinations: demand put on the nearest node
    dxy = cell_xy(dest_cells)
    _, dn = tree.query(dxy)
    demand = np.zeros((len(g["xy"]), 3))
    np.add.at(demand, dn, np.asarray(dest_values, dtype=float))

    out = {}
    plan = {}
    for res, cells in cells_by_res.items():
        kids = [h3.cell_to_children(c, res + 1) for c in cells]
        flat = [k for ks in kids for k in ks]
        kxy = cell_xy(flat)
        kd, kn = tree.query(kxy)
        cost = kd + main_dist[kn]
        best_main = np.full(len(cells), np.inf)
        best_node = np.zeros(len(cells), dtype=int)
        best_snap = np.zeros(len(cells))
        p = 0
        for i, ks in enumerate(kids):
            seg = slice(p, p + len(ks))
            j = int(np.argmin(cost[seg])) + p
            best_main[i], best_node[i], best_snap[i] = cost[j], kn[j], kd[j]
            p += len(ks)
        cxy = cell_xy(cells)
        school_m = sch_tree.query(cxy)[0] if sch_tree is not None else np.full(len(cells), np.nan)
        vals = np.full((len(cells), 8), np.nan)
        vals[:, 0] = np.where(np.isfinite(best_main), best_main, 99999)
        vals[:, 1] = school_m
        need = (best_main <= SOURCE_MAIN_M) | np.isin(np.array(cells), list(courier_cells.get(res, ())))
        plan[res] = (vals, best_node, best_snap, need)
        out[res] = vals

    # one limited Dijkstra per distinct source node
    srcs = sorted({int(best_node[i]) for vals, best_node, best_snap, need in plan.values() for i in np.nonzero(need)[0]})
    print(f"  drive-time reach from {len(srcs):,} source nodes ...")
    users = defaultdict(list)  # source node -> [(res, cell index)]
    for res, (vals, best_node, best_snap, need) in plan.items():
        for i in np.nonzero(need)[0]:
            users[int(best_node[i])].append((res, i))
    B = 128
    t0 = time.time()
    for b in range(0, len(srcs), B):
        batch = srcs[b:b + B]
        T = dijkstra(g["t"], directed=False, indices=batch, limit=1800.0)
        for k, s in enumerate(batch):
            row = T[k]
            for res, i in users[s]:
                vals, _, best_snap, _ = plan[res]
                acc = best_snap[i] / (ACCESS_KMH / 3.6)
                vals[i, 2:5] = (row <= 900 - acc).astype(float) @ demand
                vals[i, 5:8] = (row <= 1800 - acc).astype(float) @ demand
        done = min(b + B, len(srcs))
        el = time.time() - t0
        print(f"   {done}/{len(srcs)} sources, {el:.0f} s, about {el / done * (len(srcs) - done):.0f} s left", end="\r", flush=True)
    print()
    return out

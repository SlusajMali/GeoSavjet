r"""Download emapa.me z16 parcele tiles for the best zones and write one GeoJSON per municipality.

Run by the owner AFTER passing emapa's human check in his own browser. Put that browser's
Cookie header and exact User-Agent in C:\geosavjet-data\secrets\emapa-session.txt:
    cookie: <header value>
    user-agent: <header value>
Usage: python 31_emapa_parcel_tiles.py [--opstina bar] [--suit suitability] [--best 0] [--dry-run] [--decode-only]
--best 0 takes every S1/S2 cell of the class grids; --best N the top N zones per crop.
--suit is repeatable: the tiles are the union over the named zone folders (default: suitability).
Tiles carry no owner data; only Broj_parcele and Površina are kept.
"""
import argparse, json, math, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

Z = 16
DELAY_S = 1.0
ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "web/public/data"
OUT = ROOT / "web/public/data/parcele"
RAW = Path(r"C:\geosavjet-data\raw\emapa-parcele")
SESSION = Path(r"C:\geosavjet-data\secrets\emapa-session.txt")
BASE = "https://emapa.me/api/tiles"
KEEP = ("Broj_parcele", "Površina")


def tile_of(lon, lat):
    n = 2 ** Z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


# Same rules as web/src/analysis/topzones.ts TOP_RULES; keep in sync.
TOP_COUNT, MIN_AREA, FALLBACK_AREA, MIN_SEP_M, BONUS = 5, 50_000, 10_000, 1_500, 2


def rank_key(z):
    return z["mean_score"] + BONUS * math.log10(max(z["area_m2"], 10_000) / 10_000)


def top_zones(zones):
    """pickTopZones: min size (5 ha, else 1 ha if fewer than 5), rank order, greedy 1.5 km marker spacing.
    shortcut: marker = zone-file centroid, the site uses the cell nearest the centre; upgrade if lists diverge."""
    pool = [z for z in zones if z["area_m2"] >= MIN_AREA]
    if len(pool) < TOP_COUNT:
        pool = [z for z in zones if z["area_m2"] >= FALLBACK_AREA]
    pool.sort(key=lambda z: (-rank_key(z), -z["area_m2"], z.get("id", 0)))
    picked = []
    for z in pool:
        if len(picked) == TOP_COUNT:
            break
        lon, lat = z["centroid_lonlat"]
        if not any(math.hypot((lon - p[0]) * 111_320 * math.cos(math.radians(lat)), (lat - p[1]) * 110_540) < MIN_SEP_M
                   for p in (q["centroid_lonlat"] for q in picked)):
            picked.append(z)
    return picked


def grid_tiles(head, cls):
    """Tiles of the lon/lat box of every zone block (zone_block_cells, counted from row 0 / col 0) that holds an
    S1/S2 cell (class 1 or 2). Zones never cross a block and the web (parcelfold.ts) checks a zone's lon/lat box
    against the coverage, so this covers every zone, listed or not. Same georeference as web/src/analysis/grid.ts."""
    import numpy as np
    from pyproj import Transformer
    b, h, w = head.get("zone_block_cells") or 1, head["height"], head["width"]
    rows, cols = np.nonzero((cls == 1) | (cls == 2))
    br, bc = np.divmod(np.unique(rows // b * (w // b + 1) + cols // b), w // b + 1)
    r = np.minimum((br[:, None] + [0, 0, 1, 1]) * b, h)
    c = np.minimum((bc[:, None] + [0, 1, 0, 1]) * b, w)
    lon, lat = Transformer.from_crs(head["crs"], "EPSG:4326", always_xy=True).transform(
        head["x0"] + c * head["cell_m"], head["y1"] - r * head["cell_m"])
    n = 2 ** Z
    tx = np.floor((lon + 180) / 360 * n).astype("int64")
    ty = np.floor((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n).astype("int64")
    x0, x1, y0, y1 = tx.min(1), tx.max(1), ty.min(1), ty.max(1)
    assert (x1 - x0 <= 1).all() and (y1 - y0 <= 1).all(), "a block spans more than 2 tiles: corners no longer bound it"
    return {(int(x), int(y)) for xs, ys in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)) for x, y in zip(xs, ys)}


def tiles_for(slug, best, suits):
    """Tiles touching the top `best` zones per crop, or (best 0) every S1/S2 cell of the class grid:
    the zone list in <crop>/<slug>.json stops at 1 500 zones. Zone files hold only each zone's
    bounding box (a block of the 20-cell grid, about 400 m), not its cells, so the box is the geometry."""
    import gzip
    import numpy as np
    out = set()
    for f in (g for d in suits for g in (DATA / d).glob(f"*/{slug}.json")):
        head = json.loads(f.read_text(encoding="utf-8"))
        if not best:
            cls = np.frombuffer(gzip.decompress(f.with_name(f"{slug}.class.bin.gz").read_bytes()), dtype="uint8")
            out |= grid_tiles(head, cls.reshape(head["height"], head["width"]))
            continue
        for z in top_zones(head.get("zones", []))[:best]:
            x0, y0, x1, y1 = z["bbox_lonlat"]
            ax, ay = tile_of(x0, y1)  # NW corner
            bx, by = tile_of(x1, y0)  # SE corner
            out.update((x, y) for x in range(ax, bx + 1) for y in range(ay, by + 1))
    return out


def unproject(x, y, px, py, ext):
    n = 2 ** Z
    lon = (x + px / ext) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / ext) / n))))
    return [round(lon, 6), round(lat, 6)]


def decode(path, x, y, parts):
    """Add this tile's parcel pieces to parts {gml_id: (props, [shapely geoms])}; a parcel cut by tile edges has several."""
    import mapbox_vector_tile as mvt
    from shapely.geometry import shape
    data = path.read_bytes()
    if not data:
        return
    layer = mvt.decode(data, y_coord_down=True).get("parcele")
    if not layer:
        return
    ext = layer.get("extent", 4096)

    def ring(r):
        return [unproject(x, y, p[0], p[1], ext) for p in r]

    for f in layer["features"]:
        p = f["properties"]
        gid = p.get("gml_id") or f.get("id")
        g = f["geometry"]
        if g["type"] == "Polygon":
            geom = {"type": "Polygon", "coordinates": [ring(r) for r in g["coordinates"]]}
        elif g["type"] == "MultiPolygon":
            geom = {"type": "MultiPolygon", "coordinates": [[ring(r) for r in poly] for poly in g["coordinates"]]}
        else:
            continue
        sh = shape(geom)
        parts.setdefault(gid, ({k: p.get(k) for k in KEEP}, []))[1].append(sh if sh.is_valid else sh.buffer(0))


def merged(parts):
    from shapely import union_all
    from shapely.geometry import MultiPolygon, Polygon, mapping
    out = []
    for props, gs in parts.values():
        u = union_all(gs)
        polys = [g for g in getattr(u, "geoms", [u]) if isinstance(g, Polygon) and not g.is_empty]  # drop stray lines/points
        if not polys:
            continue
        out.append({"type": "Feature", "properties": props, "geometry": mapping(polys[0] if len(polys) == 1 else MultiPolygon(polys))})
    return out


def read_session():
    if not SESSION.exists():
        sys.exit(f"Missing {SESSION}. Pass emapa's human check in your browser, then create it with two lines:\n"
                 "cookie: <Cookie header>\nuser-agent: <exact User-Agent>")
    h = {}
    for line in SESSION.read_text(encoding="utf-8").splitlines():
        k, _, v = line.partition(":")
        if k.strip().lower() in ("cookie", "user-agent"):
            h[k.strip().lower()] = v.strip()
    if len(h) < 2:
        sys.exit(f"{SESSION} needs both a 'cookie:' and a 'user-agent:' line.")
    return h


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--opstina")
    ap.add_argument("--best", type=int, default=5, help="top N zones per crop per municipality, 0 = all")
    ap.add_argument("--out", type=Path, default=OUT, help="GeoJSON output folder")
    ap.add_argument("--max-minutes", type=float, default=0, help="stop cleanly after M minutes, rerun resumes (0 = no limit)")
    ap.add_argument("--delay", type=float, default=DELAY_S, help="seconds between tile requests (owner allowed 0.25 on 2026-12-04)")
    ap.add_argument("--workers", type=int, default=1, help="requests in flight at once (rate still capped by --delay)")
    ap.add_argument("--suit", action="append", help="zone folder under web/public/data, repeatable (default suitability)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--decode-only", action="store_true", help="no network: rebuild GeoJSON from cached tiles (newest set)")
    a = ap.parse_args()
    a.suit = a.suit or ["suitability"]

    slugs = sorted(f["properties"]["slug"] for f in json.loads((DATA / "boundaries.json").read_text(encoding="utf-8"))["features"])
    if a.opstina:
        slug = a.opstina.lower()
        if slug not in slugs:
            sys.exit(f"Unknown opstina {a.opstina}. Known: {', '.join(slugs)}")
        slugs = [slug]

    plan, full, claimed = {}, {}, set()
    for s in slugs:
        full[s] = tiles_for(s, a.best, a.suit)
        plan[s] = sorted(full[s] - claimed)  # a tile shared by two municipalities is fetched once, but decoded for both
        claimed.update(plan[s])

    if a.dry_run:
        sets = sorted(RAW.iterdir()) if RAW.exists() else []  # newest cached set; the live set name needs the session
        have = (lambda x, y: (sets[-1] / str(Z) / str(x) / f"{y}.pbf").exists()) if sets else (lambda x, y: False)
        miss = {s: sum(not have(x, y) for x, y in t) for s, t in plan.items()}
        for s, t in plan.items():
            print(f"{s}: {len(t)} tiles, {miss[s]} not cached")
        total, todo = sum(map(len, plan.values())), sum(miss.values())
        print(f"total: {total} tiles, {todo} not cached in {sets[-1].name if sets else '-'}, ~{todo * a.delay / 60:.0f} min at --delay {a.delay}")
        return

    deadline = time.time() + a.max_minutes * 60 if a.max_minutes else None
    if a.decode_only:
        raw = max(RAW.iterdir(), key=lambda p: p.name)
        print("decode-only set:", raw.name)
    else:
        import requests
        import mapbox_vector_tile as mvt
        sess = read_session()
        headers = {"Cookie": sess["cookie"], "User-Agent": sess["user-agent"], "Referer": "https://emapa.me/"}
        man = requests.get("https://emapa.me/api/tiles/manifest", headers=headers, timeout=30)
        if man.status_code in (403, 428, 429):
            sys.exit(f"HTTP {man.status_code}: pass emapa's human check again in your browser and refresh {SESSION.name}.")
        man.raise_for_status()
        name = man.json()["parcele"]
        raw = RAW / name
        print("set:", name)

    lock, nxt = threading.Lock(), [0.0]

    def pace():  # one shared clock: never more than 1/delay requests per second in total, whatever the workers
        with lock:
            t = max(time.time(), nxt[0])
            nxt[0] = t + a.delay
        time.sleep(max(0.0, t - time.time()))

    def fetch(x, y):
        f = raw / str(Z) / str(x) / f"{y}.pbf"
        if deadline and time.time() > deadline:
            sys.exit("Time limit reached, stopped cleanly. Rerun the same command to resume.")
        pace()
        for wait in (5, 30, 120, 300, None):  # network blips (DNS, SSL EOF) retry; a long outage stops cleanly
            try:
                r = requests.get(f"{BASE}/{name}/{Z}/{x}/{y}.pbf", headers=headers, timeout=30)
                break
            except requests.exceptions.RequestException as e:
                if wait is None:
                    sys.exit(f"Network down ({type(e).__name__}), stopped. Rerun the same command to resume.")
                time.sleep(wait)
        stop = f"Pass emapa's human check again, refresh {SESSION.name}, rerun (resumes)."
        if r.status_code in (403, 428, 429):
            sys.exit(f"HTTP {r.status_code}: stopped. {stop}")
        if r.status_code in (204, 404):  # 204 = empty tile, no parcels
            body = b""  # empty file marks the tile done
        elif r.status_code == 200:
            body = r.content
            try:
                mvt.decode(body)
            except Exception:  # e.g. an HTML challenge page served with 200
                sys.exit(f"HTTP 200 on {x}/{y} is not a vector tile (check page?), stopped. {stop}")
        else:
            sys.exit(f"HTTP {r.status_code} on {x}/{y}, stopped.")
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(body)

    for s, tiles in plan.items():
        if not a.decode_only and (a.out / f"{s}.geojson").exists():
            continue  # written only after all its tiles were on disk, so a rerun skips it instead of decoding again
        todo = [] if a.decode_only else [(x, y) for x, y in tiles if not (raw / str(Z) / str(x) / f"{y}.pbf").exists()]
        with ThreadPoolExecutor(a.workers) as pool:  # emapa answers in ~1 s, so a few requests run side by side
            for fut in [pool.submit(fetch, x, y) for x, y in todo]:
                try:
                    fut.result()
                except BaseException:
                    pool.shutdown(wait=True, cancel_futures=True)
                    raise
        # decode only after the municipality's tiles are all on disk
        parts, covered = {}, []
        for x, y in sorted(full[s]):
            t = raw / str(Z) / str(x) / f"{y}.pbf"
            if t.exists():
                decode(t, x, y, parts)
                covered.append(f"{x}/{y}")
        feats = merged(parts)
        a.out.mkdir(parents=True, exist_ok=True)
        (a.out / f"{s}.geojson").write_text(
            json.dumps({"type": "FeatureCollection", "coverage": {"z": Z, "tiles": covered}, "features": feats}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8")
        print(f"{s}: {len(feats)} parcels")


if __name__ == "__main__":
    main()

r"""Download emapa.me z16 parcele tiles for recommended-zone boxes and write one GeoJSON per municipality.

Run by the owner AFTER passing emapa's human check in his own browser. Put that browser's
Cookie header and exact User-Agent in C:\geosavjet-data\secrets\emapa-session.txt:
    cookie: <header value>
    user-agent: <header value>
Usage: python 31_emapa_parcel_tiles.py [--opstina bar] [--dry-run]
Tiles carry no owner data; only Broj_parcele, Katastarska_opština, Opština, Površina are kept.
"""
import argparse, json, math, sys, time
from pathlib import Path

Z = 16
BUFFER_DEG = 0.0005  # ~50 m
DELAY_S = 1.0
ROOT = Path(__file__).resolve().parents[2]
SUIT = ROOT / "web/public/data/suitability"
OUT = ROOT / "web/public/data/parcele"
RAW = Path(r"C:\geosavjet-data\raw\emapa-parcele")
SESSION = Path(r"C:\geosavjet-data\secrets\emapa-session.txt")
BASE = "https://emapa.me/api/tiles"
KEEP = ("Broj_parcele", "Katastarska_opština", "Opština", "Površina")


def tile_of(lon, lat):
    n = 2 ** Z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


def tiles_for(slug):
    """Tiles covering every zone bbox (all crops) of a municipality, with a small buffer."""
    out = set()
    for f in SUIT.glob(f"*/{slug}.json"):
        for z in json.loads(f.read_text(encoding="utf-8")).get("zones", []):
            x0, y0, x1, y1 = z["bbox_lonlat"]
            ax, ay = tile_of(x0 - BUFFER_DEG, y1 + BUFFER_DEG)  # NW corner
            bx, by = tile_of(x1 + BUFFER_DEG, y0 - BUFFER_DEG)  # SE corner
            out.update((x, y) for x in range(ax, bx + 1) for y in range(ay, by + 1))
    return out


def unproject(x, y, px, py, ext):
    n = 2 ** Z
    lon = (x + px / ext) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / ext) / n))))
    return [round(lon, 6), round(lat, 6)]


def decode(path, x, y, seen):
    import mapbox_vector_tile as mvt
    data = path.read_bytes()
    if not data:
        return []
    layer = mvt.decode(data, y_coord_down=True).get("parcele")
    if not layer:
        return []
    ext = layer.get("extent", 4096)

    def ring(r):
        return [unproject(x, y, p[0], p[1], ext) for p in r]

    feats = []
    for f in layer["features"]:
        p = f["properties"]
        gid = p.get("gml_id") or f.get("id")
        if gid in seen:
            continue
        seen.add(gid)
        g = f["geometry"]
        if g["type"] == "Polygon":
            geom = {"type": "Polygon", "coordinates": [ring(r) for r in g["coordinates"]]}
        elif g["type"] == "MultiPolygon":
            geom = {"type": "MultiPolygon", "coordinates": [[ring(r) for r in poly] for poly in g["coordinates"]]}
        else:
            continue
        feats.append({"type": "Feature", "properties": {k: p.get(k) for k in KEEP}, "geometry": geom})
    return feats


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
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    slugs = sorted(f["properties"]["slug"] for f in json.loads((SUIT.parent / "boundaries.json").read_text(encoding="utf-8"))["features"])
    if a.opstina:
        slug = a.opstina.lower()
        if slug not in slugs:
            sys.exit(f"Unknown opstina {a.opstina}. Known: {', '.join(slugs)}")
        slugs = [slug]

    plan, claimed = {}, set()
    for s in slugs:
        plan[s] = sorted(tiles_for(s) - claimed)  # a tile shared by two municipalities is fetched once
        claimed.update(plan[s])

    if a.dry_run:
        for s, t in plan.items():
            print(f"{s}: {len(t)} tiles")
        total = sum(map(len, plan.values()))
        print(f"total: {total} tiles, ~{total / 60:.0f} min at 1 req/s")
        return

    import requests
    sess = read_session()
    headers = {"Cookie": sess["cookie"], "User-Agent": sess["user-agent"], "Referer": "https://emapa.me/"}
    man = requests.get("https://emapa.me/api/tiles/manifest", headers=headers, timeout=30)
    if man.status_code in (403, 428, 429):
        sys.exit(f"HTTP {man.status_code}: pass emapa's human check again in your browser and refresh {SESSION.name}.")
    man.raise_for_status()
    name = man.json()["parcele"]
    raw = RAW / name
    print("set:", name)

    for s, tiles in plan.items():
        for x, y in tiles:
            f = raw / str(Z) / str(x) / f"{y}.pbf"
            if f.exists():
                continue
            time.sleep(DELAY_S)
            r = requests.get(f"{BASE}/{name}/{Z}/{x}/{y}.pbf", headers=headers, timeout=30)
            if r.status_code in (403, 428, 429):
                sys.exit(f"HTTP {r.status_code}: stopped. Pass emapa's human check again, refresh {SESSION.name}, rerun (resumes).")
            if r.status_code == 404:
                r._content = b""  # no parcels in this tile; empty file marks it done
            elif r.status_code != 200:
                sys.exit(f"HTTP {r.status_code} on {x}/{y}, stopped.")
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(r.content)
        # decode only after the municipality's tiles are all on disk
        seen, feats = set(), []
        for x, y in tiles:
            feats += decode(raw / str(Z) / str(x) / f"{y}.pbf", x, y, seen)
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"{s}.geojson").write_text(
            json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8")
        print(f"{s}: {len(feats)} parcels")


if __name__ == "__main__":
    main()

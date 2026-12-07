"""Pack parcel GeoJSON for the site: coordinates rounded to 5 decimals (~1 m), minified, gzipped.

Full download files (C:/geosavjet-data/derived/parcele-full) win over the best-5 files already in
web/public/data/parcele; the result is web/public/data/parcele/<slug>.geojson.gz for every municipality.
Usage: python 33_pack_parcels.py [full download folder, default C:/geosavjet-data/derived/parcele-full]
"""
import gzip, json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "web/public/data/parcele"
FULL = Path(sys.argv[1] if len(sys.argv) > 1 else "C:/geosavjet-data/derived/parcele-full")
LIMIT = 24 * 1024 * 1024  # Cloudflare Pages refuses files over 25 MiB


def rnd(c):
    return [rnd(v) for v in c] if isinstance(c[0], list) else [round(c[0], 5), round(c[1], 5)]


slugs = sorted({p.name.split(".")[0] for p in SITE.glob("*.geojson*")} | {p.stem for p in FULL.glob("*.geojson")})
for s in slugs:
    src = FULL / f"{s}.geojson"
    if not src.exists():
        src = SITE / f"{s}.geojson"
    if not src.exists():
        print(f"{s}: no source, skipped")
        continue
    fc = json.loads(src.read_text(encoding="utf-8"))
    for f in fc["features"]:
        f["geometry"]["coordinates"] = rnd(f["geometry"]["coordinates"])
    data = gzip.compress(json.dumps(fc, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9)
    if len(data) > LIMIT:
        raise SystemExit(f"{s}: {len(data) / 2**20:.1f} MiB is over the Pages limit")
    (SITE / f"{s}.geojson.gz").write_bytes(data)
    print(f"{s}: {'full' if src.parent == FULL else 'best-5'}, {len(fc['features'])} parcels, {len(data) / 2**20:.1f} MiB")

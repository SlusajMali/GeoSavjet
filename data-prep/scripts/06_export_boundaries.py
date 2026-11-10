"""Write web/public/data/boundaries.json (simplified municipality borders, 25 opštine from OpenStreetMap).

Needs C:\\geosavjet-data\\derived\\location\\municipalities25.gpkg from scripts/17_location_boundaries.py.
Fallback to the older 23-unit geoBoundaries file: python 06_export_boundaries.py geoboundaries
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet.boundaries import build_boundaries  # noqa: E402

out = ROOT / "web" / "public" / "data" / "boundaries.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(build_boundaries(sys.argv[1] if len(sys.argv) > 1 else "osm"), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size // 1024} KB)")

"""Write web/public/data/boundaries.json (simplified municipality borders)."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet.boundaries import build_boundaries  # noqa: E402

out = ROOT / "web" / "public" / "data" / "boundaries.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(build_boundaries(), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size // 1024} KB)")

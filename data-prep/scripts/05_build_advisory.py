"""Write web/public/data/advisory.json (nearest advisory centre per municipality)."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet.advisory import build_advisory  # noqa: E402

out = ROOT / "web" / "public" / "data" / "advisory.json"
out.parent.mkdir(parents=True, exist_ok=True)
data = build_advisory()
out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"wrote {out} ({len(data['municipalities'])} municipalities)")

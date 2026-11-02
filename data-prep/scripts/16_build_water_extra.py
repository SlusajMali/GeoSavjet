"""Monthly series for the extra water bodies (more lakes, wide river stretches, sea strips).

Reads:  DATA_DIR/raw/water/scenes_extra/<body>_<year>.json (15_export_water_extra.py), DATA_DIR/raw/water/extra.geojson
Writes: web/public/data/water/series/<body>.json  (same month records as the first ten lakes, plus `cov`, the average
        share of the body's pixels that stood behind the indices on the days used)
        web/public/data/water/monitor.json gets `monthsWithIndices` and `monthsTotal` per body.
Rules are the ones of 12_build_water_json.py (reused, not copied); rivers use a lower pixel share (10 %) because even a wide river
fills only a part of its buffer. Water extent is not reported for rivers and the sea (ext = null), it is not meaningful there.
"""
import importlib.util
import json
import os
from collections import defaultdict
from datetime import date
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RAW = DATA / "raw" / "water"
OUT = ROOT / "web" / "public" / "data" / "water"

spec = importlib.util.spec_from_file_location("m12", ROOT / "data-prep" / "scripts" / "12_build_water_json.py")
m12 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m12)


def main():
    geo = {f["properties"]["id"]: f["properties"] for f in json.loads((RAW / "extra.geojson").read_text(encoding="utf-8"))["features"]}
    mon = json.loads((OUT / "monitor.json").read_text(encoding="utf-8"))
    for body in mon["bodies"]:
        bid, typ = body["id"], body["type"]
        files = sorted((RAW / "scenes_extra").glob(f"{bid}_*.json"))
        if len(files) < 8:
            print(f"skip {bid}: {len(files)} of 8 scene files")
            continue
        m12.IND_MIN_SHARE = 0.1 if typ == "river" else 0.2
        rows_by_day = defaultdict(list)
        outer_px = core_px = None
        end = ""
        for f in files:
            p = json.loads(f.read_text(encoding="utf-8"))
            outer_px, core_px = p["outer_px"], p["core_px"]
            end = max(end, p["to"])
            for r in p["rows"]:
                rows_by_day[r["date"]].append(r)
        days_by_month = defaultdict(list)
        for d, rows in sorted(rows_by_day.items()):
            merged = m12.merge_day(rows, outer_px)
            merged["date"] = d
            days_by_month[d[:7]].append(merged)
        end_d = date.fromisoformat(end)
        y, mo, all_months = 2019, 1, []
        while (y, mo) < (end_d.year, end_d.month):
            all_months.append(f"{y}-{mo:02d}")
            mo += 1
            if mo == 13:
                y, mo = y + 1, 1
        gp = geo[bid]
        recs = []
        for m in all_months:
            rec, _ = m12.month_record(m, days_by_month.get(m, []), outer_px, core_px, gp["outer_km2"])
            rec["cov"] = round(rec["px"] / (rec["sceneNdci"] * core_px), 3) if rec["sceneNdci"] and core_px else None
            if typ != "lake":
                rec["ext"] = rec["wf"] = None
                rec["why"].pop("ext", None)
            recs.append(rec)
        series = {"id": bid, "label": body["label"], "type": typ, "scale_m": body["scale_m"], "outer_km2": round(gp["outer_km2"], 3), "core_km2": round(gp["core_km2"], 3), "months": recs}
        (OUT / "series" / f"{bid}.json").write_text(json.dumps(series, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        with_val = sum(1 for r in recs if r["ndci"] is not None)
        body["monthsWithIndices"], body["monthsTotal"] = with_val, len(recs)
        print(f"{bid:<14} {typ:<5} {len(recs)} months, {with_val} with indices ({100 * with_val // len(recs)} %)")
    (OUT / "monitor.json").write_text(json.dumps(mon, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()

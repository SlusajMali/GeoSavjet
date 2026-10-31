"""Turn the per-granule Earth Engine statistics into compact monthly JSON for Monitoring kvaliteta vode.

Reads:  DATA_DIR/raw/water/scenes/<lake>_<year>.json (11_export_water_scenes.py),
        web/public/data/water/lakes.json (10_extract_lakes.py), data-prep/config/water_lakes.json.
Writes (web/public/data/water/):
  series/<lake>.json   one record per month with satellite indices and the number of clear observations
  summary.json         latest usable value per lake, last usable observation day, rules and honesty texts

Everything here is a satellite INDEX (Sentinel-2), not a laboratory measurement. A month gets a number only
when enough clear pixels stand behind it; otherwise the value is null and `why` says why.
Rules (builder's choices, written into summary.json so the web app can show them):
  day counts as a scene    its footprint covers at least 50 % of the lake reference area
  day usable for extent    at least 50 % of the reference area is clear (no cloud, shadow, snow/ice)
  day usable for indices   usable for extent AND at least max(30, 20 % of core pixels) clear water pixels
  day with ice or snow     more than 20 % of the footprint is classified snow/ice
  month value              median of the usable days; null when there is none
"""
import json
import os
from collections import defaultdict
from datetime import date
from pathlib import Path
from statistics import median

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
RAW = DATA / "raw" / "water"
OUT = ROOT / "web" / "public" / "data" / "water"
CFG = json.loads((ROOT / "data-prep" / "config" / "water_lakes.json").read_text(encoding="utf-8"))

SCENE_MIN_FOOT = 0.5
EXT_MIN_CLEAR = 0.5
IND_MIN_SHARE = 0.2
IND_MIN_PX = 30
ICE_SHARE = 0.2
OVERLAP_TOL = 1.15


def merge_day(rows, outer_px):
    """One record per observation day from the granule rows of that day.

    Granules of one overpass overlap by a few km. If the footprints add up to no more than the reference
    area they are disjoint pieces and are summed; otherwise they overlap and the clearest one is used.
    """
    if len(rows) == 1:
        return rows[0]
    if sum(r["foot"] for r in rows) <= OVERLAP_TOL * outer_px:
        out = {k: sum(r.get(k, 0) for r in rows) for k in ("foot", "clear", "water", "ice", "ndci_count", "red_count")}
        for k in ("ndci", "red"):
            n = sum(r.get(f"{k}_count", 0) for r in rows)
            if n > 0:
                out[f"{k}_median"] = sum(r[f"{k}_median"] * r[f"{k}_count"] for r in rows if r.get(f"{k}_count", 0) > 0) / n
        return out
    return max(rows, key=lambda r: (r["clear"], r["foot"]))


def month_record(m, days, outer_px, core_px, outer_km2):
    scenes = [d for d in days if d["foot"] >= SCENE_MIN_FOOT * outer_px]
    ice_days = [d for d in scenes if d["foot"] > 0 and d["ice"] / d["foot"] > ICE_SHARE]
    ext_ok = [d for d in scenes if d["clear"] >= EXT_MIN_CLEAR * outer_px and d not in ice_days]
    min_px = max(IND_MIN_PX, IND_MIN_SHARE * core_px)
    ind_ok = [d for d in ext_ok if d.get("ndci_count", 0) >= min_px and "ndci_median" in d]
    why = {}
    if not ext_ok:
        why["ext"] = "nema_snimaka" if not scenes else "led" if 2 * len(ice_days) >= len(scenes) else "oblaci"
    if not ind_ok:
        if not scenes:
            why["ndci"] = "nema_snimaka"
        elif 2 * len(ice_days) >= len(scenes):
            why["ndci"] = "led"
        elif ext_ok:
            why["ndci"] = "malo_piksela"
        else:
            why["ndci"] = "oblaci"
    wf = median([d["water"] / d["clear"] for d in ext_ok]) if ext_ok else None
    rec = {
        "m": m,
        "ext": None if wf is None else round(wf * outer_km2, 3),
        "wf": None if wf is None else round(wf, 4),
        "ndci": round(median([d["ndci_median"] for d in ind_ok]), 4) if ind_ok else None,
        "red": round(median([d["red_median"] for d in ind_ok]), 4) if ind_ok else None,
        "scenes": len(scenes),
        "sceneExt": len(ext_ok),
        "sceneNdci": len(ind_ok),
        "px": int(round(sum(d["ndci_count"] for d in ind_ok))),
        "why": why,
    }
    last_day = max([d["date"] for d in ind_ok + ext_ok], default=None) if (ind_ok or ext_ok) else None
    return rec, last_day


def main():
    geo = {f["properties"]["id"]: f["properties"] for f in json.loads((RAW / "lakes.geojson").read_text(encoding="utf-8"))["features"]}
    (OUT / "series").mkdir(parents=True, exist_ok=True)
    summary_lakes = []
    first, last = None, None
    for lake in CFG["lakes"]:
        files = sorted((RAW / "scenes").glob(f"{lake['id']}_*.json"))
        if not files:
            print(f"skip {lake['id']}: no scene files")
            continue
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
            merged = merge_day(rows, outer_px)
            merged["date"] = d
            days_by_month[d[:7]].append(merged)
        months = sorted(days_by_month)
        # fill months that had no granule at all so the series has no hidden holes
        y, mo = int(months[0][:4]), int(months[0][5:])
        end_d = date.fromisoformat(end)  # exclusive
        all_months = []
        while (y, mo) < (end_d.year, end_d.month):
            all_months.append(f"{y}-{mo:02d}")
            mo += 1
            if mo == 13:
                y, mo = y + 1, 1
        props = geo[lake["id"]]
        outer_km2, core_km2 = props["outer_km2"], props["core_km2"]
        recs, last_clear = [], None
        for m in all_months:
            rec, ld = month_record(m, days_by_month.get(m, []), outer_px, core_px, outer_km2)
            recs.append(rec)
            if ld and (last_clear is None or ld > last_clear):
                last_clear = ld
        first = all_months[0] if first is None else min(first, all_months[0])
        last = all_months[-1] if last is None else max(last, all_months[-1])
        series = {
            "id": lake["id"], "label": lake["label"], "scale_m": lake["scale_m"],
            "outer_km2": round(outer_km2, 3), "core_km2": round(core_km2, 3), "months": recs,
        }
        (OUT / "series" / f"{lake['id']}.json").write_text(json.dumps(series, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        latest = next((r for r in reversed(recs) if r["ndci"] is not None or r["ext"] is not None), None)
        with_val = sum(1 for r in recs if r["ndci"] is not None)
        summary_lakes.append({
            "id": lake["id"], "label": lake["label"], "kind": lake["kind"], "region": lake["region"],
            "latest": latest, "lastClearDay": last_clear,
            "monthsWithIndices": with_val, "monthsTotal": len(recs),
        })
        print(f"{lake['id']:<11} {len(recs)} months, {with_val} with indices, latest {latest['m'] if latest else '-'}, last clear day {last_clear}")

    summary = {
        "generated": date.today().isoformat(),
        "from": first, "to": last,
        "source": "Sentinel-2 L2A (COPERNICUS/S2_SR_HARMONIZED), CloudScore+ oblačna maska; Google Earth Engine",
        "label": "satelitski pokazatelji, ne laboratorijska mjerenja",
        "indices": {
            "ext": "površina vode u referentnom okviru (MNDWI > 0, B3 i B11), km2",
            "ndci": "NDCI = (B5 - B4) / (B5 + B4), pokazatelj hlorofila-a, nekalibrisan",
            "red": "refleksija crvenog (B4), pokazatelj mutnoće, nekalibrisan",
        },
        "rules": {
            "sceneMinFootprint": SCENE_MIN_FOOT, "extentMinClear": EXT_MIN_CLEAR, "indicesMinShare": IND_MIN_SHARE,
            "indicesMinPixels": IND_MIN_PX, "iceShare": ICE_SHARE, "monthValue": "medijan upotrebljivih dana", "cloudScoreMin": 0.6,
        },
        "excluded": CFG["excluded"],
        "lakes": summary_lakes,
    }
    (OUT / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote summary.json for {len(summary_lakes)} lakes, {first} to {last}")


if __name__ == "__main__":
    main()

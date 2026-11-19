"""Write web/public/data/varieties.json, the small table the zone popup reads (web/src/explain/varieties.ts).

Only sourced facts from data-prep/config/varieties.json go in, nothing is added: per variety the place it is recorded in
Montenegro (if any) and its winter chill in Chill Portions of the Dynamic model (the unit of the zone value
chill_cp_p10). Chill in other units (PhenoFlex, hours) is left out because it cannot be compared with the zone.
Only crops that are in crops.json are written, keyed by their crop id.
Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/27_export_varieties.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data-prep" / "config" / "varieties.json"
CROPS = ROOT / "data-prep" / "config" / "crops.json"
OUT = ROOT / "web" / "public" / "data" / "varieties.json"
DYNAMIC = "Chill Portions (Dynamic)"


def fact(f: dict | None) -> dict | None:
    return None if not f else {"value": f["value"], "source": f["source_id"], "confidence": f["confidence"]}


def build(src: dict, crops: dict) -> dict:
    crop_ids = set(crops)
    out: dict[str, list] = {c: [] for c in sorted(crop_ids)}
    used = set()
    for v in src["varieties"]:
        if v["species"] not in crop_ids:
            continue
        chill = v.get("chill")
        chill = fact(chill) if chill and chill.get("unit") == DYNAMIC else None
        if chill:
            lo_hi = chill["value"] if isinstance(chill["value"], list) else [chill["value"], chill["value"]]
            chill["value"] = lo_hi
        mne = fact(v.get("recorded_in_montenegro"))
        if not chill and not mne:
            continue  # nothing the popup could say about it
        out[v["species"]].append({"name": v["variety"], "origin": v["origin"], "mne": mne, "chill": chill})
        used.update(f["source"] for f in (chill, mne) if f)
    sources = {s["id"]: {k: s.get(k) for k in ("title", "publisher", "year", "url")} for s in src["sources"] if s["id"] in used}
    return {"note": f"izvor: data-prep/config/varieties.json v{src['version']} ({src['generated']}); samo činjenice s izvorom, "
                    "hlađenje samo u Chill Portions (Dynamic model)",
            "labels": {k: crops[k]["label"] for k in sorted(crop_ids)},  # the popup knows the crop by its label
            "crops": {k: sorted(v, key=lambda x: x["name"]) for k, v in out.items() if v}, "sources": sources}


def main() -> None:
    src = json.loads(SRC.read_text(encoding="utf-8"))
    data = build(src, json.loads(CROPS.read_text(encoding="utf-8"))["crops"])
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(OUT, OUT.stat().st_size, "bytes", {k: len(v) for k, v in data["crops"].items()})


if __name__ == "__main__":
    main()

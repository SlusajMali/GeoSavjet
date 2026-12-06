"""Evidence for an open owner decision (late-frost cap), changes nothing in the model or the data.

For every crop with a late-frost range in config/crops.json: how many shipped zones of at least 1 ha
(headline_min_zone_m2) lie where late frost (Tmin <= -2 C after 1 April or 15 April, the crop's own key) hits in
at least 30 % / 50 % of the years 1991-2020, and how many hectares and municipalities a cap "score at most 50"
would take out of the result (50 is below the zone threshold of 60, so such a zone would disappear).
Late frost per zone: mean of the 20 m late-frost layer (layers.load_era5: elevation-levelled, cold-air pooling)
over the good cells (score >= 60) of the zone's 400 m block. Reads web/public/data/suitability (run after a build).

  python data-prep/scripts/28_late_frost_evidence.py > late_frost.md
"""
import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import layers  # noqa: E402
from geosavjet.config import load_config, visible_crops  # noqa: E402
from geosavjet.zones import TO_UTM  # noqa: E402
GOOD_THRESHOLD = 60.0  # v1 bands of the shipped grids; zones.py moved to v2 classes (B6)

DATA = ROOT / "web" / "public" / "data" / "suitability"
THRESHOLDS = (0.3, 0.5)


def main() -> None:
    cfg = load_config()
    min_m2 = cfg["headline_min_zone_m2"]
    crops = {cid: next(k for k in c if k.startswith("late_frost")) for cid, c in cfg["crops"].items() if cid in visible_crops(cfg)
             if any(k.startswith("late_frost") for k in c)}
    names = layers.municipality_slugs()
    # per crop: list of (slug, area_m2, late_frost share)
    rows: dict[str, list[tuple[str, int, float]]] = defaultdict(list)
    for slug in sorted(names):
        window, transform, mask = layers.municipality_window(slug, 20)
        stack, _ = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
        for crop_id, key in crops.items():
            meta = json.loads((DATA / crop_id / f"{slug}.json").read_text(encoding="utf-8"))
            score = np.frombuffer(gzip.decompress((DATA / crop_id / f"{slug}.bin.gz").read_bytes()), "uint8")
            score = score.reshape(meta["height"], meta["width"])
            good = (score != 255) & (score >= GOOD_THRESHOLD)
            block = meta["zone_block_cells"] or 20
            lf = stack[key]
            for z in meta["zones"]:
                if z["area_m2"] < min_m2:
                    continue
                x, y = TO_UTM.transform(*z["centroid_lonlat"])
                col, row = int((x - meta["x0"]) / meta["cell_m"]), int((meta["y1"] - y) / meta["cell_m"])
                r0, c0 = row // block * block, col // block * block
                sel = good[r0:r0 + block, c0:c0 + block]
                vals = lf[r0:r0 + block, c0:c0 + block][sel]
                rows[crop_id].append((slug, z["area_m2"], float(np.nanmean(vals)) if vals.size else float("nan")))
        print(f"done {slug}", file=sys.stderr)

    out = {"thresholds": THRESHOLDS, "crops": {}}
    print("| Kultura | Ključ | Zone >= 1 ha | ha | >= 30 % godina: zone / ha | >= 50 %: zone / ha | Opštine bez zona uz cap 30 % / 50 % |")
    print("|---|---|---|---|---|---|---|")
    for crop_id, key in crops.items():
        r = rows[crop_id]
        total_ha = sum(a for _, a, _ in r) / 1e4
        by_t, lost = {}, {}
        for t in THRESHOLDS:
            hit = [(s, a) for s, a, v in r if v >= t]
            by_t[t] = (len(hit), sum(a for _, a in hit) / 1e4)
            keep = {s for s, a, v in r if not v >= t}
            lost[t] = sorted({names[s] for s, _, _ in r} - {names[s] for s in keep})
        out["crops"][crop_id] = {"key": key, "zones": len(r), "ha": round(total_ha),
                                 **{f"ge{int(t * 100)}": {"zones": by_t[t][0], "ha": round(by_t[t][1]),
                                                          "municipalities_left_without_zones": lost[t]}
                                    for t in THRESHOLDS}}
        print(f"| {cfg['crops'][crop_id]['label']} | {key} | {len(r)} | {total_ha:.0f} | "
              f"{by_t[0.3][0]} / {by_t[0.3][1]:.0f} | {by_t[0.5][0]} / {by_t[0.5][1]:.0f} | "
              f"{', '.join(lost[0.3]) or 'nijedna'} / {', '.join(lost[0.5]) or 'nijedna'} |")
    print(json.dumps(out, ensure_ascii=False), file=sys.stderr)


if __name__ == "__main__":
    main()

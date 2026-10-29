"""Report what the canyon mask removes, for Vasilije to check before any rebuild.

Writes docs/reports/2026-10-29-canyons.md (refuses to overwrite an existing file; use --out for another
path). Reads only the rasters and the OLD build in web/public/data/suitability (never writes there).

  1. 8 named places: share and hectares masked in a 2 km x 2 km window around the point.
  2. Every municipality: canyon hectares and share, and how much land that was GOOD (score >= 60) in the old
     build each crop loses to the mask.
  3. Kolasin olive after the mask: zone count (Andrijevica pointed at Kolasin because of canyon zones).
Takes about 5 minutes.
"""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
from pyproj import Transformer
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import layers, outputs  # noqa: E402
from geosavjet.config import load_config  # noqa: E402
from geosavjet.scoring import score_cells  # noqa: E402
from geosavjet.zones import GOOD_THRESHOLD, find_zones  # noqa: E402

OLD = ROOT / "web" / "public" / "data" / "suitability"
DEFAULT_OUT = ROOT / "docs" / "reports" / "2026-10-29-canyons.md"
X0, Y1, CELL, HALF = 288300.0, 4824700.0, 20.0, 50
_TO_UTM = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True)

PLACES = [  # name, lon, lat, what we expect
    ("Kolašin, Morača canyon (Vasilije's example)", 19.37729, 42.65872, "canyon"),
    ("Čemovsko polje (Podgorica plain)", 19.28, 42.33, "open"),
    ("Plantaže vineyards", 19.20, 42.35, "open"),
    ("Zeta plain", 19.17, 42.31, "open"),
    ("Nikšić field", 18.90, 42.78, "open"),
    ("Bar olive hills (best old olive zone)", 19.21047, 42.02508, "open"),
    ("Žabljak plateau (Durmitor)", 19.12, 43.155, "open"),
    ("Andrijevica (Lim valley)", 19.79, 42.73, "open"),
]
EXTRA = [  # canyons we expect to be masked; coordinates picked from the map, may miss the floor by a few cells
    ("Tara canyon at Đurđevića Tara bridge", 19.2957, 43.1515),
    ("Piva canyon below the Mratinje dam", 18.835, 43.255),
    ("Cijevna canyon above Dinoša", 19.405, 42.395),
]


def window_around(lon: float, lat: float) -> Window:
    x, y = _TO_UTM.transform(lon, lat)
    col, row = int((x - X0) / CELL), int((Y1 - y) / CELL)
    return Window(col - HALF, row - HALF, 2 * HALF + 1, 2 * HALF + 1)


def place_rows(cfg: dict) -> list[str]:
    rows = []
    for name, lon, lat, expect in PLACES + [(n, lo, la, "canyon (check)") for n, lo, la in EXTRA]:
        layer, _ = layers.load_canyon(20, window_around(lon, lat), cfg)
        known = ~np.isnan(layer)
        share = float(layer[known].mean()) if known.any() else float("nan")
        ha = float(np.nansum(layer)) * CELL * CELL / 10000
        at_point = "canyon" if layer[HALF, HALF] == 1.0 else "open"
        rows.append(f"| {name} | {lon:.5f}, {lat:.5f} | {expect} | {at_point} | {share * 100:.1f} % | {ha:.1f} |")
        print(rows[-1], flush=True)
    return rows


def municipality_rows(cfg: dict, crops: list[str]) -> tuple[list[str], dict]:
    rows, canyons = [], {}
    names = layers.municipality_slugs()
    for slug in sorted(names):
        window, transform, mask = layers.municipality_window(slug, 20)
        canyon, _ = layers.load_canyon(20, window, cfg)
        canyons[slug] = (window, transform, mask, canyon)
        inside = mask & ~np.isnan(canyon)
        is_canyon = inside & (canyon == 1.0)
        ha = is_canyon.sum() * CELL * CELL / 10000
        lost = []
        for crop in crops:
            meta = json.loads((OLD / crop / f"{slug}.json").read_text(encoding="utf-8"))
            old = outputs.read_bin(OLD / crop / f"{slug}.bin.gz", meta["width"], meta["height"])
            good = (old != outputs.NODATA) & (old >= GOOD_THRESHOLD) & mask
            gone = (good & is_canyon).sum()
            lost.append("-" if good.sum() == 0 else f"{gone * 0.04:.0f} ha ({gone / good.sum() * 100:.1f} %)")
        rows.append((is_canyon.sum() / inside.sum(), f"| {names[slug]} | {ha:.0f} | {is_canyon.sum() / inside.sum() * 100:.1f} % | "
                     + " | ".join(lost) + " |"))
        print(rows[-1][1], flush=True)
    rows.sort(key=lambda r: -r[0])
    return [r[1] for r in rows], canyons


def kolasin_olive(cfg: dict, canyons: dict) -> str:
    window, transform, mask, canyon = canyons["kolasin"]
    stack, _ = layers.load_stack(20, window=window, with_climate=True)
    out = []
    for label, with_mask in (("without the mask", False), ("with the mask", True)):
        if with_mask:
            stack["canyon"] = canyon
        score, factors = score_cells(stack, cfg["crops"]["maslina"], cfg["weights"])
        score[~mask] = np.nan
        zones = find_zones(score, factors, stack["n_clear"], stack["last_day"], mask, transform,
                           min_area_m2=cfg["min_zone_m2"])
        good_ha = np.count_nonzero(~np.isnan(score) & (score >= GOOD_THRESHOLD)) * 0.04
        out.append(f"- Kolašin olive {label}: {len(zones)} zones of at least {cfg['min_zone_m2']} m², "
                   f"{good_ha:.2f} ha of good cells in total.")
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()
    if args.out.exists():
        sys.exit(f"error: {args.out} exists; nothing was written. Choose another path with --out")
    cfg = load_config()
    c = cfg["canyon"]
    crops = list(cfg["crops"])
    labels = [cfg["crops"][k]["label"] for k in crops]
    places = place_rows(c)
    munis, canyons = municipality_rows(c, crops)
    kol = kolasin_olive(cfg, canyons)
    text = f"""# Canyon mask: what it removes

Date: {date.today().isoformat()}. Made by `data-prep/scripts/08_report_canyons.py` from the 20 m elevation model,
the 20 m land cover and the OLD build (`web/public/data/suitability`, made before the minimum zone size). Nothing
was rebuilt.

## The rule

A 20 m cell is a canyon ("nepristupačno": no score, no zones, no crop data) when BOTH hold:

- **little open sky**: sky view at most {c['sky_view_max']} (1 = open sky; a plain is 1.0, an even 25° slope about 0.87,
  the floor of a 200 m deep, 150 m wide canyon about 0.3);
- **enclosed on several sides**: cold-air index at least {c['cold_air_min']}. For each of 4 axes (N-S, NE-SW, E-W, SE-NW)
  the lower of the two opposite rims counts: the steeper and closer it is, the higher; a rim under
  {c['cold_air_depth_m']} m above the cell counts only in part. Ground that is open on one side of an axis (a valley floor
  whose far wall is more than {c['radius_m']} m away, a slope, a coast) gives 0 on that axis.

Both look {c['radius_m']} m around each cell. Patches under {c['min_area_m2']} m² are not marked; cells mostly covered by water
are never marked. All numbers are provisional ("privremene težine, čeka potvrdu agronoma") and sit in
`data-prep/config/crops.json` under `"canyon"`.

## 1. Named places (2 km x 2 km around the point)

| Place | lon, lat | Expected | Point | Masked share | Masked ha |
|---|---|---|---|---|---|
{chr(10).join(places)}

The last three rows are extra canyons; their coordinates were picked by hand and may miss the canyon floor.

## 2. Municipalities, largest masked share first

"Old good land lost" = cells that scored at least 60 in the old build and are now canyon.

| Municipality | Canyon ha | Share | {' | '.join(labels)} |
|---|---|---|{'---|' * len(labels)}
{chr(10).join(munis)}

## 3. Kolašin olive (why Andrijevica pointed at Kolašin)

{kol}

## Notes and doubts

- FILLED IN BY HAND after reading the numbers above.
"""
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text, encoding="utf-8")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()

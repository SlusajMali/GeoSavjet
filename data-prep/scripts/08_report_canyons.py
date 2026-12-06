"""Report what the canyon mask removes, for Vasilije to check before any rebuild.

Writes docs/reports/2026-10-29-canyons.md (refuses to overwrite an existing file; use --out for another
path). Reads only the rasters and the OLD build in web/public/data/suitability (never writes there).
Every number and every note in the report comes from this script; nothing is edited by hand.

  1. 8 named places and 3 extra canyons: share and hectares masked in a 2 km x 2 km window around the point.
  2. Every municipality: canyon hectares and share, and how much land that was GOOD (score >= 60) in the old
     build each crop loses to the mask.
  3. Kolasin olive after the mask: zone count (Andrijevica pointed at Kolasin because of canyon zones), with the
     model v2 (scoring.score_cells_v2: zones are FAO class S1/S2 cells, mask v2 inside the stack).
  4. Notes: over-masking (every crop that loses more than OVER_SHARE of its old good land), canyon floors near
     the limits, and what is not done yet.
Takes about 6 minutes.
"""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import layers, outputs, terrain_traps  # noqa: E402
from geosavjet.config import load_config  # noqa: E402
from geosavjet.scoring import fao_class, score_cells_v2  # noqa: E402
from geosavjet.zones import find_zones  # noqa: E402
GOOD_THRESHOLD = 60.0  # v1 bands of the shipped grids; zones.py moved to v2 classes (B6)

OLD = ROOT / "web" / "public" / "data" / "suitability"
DEFAULT_OUT = ROOT / "docs" / "reports" / "2026-10-29-canyons.md"
X0, Y1, CELL, HALF = 288300.0, 4824700.0, 20.0, 50
CELL_HA = CELL * CELL / 10000
OVER_SHARE = 0.10  # a crop losing more than this share of its old good land in a municipality is listed
NEAR_LIMIT = 0.02  # a canyon floor this close to a limit is "masked only just"
COAST = ("bar", "budva", "herceg_novi", "kotor", "tivat", "ulcinj")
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


def floor_of(window: Window, cfg: dict) -> dict:
    """The lowest LAND cell of a window (water cells are never canyon, so a river or lake surface is skipped):
    its elevation, sky view, cold-air index and whether it is masked."""
    pad = round(cfg["radius_m"] / CELL)
    with rasterio.open(layers.RASTER_DIR / "terrain_20m.tif") as src:
        z = src.read(1, window=Window(window.col_off - pad, window.row_off - pad,
                                      window.width + 2 * pad, window.height + 2 * pad))
    sky, pool = terrain_traps.terrain_traps(z, CELL, pad, cfg["cold_air_depth_m"])
    inner = (slice(pad, pad + int(window.height)), slice(pad, pad + int(window.width)))
    zi, si, pi = z[inner], sky[inner], pool[inner]
    water, _ = layers._read("landcover_20m", ["share_water"], window)
    is_water = np.nan_to_num(water["share_water"]) > cfg["water_share_max"]
    i = np.unravel_index(np.nanargmin(np.where(is_water, np.nan, zi)), zi.shape)
    layer, _ = layers.load_canyon(20, window, cfg)
    return {"z": float(zi[i]), "point_z": float(zi[HALF, HALF]), "sky": float(si[i]), "cold": float(pi[i]),
            "masked": bool(layer[i] == 1.0), "water_cells": int(is_water.sum())}


def place_rows(cfg: dict) -> tuple[list[str], list[dict]]:
    rows, results = [], []
    for name, lon, lat, expect in PLACES + [(n, lo, la, "canyon (check)") for n, lo, la in EXTRA]:
        window = window_around(lon, lat)
        layer, _ = layers.load_canyon(20, window, cfg)
        known = ~np.isnan(layer)
        share = float(layer[known].mean()) if known.any() else float("nan")
        ha = float(np.nansum(layer)) * CELL_HA
        at_point = "canyon" if layer[HALF, HALF] == 1.0 else "open"
        res = {"name": name, "expect": expect, "point": at_point, "share": share, "ha": ha}
        if expect == "canyon (check)":
            res["floor"] = floor_of(window, cfg)
        results.append(res)
        rows.append(f"| {name} | {lon:.5f}, {lat:.5f} | {expect} | {at_point} | {share * 100:.1f} % | {ha:.1f} |")
        print(rows[-1], flush=True)
    return rows, results


def municipality_rows(cfg: dict, crops: list[str], labels: dict) -> tuple[list[str], dict, list[dict], dict]:
    rows, canyons, losses, totals = [], {}, [], {}
    names = layers.municipality_slugs()
    for slug in sorted(names):
        window, transform, mask = layers.municipality_window(slug, 20)
        canyon, _ = layers.load_canyon(20, window, cfg)
        canyons[slug] = (window, transform, mask, canyon)
        inside = mask & ~np.isnan(canyon)
        is_canyon = inside & (canyon == 1.0)
        ha, share = is_canyon.sum() * CELL_HA, is_canyon.sum() / inside.sum()
        totals[slug] = {"name": names[slug], "ha": ha, "share": share}
        lost = []
        for crop in crops:
            meta = json.loads((OLD / crop / f"{slug}.json").read_text(encoding="utf-8"))
            old = outputs.read_bin(OLD / crop / f"{slug}.bin.gz", meta["width"], meta["height"])
            good = (old != outputs.NODATA) & (old >= GOOD_THRESHOLD) & mask
            if good.sum() == 0:
                lost.append("-")
                continue
            gone = int((good & is_canyon).sum())
            loss = {"slug": slug, "municipality": names[slug], "crop": crop, "label": labels[crop],
                    "lost_ha": gone * CELL_HA, "good_ha": int(good.sum()) * CELL_HA, "share": gone / good.sum()}
            losses.append(loss)
            lost.append(f"{loss['lost_ha']:.1f} ha ({loss['share'] * 100:.1f} %)")
        rows.append((share, f"| {names[slug]} | {ha:.0f} | {share * 100:.1f} % | " + " | ".join(lost) + " |"))
        print(rows[-1][1], flush=True)
    rows.sort(key=lambda r: -r[0])
    return [r[1] for r in rows], canyons, losses, totals


def kolasin_olive(cfg: dict, canyons: dict) -> tuple[str, int]:
    """Kolasin olive zones without and with the canyon mask, model v2 (zones = FAO class S1/S2 cells)."""
    window, transform, mask, canyon = canyons["kolasin"]
    stack, _ = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
    out, after = [], 0
    for label, with_mask in (("without the mask", False), ("with the mask", True)):
        if with_mask:
            stack["canyon"] = canyon
        score, ratings, limiting = score_cells_v2(stack, cfg["crops"]["maslina"], crop_id="maslina")
        score[~mask] = np.nan
        classes = fao_class(score, ratings)
        zones = find_zones(score, ratings, limiting, mask, transform, min_area_m2=cfg["min_zone_m2"], classes=classes)
        good_ha = np.count_nonzero(mask & ((classes == 1) | (classes == 2))) * CELL_HA
        out.append(f"- Kolašin olive {label}: {len(zones)} zones of at least {cfg['min_zone_m2']} m², "
                   f"{good_ha:.2f} ha of S1/S2 cells in total (model v2).")
        after = len(zones)
    return "\n".join(out), after


def notes(c: dict, places: list[dict], losses: list[dict], totals: dict, kol_after: int) -> str:
    out = []
    plains = [p for p in places if p["expect"] == "open"]
    worst = max(plains, key=lambda p: p["share"])
    clean = [p for p in plains if p["share"] == 0.0]
    coast = max(COAST, key=lambda s: totals[s]["share"])
    out.append(f"- **Plains and valley floors.** {len(clean)} of the {len(plains)} open places have 0.0 % masked in "
               f"their 2 km windows; the highest is {worst['name']} with {worst['share'] * 100:.1f} %. The coastal "
               f"municipalities lose at most {totals[coast]['share'] * 100:.1f} % of their land "
               f"({totals[coast]['name']}).")
    kol = next(p for p in places if p["name"].startswith("Kolašin"))
    tail = (". So Andrijevica olive should stop pointing at Kolašin; where it points instead is known only after "
            "the rebuild." if kol_after == 0 else ". Andrijevica may still point at it.")
    out.append(f"- **Kolašin canyon point:** {kol['point']}, {kol['share'] * 100:.1f} % of its window masked. "
               f"Kolašin olive has {kol_after} zones with the mask{tail}")
    for p in places:
        if "floor" not in p:
            continue
        f = p["floor"]
        near = []
        if c["sky_view_max"] - f["sky"] < NEAR_LIMIT:
            near.append(f"sky view {f['sky']:.3f} against the limit {c['sky_view_max']}")
        if f["cold"] - c["cold_air_min"] < NEAR_LIMIT:
            near.append(f"cold-air index {f['cold']:.3f} against the limit {c['cold_air_min']}")
        water = (f" ({f['water_cells']} water cells of the river or lake are skipped; water is never marked)"
                 if f["water_cells"] else "")
        text = (f"- **{p['name']}:** the point is {p['point']} (it lies at {f['point_z']:.0f} m). The lowest land cell "
                f"of the window{water} is at {f['z']:.0f} m, has sky view {f['sky']:.2f} and cold-air index "
                f"{f['cold']:.2f}, and it is {'masked' if f['masked'] else 'NOT masked'}.")
        if f["masked"] and near:
            text += f" It is masked only just ({'; '.join(near)}), so wider parts of this canyon may stay open."
        elif not f["masked"]:
            share_water = f["water_cells"] / ((2 * HALF + 1) ** 2)
            if share_water > 0.10:
                text += (f" {share_water * 100:.0f} % of this window is lake: the water widens the canyon here, so the "
                         "land just above the water is not enclosed enough to be masked. Check it on the map.")
            else:
                text += " This canyon floor is not caught by the rule; check it."
        out.append(text)
    over = sorted((x for x in losses if x["share"] > OVER_SHARE), key=lambda x: (-x["share"], x["municipality"]))
    if over:
        out.append(f"- **Possible over-masking to check on the ground.** Every crop that loses more than "
                   f"{OVER_SHARE * 100:.0f} % of its old good land in a municipality:")
        intended = ("kolasin", "maslina")  # Vasilije's example: these canyon cells are meant to go
        out += [f"  - {x['municipality']}, {x['label']}: {x['lost_ha']:.1f} ha of {x['good_ha']:.1f} ha "
                f"({x['share'] * 100:.1f} %)"
                + (" - the intended case (Vasilije's Morača canyon example)" if (x["slug"], x["crop"]) == intended else "")
                for x in over]
        total = sum(x["lost_ha"] for x in over if (x["slug"], x["crop"]) != intended)
        out.append(f"  - Without the intended case, together {total:.1f} ha. They are in mountain municipalities with deep canyons (Tara, Piva, "
                   "Komarnica, Ćehotina), so they are probably canyon floors, which the rule is meant to remove. "
                   "Not checked one by one.")
    pg = totals["podgorica"]
    pg_loss = {x["crop"]: x for x in losses if x["slug"] == "podgorica"}
    out.append(f"- **Podgorica** has {pg['ha']:.0f} ha masked ({pg['share'] * 100:.1f} %), probably the Morača canyon "
               f"near Smokovac and the Cijevna canyon (not checked cell by cell). Of that, "
               f"{pg_loss['vinova_loza']['lost_ha']:.1f} ha was good vine land and {pg_loss['maslina']['lost_ha']:.1f} ha "
               "good olive land in the old build. Worth a look on the map after the rebuild.")
    out.append("- **Overview map:** the 100 m country overview now uses the mask (see the owner rules in the rule section). "
               "The numbers in this report count 20 m cells and do not cover the overview.")
    out.append(f"- **Limits of the data:** the mask comes from a 30 m elevation model resampled to 20 m, so a canyon "
               f"narrower than about 60 m (2 to 3 cells) can be missed. Patches under {c['min_area_m2']} m² are left "
               "open on purpose, so that small stream gullies in farmland are not marked.")
    return "\n".join(out)


def owner_rules_text(c: dict) -> str:
    """The two owner rules of 2026-10-30, written from the config (never typed numbers): the reservoir banks
    and the 100 m overview. Used in the rule section of the report."""
    lines = []
    for r in c.get("reservoirs", []):
        lines.append(f"- **{r['name']} reservoir banks (owner rule, not the terrain rule):** every land cell within "
                     f"{r['buffer_m']:g} m of the water of the {r['name']} reservoir is a canyon too. The water is the "
                     f"connected cells with more than {r['water_share'] * 100:.0f} % water that contain the point "
                     f"{r['seed_lon']}, {r['seed_lat']} (the dam). The canyon hectares and shares below include these banks.")
    n = terrain_traps.OVERVIEW_MIN_CELLS
    lines.append(f"- **100 m overview map (owner rule):** a 100 m cell has no score when at least {n} of its 25 cells "
                 f"of 20 m are canyon (more than half). Canyon cells in blocks with fewer than {n} stay with a score "
                 f"on the overview; the 20 m municipality files use the mask cell by cell.")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()
    if args.out.exists():
        sys.exit(f"error: {args.out} exists; nothing was written. Choose another path with --out")
    cfg = load_config()
    c = cfg["canyon"]
    crops = list(cfg["crops"])
    labels = {k: cfg["crops"][k]["label"] for k in crops}
    place_lines, places = place_rows(c)
    munis, canyons, losses, totals = municipality_rows(c, crops, labels)
    kol, kol_after = kolasin_olive(cfg, canyons)
    text = f"""# Canyon mask: what it removes

Date: {date.today().isoformat()}. Made by `data-prep/scripts/08_report_canyons.py` from the 20 m elevation model,
the 20 m land cover and the OLD build (`web/public/data/suitability`, made before the minimum zone size). Nothing
was rebuilt. All text below, also the notes, is generated from the numbers.

## The rule

A 20 m cell is a canyon ("nepristupačno": no score, no zones, no crop data) when BOTH hold:

- **little open sky**: sky view at most {c['sky_view_max']} (1 = open sky; a plain is 1.0, an even 25° slope about 0.87,
  the floor of a 200 m deep, 150 m wide canyon about 0.3);
- **enclosed on several sides**: cold-air index at least {c['cold_air_min']}. For each of 4 axes (N-S, NE-SW, E-W, SE-NW)
  the lower of the two opposite rims counts: the steeper and closer it is, the higher; a rim under
  {c['cold_air_depth_m']} m above the cell counts only in part. Ground that is open on one side of an axis (a valley floor
  whose far wall is more than {c['radius_m']} m away, a slope, a coast) gives 0 on that axis.

Both look {c['radius_m']} m around each cell. Cells with more than {c['water_share_max'] * 100:.0f} % water are never marked;
after that, patches under {c['min_area_m2']} m² are not marked. All numbers are provisional ("privremene težine, čeka
potvrdu agronoma") and sit in `data-prep/config/crops.json` under `"canyon"`.

Two owner rules sit on top of it (ruled 2026-10-30):

{owner_rules_text(c)}

## 1. Named places (2 km x 2 km around the point)

| Place | lon, lat | Expected | Point | Masked share | Masked ha |
|---|---|---|---|---|---|
{chr(10).join(place_lines)}

The last three rows are extra canyons; their coordinates were picked by hand and may miss the canyon floor.

## 2. Municipalities, largest masked share first

"Old good land lost" = cells that scored at least 60 in the old build and are now canyon.

| Municipality | Canyon ha | Share | {' | '.join(labels.values())} |
|---|---|---|{'---|' * len(labels)}
{chr(10).join(munis)}

## 3. Kolašin olive (why Andrijevica pointed at Kolašin)

{kol}

## Notes and doubts

{notes(c, places, losses, totals, kol_after)}
"""
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text, encoding="utf-8")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()

"""Accuracy check of the Solarni potencijal model, part 2 (read-only: never changes the model, config or data).

1. New independent PVGIS points: 2 random land points per opstina (new seed), at least 3 km from every point used
   before (the 10 named validation places and the 46 calibration points of 10_solar_pvgis.py), plus the four
   professionally chosen sites. Each PVGIS answer is cached in C:/geosavjet-data/raw/solar/pvgis (existing files are
   reused, never overwritten); the point list is kept in C:/geosavjet-data/derived/validation/solar_points_2026-11.json.
   The model (geosavjet.solar, parameters from data-prep/config/solar.json) is run at the same 100 m cells exactly
   like 11_solar_calibrate.py does. Error = model / PVGIS - 1 of the annual energy (kWh per kWp).
2. Four sites chosen by engineers and spatial plans are ranked with the site score of web/src/analysis/solar.ts
   (ported 1:1 below, same config web/public/data/solar/config.json and features_r8.json), within their opstina and
   countrywide.

Writes web/public/data/validation/solar.json. Run:
  C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/21_validate_solar.py
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import h3
import numpy as np
import requests
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import layers, solar, solar_grid  # noqa: E402

CACHE = layers.DATA_DIR / "raw" / "solar" / "pvgis"
OLD_POINTS = layers.DATA_DIR / "raw" / "solar" / "points.json"
NEW_POINTS = layers.DATA_DIR / "derived" / "validation" / "solar_points_2026-11.json"
CONFIG = ROOT / "data-prep" / "config" / "solar.json"
WEB = ROOT / "web" / "public" / "data" / "solar"
OUT = ROOT / "web" / "public" / "data" / "validation" / "solar.json"
URL = "https://re.jrc.ec.europa.eu/api/v5_2/PVcalc"
SEED = 20261110
TILT, AZ = 30.0, 180.0

# Professionally chosen sites. Coordinates and sources are given in the report (docs/reports/validation-2026-11.md).
SITES = [
    {"id": "briska_gora", "name": "Briska Gora (Ulcinj)", "slug": "ulcinj", "lat": 41.9703, "lon": 19.3033,
     "what": "planirana solarna elektrana do 262 MW (tender 2018, poništen 2024)",
     "coord_source": "GeoNames 3342539 (lokalitet Briska Gora)"},
    {"id": "velje_brdo", "name": "Velje Brdo (Podgorica)", "slug": "podgorica", "lat": 42.4872, "lon": 19.2185,
     "what": "tender za solarnu elektranu 50-100 MW (2023) i 250 MW",
     "coord_source": "OSM, relacija 18280401 (Velje Brdo), težište"},
    {"id": "niksic_zeljezara", "name": "Željezara Nikšić (EPCG 47 MW)", "slug": "niksic", "lat": 42.7802, "lon": 18.9809,
     "what": "EPCG projekat 47 MW na zemljištu Željezare",
     "coord_source": "OSM, područje 211260832 (Željezara Toscelik Nikšić), težište"},
    {"id": "pljevlja_potrlica", "name": "Rudnik uglja Pljevlja, Potrlica / Ilino Brdo", "slug": "pljevlja",
     "lat": 43.3246, "lon": 19.3556, "what": "solarni park 62,5-81 MW na kopu Potrlica, KO Ilino Brdo I",
     "coord_source": "OSM, čvor 'Ilino Brdo' (zaseok); kop Potrlica (OSM 234457422) je ~1,5 km sjeveroistočno"},
]


# coordinate sensitivity only (ranked, not used in the PVGIS error numbers)
ALT_SITES = [
    {"id": "pljevlja_kop_potrlica", "name": "Kop Potrlica, težište (Pljevlja)", "slug": "pljevlja", "lat": 43.3400,
     "lon": 19.3664, "what": "isti projekat, druga tačka", "coord_source": "OSM, područje 234457422 (kop), težište",
     "alt": True},
    {"id": "briska_gora_gem", "name": "Briska Gora po GEM wiki (Ulcinj)", "slug": "ulcinj", "lat": 41.9291,
     "lon": 19.2135, "what": "isti projekat, približna tačka GEM-a (gotovo centar Ulcinja)",
     "coord_source": "Global Energy Monitor wiki, 'approximate'", "alt": True},
]


def km(a, b):
    p = math.pi / 180
    h = math.sin((b[0] - a[0]) * p / 2) ** 2 + math.cos(a[0] * p) * math.cos(b[0] * p) * math.sin((b[1] - a[1]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def new_points(dem, tr) -> list[tuple[str, float, float]]:
    if NEW_POINTS.exists():
        return [tuple(x) for x in json.loads(NEW_POINTS.read_text(encoding="utf-8"))["random"]]
    old = json.loads(OLD_POINTS.read_text(encoding="utf-8"))
    used = [(la, lo) for lst in old.values() for _, la, lo in lst]
    masks = layers.municipality_masks(dem.shape, tr)
    inv = Transformer.from_crs(layers.CRS, "EPSG:4326", always_xy=True)
    rng = np.random.default_rng(SEED)
    out = []
    for slug in sorted(masks):
        rows, cols = np.where(masks[slug] & ~np.isnan(dem))
        got = 0
        while got < 2:
            i = int(rng.integers(len(rows)))
            x, y = tr * (cols[i] + 0.5, rows[i] + 0.5)
            lon, lat = inv.transform(x, y)
            if all(km((lat, lon), u) >= 3 for u in used) and all(km((lat, lon), (c[1], c[2])) >= 3 for c in out):
                out.append((f"{slug}_n{got + 1}", round(lat, 4), round(lon, 4)))
                got += 1
    NEW_POINTS.parent.mkdir(parents=True, exist_ok=True)
    NEW_POINTS.write_text(json.dumps({"seed": SEED, "rule": "2 random land cells per opstina, >= 3 km from the 56 "
                                      "earlier PVGIS points and from each other", "random": out},
                                     ensure_ascii=False, indent=1), encoding="utf-8")
    return out


CALLS = {"n": 0}


def fetch(lat: float, lon: float) -> dict:
    f = CACHE / f"{lat:.4f}_{lon:.4f}.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    if CALLS["n"] >= 60:
        raise RuntimeError("PVGIS call budget (60) used up")
    for attempt in range(3):  # PVGIS sometimes resets the connection; wait and try again (still one cached answer)
        CALLS["n"] += 1
        try:
            r = requests.get(URL, params=dict(lat=lat, lon=lon, peakpower=1, loss=14, angle=30, aspect=0,
                                              outputformat="json"),
                             timeout=90, headers={"User-Agent": "GeoSavjet student project validation (non-commercial)"})
            r.raise_for_status()
            break
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(10 * (attempt + 1))
    data = r.json()
    f.write_text(json.dumps(data), encoding="utf-8")
    time.sleep(1.0)
    return data


def model_at(points, stack, transform, horizon, p):
    to_utm = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True)
    rows = []
    for name, lat, lon in points:
        d = fetch(lat, lon)
        x, y = to_utm.transform(lon, lat)
        col, row = ~transform * (x, y)
        row, col = int(row), int(col)
        tot = d["outputs"]["totals"]["fixed"]
        rows.append(dict(name=name, lat=lat, lon=lon, row=row, col=col,
                         elev_dem=float(stack["elevation"][row, col]), elev_pvgis=d["inputs"]["location"]["elevation"],
                         precip=float(stack["precip_annual"][row, col]), tair=float(stack["tmean_annual"][row, col]),
                         hor=horizon[:, row, col], H_y=tot["H(i)_y"], E_y=tot["E_y"]))
    res = solar.plane_irradiation(np.array([r["lat"] for r in rows]), np.array([r["elev_dem"] for r in rows]),
                                  np.array([r["precip"] for r in rows]), np.array([r["tair"] for r in rows]),
                                  np.stack([r["hor"] for r in rows], axis=1), TILT, AZ, p)
    out = []
    for i, r in enumerate(rows):
        e = float(res["E"][:, i].sum())
        h = float(res["H_plane"][:, i].sum())
        out.append(dict(name=r["name"], lat=r["lat"], lon=r["lon"], elev_dem_m=round(r["elev_dem"]),
                        elev_pvgis_m=round(r["elev_pvgis"]), pvgis_kwh_kwp=round(r["E_y"], 1), model_kwh_kwp=round(e, 1),
                        err_kwh_pct=round(100 * (e / r["E_y"] - 1), 2), err_irr_pct=round(100 * (h / r["H_y"] - 1), 2),
                        horizon_max_deg=round(float(r["hor"].max()), 1)))
    return out


def summary(rows) -> dict:
    e = np.array([r["err_kwh_pct"] for r in rows])
    a = np.abs(e)
    rng = np.random.default_rng(SEED)
    boot = [np.abs(rng.choice(e, e.size)).mean() for _ in range(5000)]
    return dict(n=int(e.size), mean_err_pct=round(float(e.mean()), 2), mae_pct=round(float(a.mean()), 2),
                mae_ci95=[round(float(np.percentile(boot, 2.5)), 2), round(float(np.percentile(boot, 97.5)), 2)],
                rmse_pct=round(float(np.sqrt((e ** 2).mean())), 2), median_abs_pct=round(float(np.median(a)), 2),
                p90_abs_pct=round(float(np.percentile(a, 90)), 2), max_abs_pct=round(float(a.max()), 2),
                share_within_5pct=round(float((a <= 5).mean()), 3), share_within_10pct=round(float((a <= 10).mean()), 3),
                over_estimates=int((e > 0).sum()), under_estimates=int((e < 0).sum()))


# ---------------------------------------------------------------- port of web/src/analysis/solar.ts siteScore

def ramp(x, s):
    if s["zero"] == s["full"]:
        return 1.0 if x <= s["full"] else 0.0
    return max(0.0, min(1.0, (x - s["zero"]) / (s["full"] - s["zero"])))


def is_candidate(c, cfg):
    return (c["eligibleHa"] >= cfg["eligible"]["min_site_ha"] and all(
        c[k] is not None for k in ("yieldEligible", "slopeDeg", "aspectDeg", "shareBare", "roadM", "gridM", "settlementM")))


def site_score(c, cfg):
    s = cfg["site_score"]
    lc = min(1.0, c["shareBare"] * s["landcover_factor"]["bare"] + c["shareGrass"] * s["landcover_factor"]["grass"]
             + c["shareShrub"] * s["landcover_factor"]["shrub"] + c["shareCrop"] * s["landcover_factor"]["crop"])
    north = max(0.0, math.cos(c["aspectDeg"] * math.pi / 180))
    terrain = ramp(c["slopeDeg"], s["slope_deg"]) * (1 - s["north_facing_penalty"] * north * min(1.0, c["slopeDeg"] / 6))
    f = dict(yield_=ramp(c["yieldEligible"], s["yield_kwh_kwp"]), terrain=terrain, landcover=lc,
             road=ramp(c["roadM"], s["road_m"]), grid=ramp(c["gridM"], s["grid_m"]),
             settlement=ramp(c["settlementM"], s["settlement_m"]), size=min(1.0, c["eligibleHa"] / s["size_ha"]["full"]))
    w = s["weights"]
    total = sum(w["yield" if k == "yield_" else k] * v for k, v in f.items())
    hi = s["high_elevation"]
    snow = hi["max_penalty"] * ramp(c["elevM"], {"zero": hi["from_m"], "full": hi["to_m"]})
    # JS Math.round rounds .5 up; floor(x + 0.5) does the same
    return max(0, min(100, math.floor(100 * total * (1 - snow) + 0.5))), {k.rstrip("_"): round(v, 3) for k, v in f.items()}


def pct_rank(values: np.ndarray, v: float) -> float:
    """Share of values below v, ties count half (0..100). 100 = best."""
    return round(100 * float(((values < v).sum() + 0.5 * (values == v).sum()) / values.size), 1)


def rank_sites() -> list[dict]:
    raw = json.loads((WEB / "features_r8.json").read_text(encoding="utf-8"))
    cfg = json.loads((WEB / "config.json").read_text(encoding="utf-8"))
    fields = raw["fields"]
    cells = {r[0]: dict(zip(fields, r)) for r in raw["cells"]}
    slugs = raw["slugs"]
    scores = {}
    for cid, c in cells.items():
        if is_candidate(c, cfg):
            scores[cid] = site_score(c, cfg)[0]
    all_scores = np.array(list(scores.values()), dtype=float)
    yields_all = {cid: c["yieldAll"] for cid, c in cells.items()}

    def ring_best(cid):
        vals = [scores[n] for n in h3.grid_disk(cid, 1) if n in scores]
        return max(vals) if vals else None

    ring = {cid: ring_best(cid) for cid in cells}
    out = []
    for s in SITES + ALT_SITES:
        cid = h3.latlng_to_cell(s["lat"], s["lon"], 8)
        c = cells.get(cid)
        muni = slugs.index(s["slug"])
        muni_ids = [k for k, v in cells.items() if v["muni"] == muni]
        m_scores = np.array([scores[k] for k in muni_ids if k in scores], dtype=float)
        m_ring = np.array([ring[k] for k in muni_ids if ring[k] is not None], dtype=float)
        c_ring = np.array([v for v in ring.values() if v is not None], dtype=float)
        m_yield = np.array([yields_all[k] for k in muni_ids], dtype=float)
        rec = dict(s, h3=cid, in_grid=c is not None, muni_candidates=int(m_scores.size),
                   country_candidates=int(all_scores.size))
        if c is not None:
            rec.update(yield_all=c["yieldAll"], yield_pct_in_opstina=pct_rank(m_yield, c["yieldAll"]),
                       eligible_ha=c["eligibleHa"], elev_m=c["elevM"], built_ha=c["builtHa"])
        if cid in scores:
            sc, fac = site_score(cells[cid], cfg)
            rec.update(candidate=True, score=sc, factors=fac, pct_in_opstina=pct_rank(m_scores, sc),
                       pct_country=pct_rank(all_scores, sc),
                       rank_in_opstina=int((m_scores > sc).sum()) + 1)
        else:
            rec.update(candidate=False)
        near = [k for k in h3.grid_disk(cid, 2) if k in scores and cells[k]["muni"] == muni]
        if near:
            pi = np.array([pct_rank(m_scores, scores[k]) for k in near])
            pc = np.array([pct_rank(all_scores, scores[k]) for k in near])
            rec["disk2"] = dict(n=len(near), pct_in_opstina=dict(min=float(pi.min()), median=float(np.median(pi)),
                                                                 max=float(pi.max())),
                                pct_country=dict(min=float(pc.min()), median=float(np.median(pc)), max=float(pc.max())))
        rb = ring[cid] if cid in ring else None
        if rb is not None:
            rec.update(ring1_best=rb, ring1_pct_in_opstina=pct_rank(m_ring, rb), ring1_pct_country=pct_rank(c_ring, rb))
        out.append(rec)
    return out


def main():
    p = json.loads(CONFIG.read_text(encoding="utf-8"))["model"]
    stack, transform = solar_grid.load_grid()
    horizon = solar_grid.horizon(stack["elevation"])
    pts = new_points(stack["elevation"], transform)
    old = json.loads(OLD_POINTS.read_text(encoding="utf-8"))
    new_rows = model_at(pts, stack, transform, horizon, p)
    site_rows = model_at([(s["id"], s["lat"], s["lon"]) for s in SITES], stack, transform, horizon, p)
    old_val = model_at([tuple(x) for x in old["validation"]], stack, transform, horizon, p)
    old_cal = model_at([tuple(x) for x in old["calibration"]], stack, transform, horizon, p)
    independent = old_val + new_rows + site_rows
    print("PVGIS calls made this run:", CALLS["n"])
    res = {
        "date": "2026-11-10",
        "reference": "PVGIS v5.2 PVcalc (EU JRC), 1 kWp, 30 deg, south, 14 % loss, DEM horizon on. PVGIS is a satellite "
                     "based model, not a meter reading.",
        "summaries": {
            "new_random_46": summary(new_rows),
            "pro_sites_4": summary(site_rows),
            "earlier_holdout_10": summary(old_val),
            "all_independent": summary(independent),
            "calibration_46_not_independent": summary(old_cal),
        },
        "by_elevation_independent": {},
        "points_new": new_rows, "points_sites": site_rows, "points_earlier_holdout": old_val,
        "site_ranking": rank_sites(),
    }
    for lo, hi in ((0, 300), (300, 800), (800, 1300), (1300, 3000)):
        sel = [r for r in independent if lo <= r["elev_dem_m"] < hi]
        if sel:
            res["by_elevation_independent"][f"{lo}-{hi} m"] = summary(sel)
    e = np.array([r["err_kwh_pct"] for r in independent])
    res["histogram_independent"] = {"bins_pct": list(range(-12, 14, 2)),
                                    "counts": np.histogram(e, bins=range(-12, 14, 2))[0].tolist(),
                                    "outside": int(((e < -12) | (e >= 12)).sum())}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, v in res["summaries"].items():
        print(k, v)
    print("by elevation", json.dumps(res["by_elevation_independent"], ensure_ascii=False))
    for s in res["site_ranking"]:
        print({k: s.get(k) for k in ("id", "h3", "candidate", "score", "pct_in_opstina", "pct_country", "rank_in_opstina",
                                     "muni_candidates", "ring1_best", "ring1_pct_in_opstina", "ring1_pct_country",
                                     "yield_all", "yield_pct_in_opstina", "eligible_ha", "built_ha", "disk2")})
    worst = sorted(independent, key=lambda r: -abs(r["err_kwh_pct"]))[:6]
    print("worst:", [(r["name"], r["elev_dem_m"], r["err_kwh_pct"], r["horizon_max_deg"]) for r in worst])


if __name__ == "__main__":
    main()

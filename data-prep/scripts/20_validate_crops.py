"""Accuracy check of the crop suitability model against existing plantations mapped in OpenStreetMap.

Read-only: it never changes the scoring code, the config or the published grids. It writes
  C:/geosavjet-data/derived/validation/plantations.gpkg   (the OSM polygons used, cached; reused when present)
  web/public/data/validation/crops.json                   (compact numbers for a later page)
and prints a plain summary. The written report is docs/reports/validation-2026-11.md.

Method (see the report for the plain-language version):
  * Plantations: OSM landuse=vineyard and landuse=orchard areas from the Geofabrik extract (pyosmium, closed ways
    and multipolygon relations). Crop assignment: vineyard -> vinova_loza; orchard with trees=olive_trees or
    produce/crop=olive -> maslina; trees=apple_trees or produce=apple -> jabuka; citrus is skipped (no profile);
    untyped orchards -> "voce_sjever" (best of jabuka, sljiva, kruska, dunja) in the northern opstine and
    "voce_jug" (best of maslina, breskva) on the coast and in the central opstine.
  * Scores: every opstina that holds plantations is scored again at 20 m with the SAME code as the published build
    (geosavjet.scoring.score_cells) in two versions:
      full      = the published model (land cover and NDVI included);
      terrain   = climate and terrain only: land cover set to neutral (no cap, no built-up exclusion), NDVI weight 0.
    The terrain model cannot "see" that a plantation is already there, so it is the honest test of the crop ranges.
  * Evaluation domain (same for both models): inside the opstina, not canyon (published canyon.bin.gz), not built-up
    or water (WorldCover share > 0.15 or OSM urban area). Background = up to BG_PER_MUNI random cells of that domain
    per opstina, never inside any plantation polygon.
  * Numbers per group: share of plantation area in "pogodno" (>= 60) and "manje pogodno" (40-59) vs the same share
    of background land in the same opstine (lift = ratio); AUC = chance that a plantation cell scores higher than a
    random background cell OF THE SAME OPSTINA (ties count half). Both per polygon (each polygon one vote, so
    Plantaze does not decide the result) and per hectare. 95 % intervals: bootstrap over polygons (2000 draws).

Run: C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/20_validate_crops.py
"""
from __future__ import annotations

import gzip
import json
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

import geopandas as gpd  # noqa: E402
from pyproj import Transformer  # noqa: E402
from rasterio.features import rasterize  # noqa: E402
import rasterio  # noqa: E402

from geosavjet import layers  # noqa: E402
from geosavjet.config import load_config  # noqa: E402
from geosavjet.scoring import hard_mask, score_cells  # noqa: E402

PBF = layers.DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
CACHE = layers.DATA_DIR / "derived" / "validation" / "plantations.gpkg"
PUBLISHED = ROOT / "web" / "public" / "data" / "suitability"
OUT_JSON = ROOT / "web" / "public" / "data" / "validation" / "crops.json"

import os  # noqa: E402

# the published-grid check compares the OLD model with the published all.bin.gz; it only holds before the
# rebuild of 2026-11-10 (set GEOSAVJET_CHECK_PUBLISHED=0 after it, when the published grids use the new model)
CHECK_PUBLISHED = os.environ.get("GEOSAVJET_CHECK_PUBLISHED", "1") != "0"
GOOD, WEAK = 60.0, 40.0
# score bands shown in the app (web/src/explain/templates.ts scoreBand), lower edges
BANDS = [("vrlo dobro", 85.0, 101.0), ("dobro", 70.0, 85.0), ("srednje", 55.0, 70.0), ("slabo", 0.0, 55.0)]
BG_PER_MUNI = 40_000
N_BOOT = 2000
MIN_POLYGONS_FOR_CI = 5  # a bootstrap over fewer polygons only resamples the same few values (jabuka has 1)
SEED = 20261110

COAST = {"bar", "budva", "herceg_novi", "kotor", "tivat", "ulcinj"}
CENTRAL = {"podgorica", "danilovgrad", "niksic", "cetinje", "tuzi", "zeta"}
NORTH_FRUIT = ["jabuka", "sljiva", "kruska", "dunja"]
SOUTH_FRUIT = ["maslina", "breskva"]
CROPS = ["vinova_loza", "maslina", "jabuka", "sljiva", "kruska", "dunja", "breskva"]

# group id -> (Bosnian label, crops whose best score is used)
GROUPS = {
    "vinova_loza": ("Vinogradi (vinova loza)", ["vinova_loza"]),
    "maslina": ("Maslinjaci (maslina)", ["maslina"]),
    "voce_sjever": ("Voćnjaci bez oznake, sjever (najbolja od jabuke, šljive, kruške, dunje)", NORTH_FRUIT),
    "voce_jug": ("Voćnjaci bez oznake, primorje i centar (najbolja od masline i breskve)", SOUTH_FRUIT),
    "jabuka": ("Voćnjak jabuke", ["jabuka"]),
}


def region_of(slug: str) -> str:
    return "primorje" if slug in COAST else ("centar" if slug in CENTRAL else "sjever")


# ---------------------------------------------------------------- plantations from OSM

def extract_plantations() -> gpd.GeoDataFrame:
    """OSM vineyards and orchards (closed ways and multipolygon relations) in EPSG:32634. Cached in CACHE."""
    if CACHE.exists():
        return gpd.read_file(CACHE)
    import osmium
    from shapely import wkb

    fab = osmium.geom.WKBFactory()
    rows = []

    class H(osmium.SimpleHandler):
        def area(self, a):
            lu = a.tags.get("landuse")
            if lu not in ("vineyard", "orchard"):
                return
            try:
                g = wkb.loads(fab.create_multipolygon(a), hex=True)
            except Exception:  # broken ring in OSM: skip, counted below
                rows.append(dict(osm=f"{'w' if a.from_way() else 'r'}{a.orig_id()}", landuse=lu, trees="", produce="",
                                 broken=1, geometry=None))
                return
            rows.append(dict(osm=f"{'w' if a.from_way() else 'r'}{a.orig_id()}", landuse=lu,
                             trees=a.tags.get("trees", ""), produce=";".join(
                                 x for x in (a.tags.get("produce", ""), a.tags.get("crop", "")) if x),
                             broken=0, geometry=g))

    H().apply_file(str(PBF), locations=True)
    df = gpd.GeoDataFrame(rows, geometry="geometry", crs=4326)
    print(f"OSM: {len(df)} areas, {int(df.broken.sum())} broken (skipped)")
    df = df[df.broken == 0].to_crs(layers.CRS).reset_index(drop=True)
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    df.to_file(CACHE, driver="GPKG")
    return df


def assign(df: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    borders = layers._borders()[["slug", "geometry"]]
    cent = df.copy()
    cent["geometry"] = df.geometry.representative_point()
    joined = gpd.sjoin(cent, borders, how="left", predicate="within")
    df = df.copy()
    df["slug"] = joined["slug"].values
    df["ha"] = df.geometry.area / 1e4

    def group(r):
        t = f"{r.trees};{r.produce}".lower()
        if r.landuse == "vineyard":
            return "vinova_loza"
        if "olive" in t:
            return "maslina"
        if "lemon" in t or "mandarin" in t or "orange" in t or "citrus" in t:
            return "skip_citrus"
        if "apple" in t:
            return "jabuka"
        if r.trees or r.produce:
            if r.trees in ("row",):  # trees=row is not a species
                pass
            else:
                return "skip_other"
        if not isinstance(r.slug, str):
            return "skip_outside"
        return "voce_sjever" if region_of(r.slug) == "sjever" else "voce_jug"

    df["group"] = df.apply(group, axis=1)
    df["region"] = df["slug"].map(lambda s: region_of(s) if isinstance(s, str) else "")
    return df


# ---------------------------------------------------------------- scoring per opstina

def published_canyon(slug: str, shape) -> np.ndarray:
    raw = np.frombuffer(gzip.decompress((PUBLISHED / slug / "canyon.bin.gz").read_bytes()), dtype="uint8")
    return raw.reshape(shape) == 1


def published_all(slug: str, shape) -> np.ndarray:
    """Published scores of the validated CROPS, in CROPS order (all.bin.gz also holds the FAO ECOCROP crops)."""
    order = json.loads((PUBLISHED / slug / "all.json").read_text(encoding="utf-8"))["crops"]
    raw = np.frombuffer(gzip.decompress((PUBLISHED / slug / "all.bin.gz").read_bytes()), dtype="uint8")
    return raw.reshape(*shape, len(order))[..., [order.index(c) for c in CROPS]]


def terrain_stack(stack: dict) -> dict:
    """Same layers with land cover made neutral: every cell counts as cropland, nothing built, no OSM urban mask."""
    t = {k: v for k, v in stack.items() if k != "urban"}
    t["share_crop"] = np.ones_like(stack["share_crop"])
    for k in ("share_tree", "share_built", "share_water"):
        t[k] = np.zeros_like(stack[k])
    return t


def score_muni(slug: str, polys: gpd.GeoDataFrame, all_plant: gpd.GeoDataFrame, cfg: dict, rng) -> dict:
    window, transform, mask = layers.municipality_window(slug, 20)
    shape = mask.shape
    stack, _ = layers.load_stack(20, window=window, with_climate=True, era5=True)
    canyon = published_canyon(slug, shape)
    excluded = hard_mask(stack)  # built-up, water, OSM urban, snow, wetland (superset of the old _excluded mask)
    domain = mask & ~canyon & ~excluded & ~np.isnan(stack["elevation"])
    farmland = np.isin(stack["class"], (30, 40))  # WorldCover grassland or cropland dominant

    # polygon labels: value = row index in `polys` + 1; any plantation (all groups) for the background mask
    labels = rasterize(((g, i + 1) for i, g in zip(polys.index, polys.geometry)), out_shape=shape,
                       transform=transform, fill=0, dtype="int32")
    anyp = rasterize(((g, 1) for g in all_plant.geometry), out_shape=shape, transform=transform, fill=0,
                     dtype="uint8", all_touched=True).astype(bool)
    inv = ~transform
    for i, g in zip(polys.index, polys.geometry):  # polygons smaller than a cell: take the cell of their inner point
        if not (labels == i + 1).any():
            p = g.representative_point()
            c, r = inv * (p.x, p.y)
            r, c = int(r), int(c)
            if 0 <= r < shape[0] and 0 <= c < shape[1] and labels[r, c] == 0:
                labels[r, c] = i + 1

    plant_idx = np.nonzero((labels > 0) & mask)
    bg_cand = np.flatnonzero((domain & ~anyp).ravel())
    bg_idx = np.unravel_index(rng.choice(bg_cand, size=min(BG_PER_MUNI, bg_cand.size), replace=False), shape)

    tstack = terrain_stack(stack)
    w_terrain = dict(cfg["weights"], ndvi=0.0)
    # ablation (2026-11-18): the same without frost, chill, gdd and soil, so the new 1991-2020 normals and the
    # new factors can be told apart
    w_base = dict(w_terrain, frost=0.0, chill=0.0, gdd=0.0, soil=0.0)
    out = {"plant": {"poly": labels[plant_idx] - 1, "domain": domain[plant_idx], "canyon": canyon[plant_idx],
                     "excluded": excluded[plant_idx], "farmland": farmland[plant_idx],
                     "elev": stack["elevation"][plant_idx], "slope": stack["slope"][plant_idx]},
           "bg": {"farmland": farmland[bg_idx], "elev": stack["elevation"][bg_idx]},
           "old": {}, "full": {}, "terrain": {}, "terrain_base": {}, "factors": {}, "domain_cells": int(domain.sum())}
    pub = published_all(slug, shape) if CHECK_PUBLISHED else None
    diffs = []
    for ci, crop in enumerate(CROPS):
        # old model (land cover in the cap, until 2026-11-10)
        s, f_old = score_cells(stack, cfg["crops"][crop], cfg["weights"], landcover_cap=True)
        s[~mask] = np.nan
        s[canyon] = np.nan
        out["old"][crop] = (s[plant_idx], s[bg_idx])
        lc_old = f_old["landcover"][plant_idx].astype("float32")
        del s, f_old
        # new model (decision 2026-11-10): land cover out of the cap, hard mask only
        s, f = score_cells(stack, cfg["crops"][crop], cfg["weights"])
        s[~mask] = np.nan
        s[canyon] = np.nan
        out["full"][crop] = (s[plant_idx], s[bg_idx])
        if pub is not None:  # the published grids are built with this model since 2026-11-10
            pv = pub[..., ci][plant_idx].astype("float32")
            ok = pv != 255
            diffs.append(np.abs(np.rint(s[plant_idx][ok]) - pv[ok]))
        out["factors"][crop] = {k: f[k][plant_idx].astype("float32") for k in
                                ("elevation", "slope", "cold", "warmth", "ndvi", "precip", "humidity",
                                 "frost", "chill", "gdd", "soil")}
        out["factors"][crop]["landcover_old"] = lc_old
        del s, f
        s, _ = score_cells(tstack, cfg["crops"][crop], w_terrain)
        s[~mask] = np.nan
        s[canyon] = np.nan
        out["terrain"][crop] = (s[plant_idx], s[bg_idx])
        s, _ = score_cells(tstack, cfg["crops"][crop], w_base)
        s[~mask] = np.nan
        s[canyon] = np.nan
        out["terrain_base"][crop] = (s[plant_idx], s[bg_idx])
        del s
    d = np.concatenate(diffs) if diffs else np.array([0])
    out["check_published"] = {"cells": int(d.size), "max_abs_diff": float(d.max()) if d.size else 0.0,
                              "share_within_1": float((d <= 1).mean()) if d.size else 1.0}
    out["transform"] = transform
    return out


# ---------------------------------------------------------------- statistics

def frac_below(bg_sorted: np.ndarray, s: np.ndarray) -> np.ndarray:
    """P(bg < s) + 0.5 P(bg == s) for each value of s (bg_sorted ascending, no NaN)."""
    lo = np.searchsorted(bg_sorted, s, side="left")
    hi = np.searchsorted(bg_sorted, s, side="right")
    return (lo + 0.5 * (hi - lo)) / bg_sorted.size


def group_stats(cells: dict, polys: gpd.GeoDataFrame, model: str, rng, farm_only_bg: bool = False) -> dict | None:
    """cells: per slug {score_plant, poly, bg_score, bg_farm}. Returns lift and AUC with bootstrap CI."""
    per_poly = []  # (poly id, n cells, auc part, share good, share weak, bg good, bg weak)
    for slug, c in cells.items():
        bg = c["bg"]
        if farm_only_bg:
            bg = bg[c["bg_farm"]]
        bg = np.sort(bg[~np.isnan(bg)])
        if bg.size < 100:
            continue
        bg_good = float((bg >= GOOD).mean())
        bg_weak = float(((bg >= WEAK) & (bg < GOOD)).mean())
        sp, pid = c["plant"], c["poly"]
        keep = ~np.isnan(sp)
        sp, pid = sp[keep], pid[keep]
        fb = frac_below(bg, sp)
        for p in np.unique(pid):
            m = pid == p
            per_poly.append((int(p), int(m.sum()), float(fb[m].mean()), float((sp[m] >= GOOD).mean()),
                             float(((sp[m] >= WEAK) & (sp[m] < GOOD)).mean()), bg_good, bg_weak))
    if not per_poly:
        return None
    a = np.array(per_poly, dtype="float64")
    n, auc, g, wk, bgg, bgw = a[:, 1], a[:, 2], a[:, 3], a[:, 4], a[:, 5], a[:, 6]

    def stats(idx):
        w_area = n[idx]
        return dict(
            auc_poly=auc[idx].mean(), auc_area=np.average(auc[idx], weights=w_area),
            good_poly=g[idx].mean(), good_area=np.average(g[idx], weights=w_area),
            weak_area=np.average(wk[idx], weights=w_area),
            bg_good_poly=bgg[idx].mean(), bg_good_area=np.average(bgg[idx], weights=w_area),
            bg_weak_area=np.average(bgw[idx], weights=w_area))

    base = stats(np.arange(len(a)))
    base["lift_poly"] = base["good_poly"] / base["bg_good_poly"] if base["bg_good_poly"] > 0 else None
    base["lift_area"] = base["good_area"] / base["bg_good_area"] if base["bg_good_area"] > 0 else None
    boots = {k: [] for k in ("auc_poly", "auc_area", "good_area", "lift_poly", "lift_area")}
    for _ in range(N_BOOT):
        idx = rng.integers(0, len(a), len(a))
        s = stats(idx)
        boots["auc_poly"].append(s["auc_poly"])
        boots["auc_area"].append(s["auc_area"])
        boots["good_area"].append(s["good_area"])
        boots["lift_poly"].append(s["good_poly"] / s["bg_good_poly"] if s["bg_good_poly"] > 0 else np.nan)
        boots["lift_area"].append(s["good_area"] / s["bg_good_area"] if s["bg_good_area"] > 0 else np.nan)
    ci = {k: [round(float(np.nanpercentile(v, 2.5)), 3), round(float(np.nanpercentile(v, 97.5)), 3)]
          for k, v in boots.items()}
    if len(a) < MIN_POLYGONS_FOR_CI:
        ci = {k: None for k in boots}
    r = {k: (round(float(v), 3) if v is not None else None) for k, v in base.items()}
    r["ci95"] = ci
    r["n_polygons"] = len(a)
    r["n_cells"] = int(n.sum())
    r["ha_scored"] = round(float(n.sum()) * 0.04, 1)
    # one-sided bootstrap p-value that AUC (per polygon) is not above chance
    r["p_auc_poly_le_05"] = round(float(np.mean(np.array(boots["auc_poly"]) <= 0.5)), 4)         if len(a) >= MIN_POLYGONS_FOR_CI else None
    if len(a) < MIN_POLYGONS_FOR_CI:
        r["ci_note"] = f"{len(a)} poligon(a), premalo za interval (najmanje {MIN_POLYGONS_FOR_CI})"
    return r


def main() -> None:
    t0 = time.time()
    cfg = load_config()
    rng = np.random.default_rng(SEED)
    df = assign(extract_plantations())
    print("assignment:", df.groupby("group").agg(n=("ha", "size"), ha=("ha", "sum")).round(1).to_dict("index"))
    used = df[df.group.isin(GROUPS) & df.slug.notna()].reset_index(drop=True)
    slugs = sorted(used.slug.unique())
    print("opstine:", slugs)

    # per slug results, keyed by row index of `used`
    plant_rows = []  # per cell: slug, poly, domain, ... and scores
    per_slug = {}
    checks = {}
    to_ll = Transformer.from_crs(layers.CRS, "EPSG:4326", always_xy=True)
    for slug in slugs:
        polys = used[used.slug == slug]
        res = score_muni(slug, polys, df, cfg, rng)
        per_slug[slug] = res
        checks[slug] = res["check_published"]
        print(f"{slug:14s} polys={len(polys):4d} plant cells={res['plant']['poly'].size:7d} "
              f"published check {res['check_published']}  {time.time() - t0:.0f} s", flush=True)

    def gscore(res, model, crops, part):
        k = 0 if part == "plant" else 1
        return np.nanmax(np.stack([res[model][c][k] for c in crops]), axis=0) if len(crops) > 1 \
            else res[model][crops[0]][k]

    results = {"groups": {}, "meta": {}}
    for gid, (label, crops) in GROUPS.items():
        gp = used[used.group == gid]
        if gp.empty:
            continue
        entry = {"label": label, "crops": crops, "polygons_osm": int(len(gp)), "ha_osm": round(float(gp.ha.sum()), 1),
                 "by_region": {}, "models": {}}
        for model in ("old", "full", "terrain", "terrain_base"):
            for scope in ["all", "primorje", "centar", "sjever"]:
                cells = {}
                for slug in sorted(gp.slug.unique()):
                    if scope != "all" and region_of(slug) != scope:
                        continue
                    res = per_slug[slug]
                    ids = set(gp[gp.slug == slug].index)
                    sel = np.isin(res["plant"]["poly"], list(ids)) & res["plant"]["domain"]
                    sp = gscore(res, model, crops, "plant")[sel]
                    cells[slug] = {"plant": sp, "poly": res["plant"]["poly"][sel],
                                   "bg": gscore(res, model, crops, "bg"), "bg_farm": res["bg"]["farmland"]}
                if not cells:
                    continue
                st = group_stats(cells, used, model, rng)
                st_farm = group_stats(cells, used, model, rng, farm_only_bg=True)
                if st is None:
                    continue
                st["vs_farmland"] = {k: st_farm[k] for k in ("auc_poly", "auc_area", "bg_good_area", "lift_area", "ci95")} \
                    if st_farm else None
                entry["models"].setdefault(model, {})[scope] = st
        # share of plantation cells vs all candidate cells (background) per app score band, published model
        pl, bgs = [], []
        for slug in sorted(gp.slug.unique()):
            res = per_slug[slug]
            sel = np.isin(res["plant"]["poly"], list(gp[gp.slug == slug].index)) & res["plant"]["domain"]
            pl.append(gscore(res, "full", crops, "plant")[sel])
            bgs.append(gscore(res, "full", crops, "bg"))
        pl, bgs = np.concatenate(pl), np.concatenate(bgs)
        pl, bgs = pl[~np.isnan(pl)], bgs[~np.isnan(bgs)]
        entry["bands"] = {"n_plant_cells": int(pl.size), "n_polygons": int(len(gp)), "bands": {
            name: {"plant_share": round(float(((pl >= lo) & (pl < hi)).mean()), 3),
                   "bg_share": round(float(((bgs >= lo) & (bgs < hi)).mean()), 3)} for name, lo, hi in BANDS}}
        # cells lost to the evaluation mask (built-up / water / canyon), same for both models
        lost = {"canyon": 0, "excluded": 0, "total": 0}
        for slug in gp.slug.unique():
            res = per_slug[slug]
            sel = np.isin(res["plant"]["poly"], list(gp[gp.slug == slug].index))
            lost["total"] += int(sel.sum())
            lost["canyon"] += int((sel & res["plant"]["canyon"]).sum())
            lost["excluded"] += int((sel & res["plant"]["excluded"] & ~res["plant"]["canyon"]).sum())
        entry["cells_outside_domain"] = lost
        # false negatives: polygons (>= 0.5 ha) whose mean full score is under 40
        fns = []
        for p in gp.index:
            slug = gp.at[p, "slug"]
            res = per_slug[slug]
            m = (res["plant"]["poly"] == p) & res["plant"]["domain"]
            if m.sum() == 0:
                continue
            full = gscore(res, "full", crops, "plant")[m]
            terr = gscore(res, "terrain", crops, "plant")[m]
            mf = float(np.nanmean(full)) if np.isfinite(full).any() else np.nan
            if not (mf < WEAK) or gp.at[p, "ha"] < 0.5:
                continue
            # factors of the crop that scores best there (full model)
            best = crops[int(np.nanargmax([np.nanmean(res["full"][c][0][m]) for c in crops]))] if len(crops) > 1 \
                else crops[0]
            fac = {k: round(float(np.nanmean(v[m])), 2) for k, v in res["factors"][best].items()}
            caps = {k: fac[k] for k in ("elevation", "slope", "cold", "warmth")}
            pt = gp.at[p, "geometry"].representative_point()
            lon, lat = to_ll.transform(pt.x, pt.y)
            fns.append(dict(osm=gp.at[p, "osm"], opstina=slug, ha=round(float(gp.at[p, "ha"]), 2),
                            lat=round(lat, 5), lon=round(lon, 5), crop=best,
                            score_full=round(mf, 1), score_terrain=round(float(np.nanmean(terr)), 1),
                            elev_m=round(float(np.nanmean(res["plant"]["elev"][m]))),
                            slope_deg=round(float(np.nanmean(res["plant"]["slope"][m])), 1),
                            limiting=min(caps, key=caps.get), factors=fac))
        fns.sort(key=lambda r: -r["ha"])
        entry["false_negatives_n"] = len(fns)
        entry["false_negatives_top"] = fns[:8]
        results["groups"][gid] = entry

    # negative check on the published 100 m overview: high land (> 1500 m) must not be "pogodno" for olive or peach
    with rasterio.open(layers.RASTER_DIR / "terrain.tif") as src:
        elev = src.read(list(src.descriptions).index("elevation") + 1).astype("float32")
    meta = json.loads((PUBLISHED / "overview" / "meta.json").read_text(encoding="utf-8"))
    neg = {}
    for crop in ("maslina", "breskva", "vinova_loza"):
        g = np.frombuffer(gzip.decompress((PUBLISHED / "overview" / f"{crop}.bin.gz").read_bytes()), dtype="uint8")
        g = g.reshape(meta["height"], meta["width"])
        high = (elev > 1500) & (g != 255)
        neg[crop] = {"cells_over_1500m": int(high.sum()), "share_pogodno": round(float((g[high] >= 60).mean()), 4),
                     "share_manje_pogodno": round(float(((g[high] >= 40) & (g[high] < 60)).mean()), 4)}
    results["negative_check_over_1500m"] = neg
    results["meta"] = {
        "date": "2026-11-18",
        "osm_extract": str(PBF.name),
        "osm_counts": df.groupby(["landuse", "group"]).agg(n=("ha", "size"), ha=("ha", "sum")).round(1)
        .reset_index().to_dict("records"),
        "regions": {"primorje": sorted(COAST), "centar": sorted(CENTRAL), "sjever": "sve ostale opštine"},
        "thresholds": {"pogodno": GOOD, "manje_pogodno": [WEAK, GOOD]},
        "background_per_opstina": BG_PER_MUNI, "bootstrap": N_BOOT, "seed": SEED,
        "models": {"old": "stari model do 2026-11-10 (zemljišni pokrivač u ograničenju, drveće 0,35)",
                   "full": "novi model od 2026-11-10 (pokrivač izvan ograničenja, samo tvrda maska: izgrađeno, voda, snijeg, močvara; NDVI uključen)",
                   "terrain": "samo klima i teren (bez zemljišnog pokrivača i NDVI-ja)",
                   "terrain_base": "kao terrain, ali bez kasnog mraza, zimskog hlađenja, toplotne sume i zemljišta (provjera samo novih normala 1991-2020)"},
        "climate": "ERA5-Land 1991-2020 (do 2026-11-18: WorldClim 1960-1990)",
        "published_grid_check": checks,
        "seconds": round(time.time() - t0),
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", OUT_JSON)
    for gid, e in results["groups"].items():
        for model, scopes in e["models"].items():
            a = scopes.get("all")
            if a:
                print(f"{gid:12s} {model:8s} n={a['n_polygons']:4d} AUCpoly={a['auc_poly']} {a['ci95']['auc_poly']} "
                      f"AUCarea={a['auc_area']} good={a['good_area']} bg={a['bg_good_area']} lift={a['lift_area']}")
    for gid, e in results["groups"].items():
        print(gid, "bands", e["bands"]["n_polygons"], "polys", e["bands"]["n_plant_cells"], "cells", e["bands"]["bands"])
    print("negative check", neg)


if __name__ == "__main__":
    main()

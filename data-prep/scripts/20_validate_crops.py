"""Accuracy check of the crop suitability model against existing plantations mapped in OpenStreetMap.

Model v2 only (plan 2026-12-06 Task B7): FAO rating per criterion, square-root index and FAO classes
(geosavjet.scoring.score_cells_v2 and fao_class); the old weighted model and its comparison are gone.

Read-only: it never changes the scoring code, the config or the built grids. It writes
  C:/geosavjet-data/derived/validation/plantations.gpkg   (the OSM polygons used, cached; reused when present)
  web/public/data/validation/crops-v2.json                (compact numbers; the v1 crops.json of the 2026-11
                                                           report was removed with v1, backup in
                                                           C:/geosavjet-data/derived/v1-extras-final)
and prints a plain summary. The v1 report is docs/reports/validation-2026-11.md.

Method (see the report for the plain-language version):
  * Plantations: OSM landuse=vineyard and landuse=orchard areas from the Geofabrik extract (pyosmium, closed ways
    and multipolygon relations). Crop assignment: vineyard -> vinova_loza; orchard with trees=olive_trees or
    produce/crop=olive -> maslina; trees=apple_trees or produce=apple -> jabuka; citrus is skipped (no profile);
    untyped orchards -> "voce_sjever" (best of jabuka, sljiva, kruska, dunja) in the northern opstine and
    "voce_jug" (best of maslina, breskva) on the coast and in the central opstine.
  * Scores: every opstina that holds plantations is scored again at 20 m with the SAME code as the build
    (geosavjet.scoring.score_cells_v2, model "full"). Land cover is not in the v2 index (only the forest cap of the
    crops that carry one), so there is no separate terrain-only model any more.
  * Evaluation domain: inside the opstina, not canyon (canyon.bin.gz of the build in SUIT), not hard-masked
    (WorldCover built-up or water share > 0.15, OSM urban area, snow, wetland) and not removed by mask v2
    (mask_reason > 0). Background = up to BG_PER_MUNI random cells of that domain per opstina, never inside any
    plantation polygon. Plantation cells outside the domain are counted per cause (cells_outside_domain).
  * Numbers per group: share of plantation area in "pogodno" (FAO class S1 or S2, worst factor included) and "manje
    pogodno" (S3) vs the same share of background land in the same opstine (lift = ratio); AUC on the index = chance
    that a plantation cell scores higher than a random background cell OF THE SAME OPSTINA (ties count half). Both
    per polygon (each polygon one vote, so Plantaze does not decide the result) and per hectare. 95 % intervals:
    bootstrap over polygons (2000 draws).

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
from geosavjet.scoring import hard_mask, fao_class, score_cells_v2  # noqa: E402
from geosavjet.zones import CODE_NAMES  # noqa: E402

PBF = layers.DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
CACHE = layers.DATA_DIR / "derived" / "validation" / "plantations.gpkg"
import os  # noqa: E402

# the served v2 build; GEOSAVJET_SUIT names another (e.g. a fresh 03_build_suitability.py output in suitability-v2)
SUIT = Path(os.environ.get("GEOSAVJET_SUIT", ROOT / "web" / "public" / "data" / "suitability"))
OUT_JSON = ROOT / "web" / "public" / "data" / "validation" / "crops-v2.json"

# the built-grid check compares the scores computed here with all.bin.gz of SUIT (they match when SUIT was built
# from the same config and rasters); GEOSAVJET_CHECK_PUBLISHED=0 skips it
CHECK_PUBLISHED = os.environ.get("GEOSAVJET_CHECK_PUBLISHED", "1") != "0"
# FAO classes (scoring.fao_class): 1 S1, 2 S2, 3 S3, 4 N; "pogodno" = S1 or S2, "manje pogodno" = S3
CLASSES = [("S1", 1), ("S2", 2), ("S3", 3), ("N", 4)]
S2_EDGE, S3_EDGE = 50.0, 25.0  # index edges (scoring.CLASS_INDEX_EDGES), used where no class grid exists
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
    raw = np.frombuffer(gzip.decompress((SUIT / slug / "canyon.bin.gz").read_bytes()), dtype="uint8")
    return raw.reshape(shape) == 1


def published_all(slug: str, shape) -> np.ndarray:
    """Built scores of the validated CROPS, in CROPS order (all.bin.gz also holds the other crops)."""
    order = json.loads((SUIT / slug / "all.json").read_text(encoding="utf-8"))["crops"]
    raw = np.frombuffer(gzip.decompress((SUIT / slug / "all.bin.gz").read_bytes()), dtype="uint8")
    return raw.reshape(*shape, len(order))[..., [order.index(c) for c in CROPS]]


def as_float_class(classes: np.ndarray) -> np.ndarray:
    """fao_class grid (0 = no data) as float with NaN for no data, so classes combine like scores (nanmin)."""
    return np.where(classes == 0, np.nan, classes.astype("float32"))


def score_muni(slug: str, polys: gpd.GeoDataFrame, all_plant: gpd.GeoDataFrame, cfg: dict, rng) -> dict:
    window, transform, mask = layers.municipality_window(slug, 20)
    shape = mask.shape
    stack, _ = layers.load_stack(20, window=window, with_ndvi=False, with_climate=True, era5=True)
    canyon = published_canyon(slug, shape)
    excluded = hard_mask(stack)  # built-up, water, OSM urban, snow, wetland
    masked_v2 = stack["mask_reason"] > 0  # mask v2 (town land, buildings, roads, national parks, ...)
    domain = mask & ~canyon & ~excluded & ~masked_v2 & ~np.isnan(stack["elevation"])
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

    out = {"plant": {"poly": labels[plant_idx] - 1, "domain": domain[plant_idx], "canyon": canyon[plant_idx],
                     "excluded": excluded[plant_idx], "masked_v2": masked_v2[plant_idx],
                     "reason": stack["mask_reason"][plant_idx], "farmland": farmland[plant_idx],
                     "elev": stack["elevation"][plant_idx], "slope": stack["slope"][plant_idx]},
           "bg": {"farmland": farmland[bg_idx], "elev": stack["elevation"][bg_idx]},
           "full": {}, "cls": {}, "ratings": {}, "limiting": {}, "domain_cells": int(domain.sum())}
    pub = published_all(slug, shape) if CHECK_PUBLISHED else None
    diffs = []
    for ci, crop in enumerate(CROPS):
        s, ratings, limiting = score_cells_v2(stack, cfg["crops"][crop], crop_id=crop)
        s[~mask] = np.nan
        s[canyon] = np.nan
        if slug in cfg["crops"][crop].get("exclude_municipalities", []):
            s[mask & ~np.isnan(s)] = 0.0
        cls = as_float_class(fao_class(s, ratings))
        out["full"][crop] = (s[plant_idx], s[bg_idx])
        out["cls"][crop] = (cls[plant_idx], cls[bg_idx])
        if pub is not None:  # the built grids of SUIT use this model
            pv = pub[..., ci][plant_idx].astype("float32")
            ok = pv != 255
            diffs.append(np.abs(np.rint(s[plant_idx][ok]) - pv[ok]))
        out["ratings"][crop] = {k: v[plant_idx].astype("float32") for k, v in ratings.items()}
        out["limiting"][crop] = limiting[plant_idx]
        del s, ratings, limiting, cls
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


def group_stats(cells: dict, polys: gpd.GeoDataFrame, rng, farm_only_bg: bool = False) -> dict | None:
    """cells: per slug {plant, plant_cls, poly, bg, bg_cls, bg_farm} (index and FAO class per cell). Returns lift
    (share of S1/S2) and AUC (on the index) with bootstrap CI."""
    per_poly = []  # (poly id, n cells, auc part, share good, share weak, bg good, bg weak)
    for slug, c in cells.items():
        bg, bgc = c["bg"], c["bg_cls"]
        if farm_only_bg:
            bg, bgc = bg[c["bg_farm"]], bgc[c["bg_farm"]]
        known = ~np.isnan(bg) & ~np.isnan(bgc)
        bg, bgc = bg[known], bgc[known]
        order = np.argsort(bg)
        bg, bgc = bg[order], bgc[order]
        if bg.size < 100:
            continue
        bg_good = float((bgc <= 2).mean())
        bg_weak = float((bgc == 3).mean())
        sp, spc, pid = c["plant"], c["plant_cls"], c["poly"]
        keep = ~np.isnan(sp) & ~np.isnan(spc)
        sp, spc, pid = sp[keep], spc[keep], pid[keep]
        fb = frac_below(bg, sp)
        for p in np.unique(pid):
            m = pid == p
            per_poly.append((int(p), int(m.sum()), float(fb[m].mean()), float((spc[m] <= 2).mean()),
                             float((spc[m] == 3).mean()), bg_good, bg_weak))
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
        """Best of the group's crops per cell: highest index ("full"), best (lowest) FAO class ("cls")."""
        k = 0 if part == "plant" else 1
        best = np.nanmin if model == "cls" else np.nanmax
        with np.errstate(all="ignore"):
            return best(np.stack([res[model][c][k] for c in crops]), axis=0) if len(crops) > 1 \
                else res[model][crops[0]][k]

    results = {"groups": {}, "meta": {}}
    for gid, (label, crops) in GROUPS.items():
        gp = used[used.group == gid]
        if gp.empty:
            continue
        entry = {"label": label, "crops": crops, "polygons_osm": int(len(gp)), "ha_osm": round(float(gp.ha.sum()), 1),
                 "by_region": {}, "models": {}}
        for model in ("full",):
            for scope in ["all", "primorje", "centar", "sjever"]:
                cells = {}
                for slug in sorted(gp.slug.unique()):
                    if scope != "all" and region_of(slug) != scope:
                        continue
                    res = per_slug[slug]
                    ids = set(gp[gp.slug == slug].index)
                    sel = np.isin(res["plant"]["poly"], list(ids)) & res["plant"]["domain"]
                    sp = gscore(res, model, crops, "plant")[sel]
                    cells[slug] = {"plant": sp, "plant_cls": gscore(res, "cls", crops, "plant")[sel],
                                   "poly": res["plant"]["poly"][sel], "bg": gscore(res, model, crops, "bg"),
                                   "bg_cls": gscore(res, "cls", crops, "bg"), "bg_farm": res["bg"]["farmland"]}
                if not cells:
                    continue
                st = group_stats(cells, used, rng)
                st_farm = group_stats(cells, used, rng, farm_only_bg=True)
                if st is None:
                    continue
                st["vs_farmland"] = {k: st_farm[k] for k in ("auc_poly", "auc_area", "bg_good_area", "lift_area", "ci95")} \
                    if st_farm else None
                entry["models"].setdefault(model, {})[scope] = st
        # share of plantation cells vs all candidate cells (background) per FAO class
        pl, bgs = [], []
        for slug in sorted(gp.slug.unique()):
            res = per_slug[slug]
            sel = np.isin(res["plant"]["poly"], list(gp[gp.slug == slug].index)) & res["plant"]["domain"]
            pl.append(gscore(res, "cls", crops, "plant")[sel])
            bgs.append(gscore(res, "cls", crops, "bg"))
        pl, bgs = np.concatenate(pl), np.concatenate(bgs)
        pl, bgs = pl[~np.isnan(pl)], bgs[~np.isnan(bgs)]
        entry["classes"] = {"n_plant_cells": int(pl.size), "n_polygons": int(len(gp)), "classes": {
            name: {"plant_share": round(float((pl == code).mean()), 3) if pl.size else None,
                   "bg_share": round(float((bgs == code).mean()), 3) if bgs.size else None} for name, code in CLASSES}}
        # plantation cells outside the evaluation domain, by cause (canyon first, then hard mask, then mask v2)
        lost = {"canyon": 0, "excluded": 0, "mask_v2": 0, "mask_v2_by_reason": {}, "total": 0}
        for slug in gp.slug.unique():
            res = per_slug[slug]
            sel = np.isin(res["plant"]["poly"], list(gp[gp.slug == slug].index))
            pc = res["plant"]
            lost["total"] += int(sel.sum())
            lost["canyon"] += int((sel & pc["canyon"]).sum())
            lost["excluded"] += int((sel & pc["excluded"] & ~pc["canyon"]).sum())
            v2 = sel & pc["masked_v2"] & ~pc["excluded"] & ~pc["canyon"]
            lost["mask_v2"] += int(v2.sum())
            for code, n in zip(*np.unique(pc["reason"][v2], return_counts=True)):
                lost["mask_v2_by_reason"][str(int(code))] = lost["mask_v2_by_reason"].get(str(int(code)), 0) + int(n)
        entry["cells_outside_domain"] = lost
        # false negatives: polygons (>= 0.5 ha) whose mean index is under the S2 edge (50)
        fns = []
        for p in gp.index:
            slug = gp.at[p, "slug"]
            res = per_slug[slug]
            m = (res["plant"]["poly"] == p) & res["plant"]["domain"]
            if m.sum() == 0:
                continue
            full = gscore(res, "full", crops, "plant")[m]
            mf = float(np.nanmean(full)) if np.isfinite(full).any() else np.nan
            if not (mf < S2_EDGE) or gp.at[p, "ha"] < 0.5:
                continue
            # ratings and limiting factor of the crop that scores best there
            with np.errstate(all="ignore"):
                best = crops[int(np.nanargmax([np.nanmean(res["full"][c][0][m]) for c in crops]))] \
                    if len(crops) > 1 else crops[0]
                fac = {k: (round(float(np.nanmean(v[m])), 1) if np.isfinite(v[m]).any() else None)
                       for k, v in res["ratings"][best].items()}
            codes = np.bincount(res["limiting"][best][m].astype(np.int64), minlength=1)
            codes[0] = 0
            pt = gp.at[p, "geometry"].representative_point()
            lon, lat = to_ll.transform(pt.x, pt.y)
            fns.append(dict(osm=gp.at[p, "osm"], opstina=slug, ha=round(float(gp.at[p, "ha"]), 2),
                            lat=round(lat, 5), lon=round(lon, 5), crop=best, score_full=round(mf, 1),
                            elev_m=round(float(np.nanmean(res["plant"]["elev"][m]))),
                            slope_deg=round(float(np.nanmean(res["plant"]["slope"][m])), 1),
                            limiting=CODE_NAMES.get(int(codes.argmax())) if codes.any() else None, ratings=fac))
        fns.sort(key=lambda r: -r["ha"])
        entry["false_negatives_n"] = len(fns)
        entry["false_negatives_top"] = fns[:8]
        results["groups"][gid] = entry

    # negative check on the built 100 m overview: high land (> 1500 m) must not reach the S2 index (>= 50) for olive
    # or peach (the overview has scores only, no class file, so this uses the index)
    with rasterio.open(layers.RASTER_DIR / "terrain.tif") as src:
        elev = src.read(list(src.descriptions).index("elevation") + 1).astype("float32")
    meta = json.loads((SUIT / "overview" / "meta.json").read_text(encoding="utf-8"))
    neg = {}
    for crop in ("maslina", "breskva", "vinova_loza"):
        g = np.frombuffer(gzip.decompress((SUIT / "overview" / f"{crop}.bin.gz").read_bytes()), dtype="uint8")
        g = g.reshape(meta["height"], meta["width"])
        high = (elev > 1500) & (g != 255)
        neg[crop] = {"cells_over_1500m": int(high.sum()),
                     "share_index_s2_or_better": round(float((g[high] >= S2_EDGE).mean()), 4) if high.any() else None,
                     "share_index_s3": round(float(((g[high] >= S3_EDGE) & (g[high] < S2_EDGE)).mean()), 4)
                     if high.any() else None}
    results["negative_check_over_1500m"] = neg
    results["meta"] = {
        "date": time.strftime("%Y-%m-%d"),
        "model": "v2 (FAO ocjena po kriterijumu, indeks kvadratnog korijena, klase S1-N; plan 2026-12-06)",
        "suitability_folder": str(SUIT),
        "osm_extract": str(PBF.name),
        "osm_counts": df.groupby(["landuse", "group"]).agg(n=("ha", "size"), ha=("ha", "sum")).round(1)
        .reset_index().to_dict("records"),
        "regions": {"primorje": sorted(COAST), "centar": sorted(CENTRAL), "sjever": "sve ostale opštine"},
        "classes": {"pogodno": ["S1", "S2"], "manje_pogodno": ["S3"], "index_edges": [75, 50, 25]},
        "background_per_opstina": BG_PER_MUNI, "bootstrap": N_BOOT, "seed": SEED,
        "models": {"full": "model v2: FAO ocjena po kriterijumu i indeks kvadratnog korijena; maska v2, tvrda maska i kanjoni bez indeksa"},
        "climate": "CHELSA 1981-2010 (osnova), ERA5-Land 1991-2020 (mraz, hlađenje)",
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
        print(gid, "classes", e["classes"]["n_polygons"], "polys", e["classes"]["n_plant_cells"], "cells",
              e["classes"]["classes"], "outside domain", e["cells_outside_domain"])
    print("negative check", neg)


if __name__ == "__main__":
    main()

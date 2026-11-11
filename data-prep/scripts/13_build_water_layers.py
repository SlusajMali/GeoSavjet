"""Build the small browser layers for the Voda page (water layers at municipality level).

Reads:  OSM extract (C:/geosavjet-data/raw/osm), HydroRIVERS (raw/water/hydrorivers zip),
        JRC Global Surface Water occurrence (raw/water/gsw, exported from Earth Engine by this script),
        web/public/data/boundaries.json (25 municipalities), web/public/data/water/lakes.json.
Writes: web/public/data/water/{bodies,wetlands,rivers,streams,hydro}.json (compact GeoJSON, each property
        `m` is the municipality slug the piece lies in), occurrence.png + occurrence.json (image bounds),
        index.json (per-municipality counts, named rivers, lake -> municipality), sources.json.
Usage:  python 13_build_water_layers.py [osm|hydro|gsw|index]   (no argument = everything)
Nothing here is scored. OSM is volunteer-drawn, HydroRIVERS discharge is a model, JRC is Landsat history.
"""
import json
import os
import sys
import warnings
import zipfile
from pathlib import Path

import geopandas as gpd
import numpy as np
import osmium
import shapely.wkb as wkb
from dotenv import load_dotenv
from shapely.geometry import box, shape
from shapely.ops import unary_union

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
OUT = ROOT / "web" / "public" / "data" / "water"
RAW = DATA / "raw" / "water"
UTM = "EPSG:32634"
BBOX = (18.40, 41.82, 20.45, 43.60)


def rnd(c, nd=5):
    return [rnd(x, nd) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], nd), round(c[1], nd)]


def feat(geom, props, nd=5):
    g = geom.__geo_interface__
    props = {k: v for k, v in props.items() if v is not None and v == v}
    return {"type": "Feature", "properties": props, "geometry": {"type": g["type"], "coordinates": rnd(g["coordinates"], nd)}}


def write(name, feats):
    p = OUT / name
    p.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  {name}: {len(feats)} features, {p.stat().st_size / 1e6:.2f} MB")


def munis():
    b = json.loads((ROOT / "web" / "public" / "data" / "boundaries.json").read_text(encoding="utf-8"))
    g = gpd.GeoDataFrame(
        [{"slug": f["properties"]["slug"], "name": f["properties"]["name"], "geometry": shape(f["geometry"])} for f in b["features"]],
        crs=4326,
    )
    return g


def split_by_muni(gdf, M, simplify_m, nd=5):
    """Clip lines/polygons to municipalities in UTM (each piece gets `m`), simplify, back to WGS84."""
    gu = gdf.to_crs(UTM)
    mu = M.to_crs(UTM)[["slug", "geometry"]].rename(columns={"slug": "m"})
    out = gpd.overlay(gu, mu, how="intersection", keep_geom_type=True)
    out["geometry"] = out.geometry.simplify(simplify_m, preserve_topology=True)
    out = out[~out.geometry.is_empty]
    return out.to_crs(4326)


# ---------------------------------------------------------------- OSM
def read_osm():
    wf = osmium.geom.WKBFactory()
    fp = osmium.FileProcessor(
        str(DATA / "raw" / "osm" / "montenegro-latest.osm.pbf"),
        osmium.osm.NODE | osmium.osm.WAY | osmium.osm.AREA,
    ).with_areas()
    lines, bodies, wet = [], [], []
    for o in fp:
        t = o.tags
        if o.is_area():
            nat, wat = t.get("natural"), t.get("water")
            if nat == "water" or t.get("landuse") == "reservoir":
                if wat in ("wastewater", "stream_pool"):
                    continue
                if t.get("landuse") == "reservoir" or wat == "reservoir":
                    k = "akumulacija"
                elif wat == "basin":
                    k = "bazen"
                elif wat == "lake":
                    k = "jezero"
                elif wat in ("pond", "fishpond"):
                    k = "bara"
                elif wat in ("river", "stream", "canal"):
                    k = "rijeka"
                else:
                    k = "ostalo"
                try:
                    bodies.append({"n": t.get("name"), "k": k, "geometry": wkb.loads(wf.create_multipolygon(o), hex=True)})
                except Exception:  # noqa: BLE001
                    pass
            elif nat == "wetland":
                try:
                    wet.append({"n": t.get("name"), "w": t.get("wetland"), "geometry": wkb.loads(wf.create_multipolygon(o), hex=True)})
                except Exception:  # noqa: BLE001
                    pass
        else:
            w = t.get("waterway")
            if w in ("river", "canal", "stream", "drystream"):
                try:
                    lines.append({"n": t.get("name") or t.get("name:sr-Latn") or t.get("name:sr"), "t": w, "geometry": wkb.loads(wf.create_linestring(o), hex=True)})
                except Exception:  # noqa: BLE001
                    pass
    return lines, bodies, wet


def build_osm(M):
    print("OSM ...")
    lines, bodies, wet = read_osm()
    L = gpd.GeoDataFrame(lines, crs=4326)
    B = gpd.GeoDataFrame(bodies, crs=4326)
    W = gpd.GeoDataFrame(wet, crs=4326)
    mon = json.loads((OUT / "lakes.json").read_text(encoding="utf-8"))
    mon_geo = unary_union([shape(l["geometry"]) for l in mon["lakes"]])

    # water bodies: drop the 10 monitored lakes (own layer), tiny ponds without a name
    B = B.to_crs(UTM)
    B["a"] = B.geometry.area / 1e6
    mon_u = gpd.GeoSeries([mon_geo], crs=4326).to_crs(UTM).iloc[0].buffer(30)
    B = B[~B.geometry.apply(lambda g: g.is_valid and g.intersection(mon_u).area > 0.4 * g.area)]
    B = B[(B.a >= 0.004) | B.n.notna()]
    B = B.to_crs(4326)
    Bc = split_by_muni(B, M, 12)
    Bc["a"] = Bc.geometry.to_crs(UTM).area / 1e6
    Bc = Bc[Bc.a > 0.0015]
    # small unnamed "reservoirs" are mostly salt pans and tanks (Solana Ulcinj), not storage lakes
    Bc.loc[(Bc.k == "akumulacija") & Bc.n.isna() & (Bc.a < 0.1), "k"] = "bazen"
    write("bodies.json", [feat(r.geometry, {k: v for k, v in {"n": r.n, "k": r.k, "a": round(r.a, 3), "m": r.m}.items() if v is not None}) for r in Bc.itertuples()])

    W = W.to_crs(UTM)
    W = W[W.geometry.area / 1e6 >= 0.004].to_crs(4326)
    Wc = split_by_muni(W, M, 20)
    Wc["a"] = Wc.geometry.to_crs(UTM).area / 1e6
    Wc = Wc[Wc.a > 0.002]
    write("wetlands.json", [feat(r.geometry, {k: v for k, v in {"n": r.n, "w": r.w, "a": round(r.a, 3), "m": r.m}.items() if v is not None}, 4) for r in Wc.itertuples()])

    Lr = L[L.t.isin(["river", "canal"])]
    Ls = L[L.t.isin(["stream", "drystream"])]
    Lrc = split_by_muni(Lr, M, 8)
    Lsc = split_by_muni(Ls, M, 12)
    write("rivers.json", [feat(r.geometry, {k: v for k, v in {"n": r.n, "m": r.m, "t": "c" if r.t == "canal" else "r"}.items() if v is not None}, 5) for r in Lrc.itertuples()])
    write("streams.json", [feat(r.geometry, {k: v for k, v in {"n": r.n, "m": r.m}.items() if v is not None}, 4) for r in Lsc.itertuples()])
    return Lrc, Lsc, Bc, Wc


# ---------------------------------------------------------------- HydroRIVERS
def build_hydro(M):
    print("HydroRIVERS ...")
    z = RAW / "hydrorivers" / "HydroRIVERS_v10_eu_shp.zip"
    with zipfile.ZipFile(z) as zf:
        zf.extractall(RAW / "hydrorivers" / "x")
    shp = next((RAW / "hydrorivers" / "x").rglob("*.shp"))
    g = gpd.read_file(shp, bbox=BBOX)
    g = g[g.DIS_AV_CMS >= 0.3]
    gc = split_by_muni(g[["ORD_STRA", "DIS_AV_CMS", "geometry"]], M, 30)
    write("hydro.json", [feat(r.geometry, {"q": round(float(r.DIS_AV_CMS), 2), "o": int(r.ORD_STRA), "m": r.m}, 4) for r in gc.itertuples()])


# ---------------------------------------------------------------- JRC occurrence
def build_gsw(M):
    print("JRC GSW occurrence (Earth Engine) ...")
    import ee
    import requests
    import rasterio
    from rasterio import features
    from rasterio.transform import from_origin
    from PIL import Image

    ee.Initialize(project=os.environ["EE_PROJECT"])
    px = 0.0006
    w, s, e, n = BBOX
    nx, ny = round((e - w) / px), round((n - s) / px)
    img = ee.Image("JRC/GSW1_4/GlobalSurfaceWater").select("occurrence").unmask(0).toUint8()
    url = img.getDownloadURL({"region": ee.Geometry.Rectangle([w, s, e, n], geodesic=False), "crs": "EPSG:4326", "dimensions": [nx, ny], "format": "GEO_TIFF"})
    tif = RAW / "gsw" / "occurrence.tif"
    tif.write_bytes(requests.get(url, timeout=600).content)
    with rasterio.open(tif) as ds:
        occ = ds.read(1)
        tr = ds.transform
    country = unary_union(list(M.geometry))
    mask = features.rasterize([(country, 1)], out_shape=occ.shape, transform=tr, fill=0, dtype="uint8").astype(bool)
    occ = np.where(mask, occ, 0)
    # blue ramp that stays visible on midnight black: rare water dim and dark, permanent water bright cyan-white
    stops = [(0, (11, 24, 34)), (25, (14, 70, 120)), (60, (2, 120, 190)), (85, (60, 190, 235)), (100, (190, 240, 255))]
    xs = [a for a, _ in stops]
    rgb = np.stack([np.interp(occ, xs, [c[i] for _, c in stops]) for i in range(3)], axis=-1).astype("uint8")
    alpha = np.where(occ > 0, np.clip(70 + occ * 1.8, 0, 255), 0).astype("uint8")
    Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(OUT / "occurrence.png", optimize=True)
    (OUT / "occurrence.json").write_text(json.dumps({"bounds": [w, n - ny * px, w + nx * px, n], "px_deg": px, "ramp": stops}), encoding="utf-8")
    print(f"  occurrence.png {(OUT / 'occurrence.png').stat().st_size / 1e6:.2f} MB, {int((occ > 0).sum())} water pixels")


# ---------------------------------------------------------------- index
def build_index(M, Lrc=None, Lsc=None, Bc=None, Wc=None):
    print("index ...")
    if Lrc is None:
        rd = lambda n: gpd.read_file(OUT / n)  # noqa: E731
        Lrc, Lsc, Bc, Wc = rd("rivers.json"), rd("streams.json"), rd("bodies.json"), rd("wetlands.json")
    mon = json.loads((OUT / "lakes.json").read_text(encoding="utf-8"))
    Mu = M.to_crs(UTM)
    per = {}
    for slug in M.slug:
        per[slug] = {"rivers_km": 0.0, "streams_km": 0.0, "bodies": 0, "reservoirs": 0, "wetlands_km2": 0.0, "lakes": []}
    for r in Lrc.to_crs(UTM).itertuples():
        per[r.m]["rivers_km"] += r.geometry.length / 1000
    for r in Lsc.to_crs(UTM).itertuples():
        per[r.m]["streams_km"] += r.geometry.length / 1000
    for r in Bc.itertuples():
        per[r.m]["bodies"] += 1
        per[r.m]["reservoirs"] += 1 if getattr(r, "k", None) == "akumulacija" else 0
    for r in Wc.to_crs(UTM).itertuples():
        per[r.m]["wetlands_km2"] += r.geometry.area / 1e6
    lake_m = {}
    for lk in mon["lakes"]:
        g = gpd.GeoSeries([shape(lk["geometry"])], crs=4326).to_crs(UTM).iloc[0]
        hits = [(row.slug, g.intersection(row.geometry).area / g.area) for row in Mu.itertuples() if g.intersects(row.geometry)]
        if sum(h[1] for h in hits) < 0.5:
            # OSM municipality polygons stop at the shore (Skadarsko jezero is mostly outside all of them),
            # so share the lake by the municipalities that touch its 1 km shore ring
            ring = g.buffer(1000).difference(g)
            hits = [(row.slug, ring.intersection(row.geometry).area / ring.area) for row in Mu.itertuples() if ring.intersects(row.geometry)]
            hits = [h for h in hits if h[1] > 0.03]
        else:
            hits = [h for h in hits if h[1] > 0.02]
        hits.sort(key=lambda h: -h[1])
        lake_m[lk["id"]] = [h[0] for h in hits]
        for s_, _ in hits:
            per[s_]["lakes"].append(lk["id"])
    for v in per.values():
        for k in ("rivers_km", "streams_km", "wetlands_km2"):
            v[k] = round(v[k], 1)
    # every named river and stream: bbox, length, municipalities (t = "r" river or canal, "s" stream)
    names = {}
    for kind, src in (("r", Lrc), ("s", Lsc)):
        su = src.to_crs(UTM)
        for r, ru in zip(src.itertuples(), su.itertuples()):
            if not isinstance(getattr(r, "n", None), str):
                continue
            d = names.setdefault((r.n, kind), {"len": 0.0, "bb": [999, 999, -999, -999], "m": {}})
            d["len"] += ru.geometry.length / 1000
            bx = r.geometry.bounds
            d["bb"] = [min(d["bb"][0], bx[0]), min(d["bb"][1], bx[1]), max(d["bb"][2], bx[2]), max(d["bb"][3], bx[3])]
            d["m"][r.m] = d["m"].get(r.m, 0) + ru.geometry.length
    rivers = sorted(
        ({"n": n, "t": k, "km": round(d["len"], 1), "bb": [round(x, 4) for x in d["bb"]], "m": [m for m, _ in sorted(d["m"].items(), key=lambda kv: -kv[1])]}
         for (n, k), d in names.items() if d["len"] >= (0.5 if k == "r" else 1.5)),
        key=lambda d: -d["km"],
    )
    # a stream that also exists as a river of the same name is listed once, as the river
    seen = {x["n"] for x in rivers if x["t"] == "r"}
    rivers = [x for x in rivers if x["t"] == "r" or x["n"] not in seen]
    idx = {"municipalities": per, "lakeMunicipalities": lake_m, "rivers": rivers}
    (OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  index.json: {len(rivers)} named rivers (all named ones kept)")


def write_sources():
    src = {
        "generated": "2026-11-02",
        "note": "Satellitski i volonterski slojevi, bez laboratorijskih mjerenja. Granice opština: OpenStreetMap (ODbL 1.0).",
        "layers": [
            {"file": "lakes.json + series/*.json", "what": "10 praćenih jezera, mjesečni Sentinel-2 pokazatelji 2019 do 2026", "kind": "stvarni podaci (satelitski pokazatelji)", "source": "Copernicus Sentinel-2 L2A preko Google Earth Engine, oblačna maska CloudScore+; oblik obale: OpenStreetMap", "licence": "Sentinel: Copernicus slobodan i otvoren pristup; OSM: ODbL 1.0"},
            {"file": "bodies.json, wetlands.json, rivers.json, streams.json", "what": "vodna tijela, močvare, rijeke i potoci presječeni po opštinama", "kind": "stvarni podaci (volonterska karta, nepotpuna)", "source": "OpenStreetMap preko Geofabrik izvoda za Crnu Goru", "licence": "ODbL 1.0, (c) OpenStreetMap contributors"},
            {"file": "hydro.json", "what": "modelirani prosječni višegodišnji protok velikih tokova (m3/s), debljina linije prati protok", "kind": "procjena (model, ne mjerenje)", "source": "HydroRIVERS v10, HydroSHEDS (Lehner and Grill 2013)", "licence": "HydroSHEDS slobodna upotreba uz navođenje izvora, https://www.hydrosheds.org/products/hydrorivers"},
            {"file": "occurrence.png, occurrence.json", "what": "koliko je dugo tačka bila pod vodom 1984 do 2021 (0 do 100 posto snimaka)", "kind": "stvarni podaci (Landsat istorija, 60 m, ne današnje stanje)", "source": "JRC Global Surface Water v1.4 (Pekel et al. 2016, Nature) preko Google Earth Engine, JRC/GSW1_4/GlobalSurfaceWater", "licence": "Copernicus program, slobodna upotreba uz navođenje izvora"},
            {"file": "monitor.json + series/*.json (more lakes, river stretches, sea strips)", "what": "13 dodatnih jezera (od 0,07 km2), uski izbor širokih rijeka (10 m tačke) i pojas mora od 60 m do 2,5 km od obale kod Herceg Novog, Kotora, Tivta, Budve, Bara i Ulcinja, mjesečni pokazatelji 2019 do 2026, bez odsjaja sunca", "kind": "stvarni podaci (satelitski pokazatelji)", "source": "Copernicus Sentinel-2 L2A preko Google Earth Engine, CloudScore+; obalna linija i oblik jezera: OpenStreetMap", "licence": "Sentinel: Copernicus slobodan i otvoren pristup; OSM: ODbL 1.0"},
            {"file": "(uživo u pregledaču)", "what": "temperatura mora, talasi i padavine; imenovana vodna tijela; traženje mjesta", "kind": "procjena (model) i volonterski podaci, uživo, nikad ne zamjenjuje satelitske nizove", "source": "Open-Meteo Marine/Forecast/Archive (CC BY 4.0), Overpass API i Photon nad OpenStreetMap-om", "licence": "CC BY 4.0, ODbL 1.0"},
            {"file": "(podloga karte)", "what": "tamna vektorska podloga i satelitski sloj", "kind": "stvarni podaci, opciono", "source": "OpenFreeMap / OpenMapTiles / OSM; Sentinel-2 cloudless by EOX", "licence": "ODbL 1.0; CC BY-NC-SA 4.0 (EOX, snimak 2021)"},
            {"file": "../boundaries.json", "what": "granice 25 opština", "kind": "stvarni podaci", "source": "OpenStreetMap (granice opština, admin_level 6)", "licence": "ODbL 1.0"},
        ],
    }
    (OUT / "sources.json").write_text(json.dumps(src, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    M = munis()
    res = (None,) * 4
    if what in ("all", "osm"):
        res = build_osm(M)
    if what in ("all", "hydro"):
        build_hydro(M)
    if what in ("all", "gsw"):
        build_gsw(M)
    if what in ("all", "index"):
        build_index(M, *res)
    write_sources()

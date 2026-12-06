r"""Fetch the mask v2 source layers into C:\geosavjet-data\raw\mask (Task A1 of the mask v2 plan).

Writes, all in EPSG:32634:
  epa_protected.gpkg          EPA registry of protected areas (data.gov.me, CC0), layer "areas",
                              columns nazivzpd, vrsta_zp, kat_zp, iucn_kat (the broken opisgranic field is skipped)
  wis_emerald.gpkg            WIS uzv:protected_area_a_v (Emerald sites)
  wis_potential.gpkg          WIS uzv:potencijalna_zasticena_podrucja_v (areas in the protection procedure)
  wis_water_protection.gpkg   WIS uzv:zone_sanitarne_zastite_v (drinking-water source protection zones)
  ppcg_namjena.gpkg           eMapa PPCG 2040 "Namjena površina" (column klasa), downloaded with the owner's
                              session in C:\geosavjet-data\secrets\emapa-session.txt (TELETEH permission 2026-12-03)

Sources: docs/research/2026-12-05-mask-sources.md sections 1.1 and 1.2. An existing file is skipped unless --refresh.
A failed eMapa session (missing file, 403/428/429, challenge page) exits with code 2 and writes no PPCG file;
the other layers are still written first.

Run: C:/geosavjet-venv/Scripts/python.exe data-prep/scripts/34_fetch_mask_sources.py [--refresh] [--only epa,wis,ppcg]
"""
from __future__ import annotations

import argparse
import io
import math
import sys
import time
import zipfile
from pathlib import Path

import geopandas as gpd

OUT = Path(r"C:\geosavjet-data\raw\mask")
SESSION = Path(r"C:\geosavjet-data\secrets\emapa-session.txt")
CRS = "EPSG:32634"

EPA_ZIP = ("https://data.gov.me/dataset/189a0ae7-5d0b-419a-a2a0-a1a1ccbda8b8/resource/"
           "68c4e562-f182-4886-a4cd-78c04da9bbca/download/zatienapodrujaprirode.zip")
EPA_COLS = ["nazivzpd", "vrsta_zp", "kat_zp", "iucn_kat"]

WIS = "https://wis.gov.me/geoserver/wfs"
WIS_LAYERS = {
    "wis_emerald.gpkg": "uzv:protected_area_a_v",
    "wis_potential.gpkg": "uzv:potencijalna_zasticena_podrucja_v",
    "wis_water_protection.gpkg": "uzv:zone_sanitarne_zastite_v",
}

EMAPA_VECTOR = "https://emapa.me/api/vector/ppcg_namjena"
# eMapa serves the simplified "coarse" tier when the bbox spans more than 0.25 degrees, so ask in 0.2 degree tiles.
PPCG_STEP = 0.2
PPCG_EXTENT = (18.40, 41.80, 20.40, 43.60)  # lon/lat box around Montenegro
PPCG_DELAY = 0.25  # seconds between requests: the owner allowed 4 req/s on 2026-12-04
SESSION_MSG = f"eMapa sesija istekla: osvježi {SESSION}"
TOWN = ("Građevinsko područje naselja - gradske površine", "Građevinsko područje naselja - seoske površine")


class SessionExpired(Exception):
    pass


def _http_json(url: str, params: dict) -> dict:
    import requests
    for wait in (5, 30, None):
        try:
            r = requests.get(url, params=params, timeout=120)
            r.raise_for_status()
            return r.json()
        except requests.exceptions.RequestException:
            if wait is None:
                raise
            time.sleep(wait)


def wfs_pages(base: str, type_name: str, page: int = 300, fetcher=None, sort_by: str = "id") -> gpd.GeoDataFrame:
    """All features of one WFS layer as EPSG:4326, read in pages of `page` until an empty page arrives or the total
    reaches the server's numberMatched (a server may cap `count`, so a short page does not end the layer).

    WIS GeoServer views have no primary key, so paging needs an explicit sortBy (all WIS layers carry `id`). Rows
    repeating an `id` are dropped; exits if the count then differs from numberMatched."""
    fetch = fetcher or _http_json
    feats, matched = [], None
    while True:
        params = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": type_name,
                  "outputFormat": "application/json", "srsName": "EPSG:4326", "sortBy": sort_by,
                  "count": page, "startIndex": len(feats)}
        reply = fetch(base, params)
        batch = reply.get("features", [])
        feats.extend(batch)
        if isinstance(reply.get("numberMatched"), int):  # GeoServer may answer "unknown"
            matched = reply["numberMatched"]
        if not batch or (matched is not None and len(feats) >= matched):
            break
    gdf = (gpd.GeoDataFrame.from_features(feats, crs="EPSG:4326") if feats
           else gpd.GeoDataFrame(geometry=[], crs="EPSG:4326"))
    if "id" in gdf:
        gdf = gdf[gdf["id"].isna() | ~gdf.duplicated(subset="id")].reset_index(drop=True)
    if matched is not None and len(gdf) != matched:
        raise SystemExit(f"WFS {type_name}: dobijeno {len(gdf)} objekata, server javlja {matched}: ništa nije upisano.")
    return gdf


def _write(gdf: gpd.GeoDataFrame, path: Path, layer: str | None = None) -> None:
    tmp = path.with_suffix(".tmp.gpkg")
    tmp.unlink(missing_ok=True)
    gdf.to_file(tmp, layer=layer or path.stem, driver="GPKG")
    tmp.replace(path)


def fetch_epa(out: Path) -> gpd.GeoDataFrame:
    import requests
    import pyogrio
    r = requests.get(EPA_ZIP, timeout=120)
    r.raise_for_status()
    raw = out / "epa_zpp"
    raw.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        z.extractall(raw)
    (raw / "zpp.zip").write_bytes(r.content)
    shp = next(raw.rglob("*.shp"))
    gdf = pyogrio.read_dataframe(shp, columns=EPA_COLS)  # opisgranic has a broken UTF-8 cut: never read it
    gdf = gdf.to_crs(CRS)
    _write(gdf, out / "epa_protected.gpkg", layer="areas")
    return gdf


def read_session(path: Path | None = None) -> dict:
    path = path or SESSION
    if not path.exists():
        raise SessionExpired
    h = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        k, _, v = line.partition(":")
        if k.strip().lower() in ("cookie", "user-agent"):
            h[k.strip().lower()] = v.strip()
    if len(h) < 2:
        raise SessionExpired
    return {"Cookie": h["cookie"], "User-Agent": h["user-agent"], "Referer": "https://emapa.me/"}


def _merc(lon: float, lat: float) -> tuple[float, float]:
    return lon * 20037508.342789244 / 180.0, math.log(math.tan((90.0 + lat) * math.pi / 360.0)) * 6378137.0


def ppcg_tiles(extent=PPCG_EXTENT, step=PPCG_STEP):
    w, s, e, n = extent
    nx, ny = math.ceil(round((e - w) / step, 9)), math.ceil(round((n - s) / step, 9))
    for i in range(nx):
        for j in range(ny):
            yield (w + i * step, s + j * step, min(e, w + (i + 1) * step), min(n, s + (j + 1) * step))


def fetch_ppcg(out: Path) -> gpd.GeoDataFrame:
    """eMapa PPCG land-use designation, deduplicated across tiles. Raises SessionExpired on a challenge or 403."""
    import requests
    headers = read_session()
    feats, seen = [], set()
    tiles = list(ppcg_tiles())
    for k, (w, s, e, n) in enumerate(tiles):
        time.sleep(PPCG_DELAY)
        x0, y0 = _merc(w, s)
        x1, y1 = _merc(e, n)
        url = f"{EMAPA_VECTOR}?bbox={x0},{y0},{x1},{y1}"  # the eMapa client sends the bbox in EPSG:3857
        for wait in (5, 30, None):
            try:
                r = requests.get(url, headers=headers, timeout=120)
                if r.status_code >= 500:
                    r.raise_for_status()  # retried like a connection error; the last one propagates
                break
            except requests.exceptions.RequestException:
                if wait is None:
                    raise
                time.sleep(wait)
        if r.status_code in (401, 403, 428, 429) or "json" not in r.headers.get("content-type", ""):
            raise SessionExpired
        r.raise_for_status()
        for f in r.json().get("features", []):
            key = f.get("id")
            if key is None:
                key = (str(f.get("properties")), str(f.get("geometry"))[:2000])
            if key in seen:
                continue
            seen.add(key)
            feats.append(f)
        print(f"  ppcg tile {k + 1}/{len(tiles)}: {len(feats)} features so far", flush=True)
    if not feats:
        raise SystemExit("eMapa ppcg_namjena vratila 0 objekata: ništa nije upisano.")
    gdf = gpd.GeoDataFrame.from_features(feats, crs="EPSG:4326")
    if "Pravilnik" not in gdf:
        raise SystemExit(f"PPCG odgovor nema kolonu Pravilnik (kolone: {', '.join(gdf.columns)}): ništa nije upisano.")
    gdf = gpd.GeoDataFrame({"klasa": gdf["Pravilnik"]}, geometry=gdf.geometry, crs="EPSG:4326").to_crs(CRS)
    missing = [t for t in TOWN if t not in set(gdf["klasa"])]
    if missing:
        raise SystemExit(f"PPCG nema klase {missing}: ništa nije upisano.")
    _write(gdf, out / "ppcg_namjena.gpkg")
    return gdf


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true", help="download again even if the file exists")
    ap.add_argument("--only", default="epa,wis,ppcg", help="comma list of epa, wis, ppcg")
    ap.add_argument("--out", type=Path, default=OUT)
    a = ap.parse_args(argv)
    parts = set(a.only.split(","))
    a.out.mkdir(parents=True, exist_ok=True)

    def todo(name):
        p = a.out / name
        if p.exists() and not a.refresh:
            print(f"{name}: exists, skipped ({len(gpd.read_file(p))} features)")
            return False
        return True

    if "epa" in parts and todo("epa_protected.gpkg"):
        g = fetch_epa(a.out)
        print(f"epa_protected.gpkg: {len(g)} areas")
        print(g["vrsta_zp"].value_counts().to_string())
    if "wis" in parts:
        for name, layer in WIS_LAYERS.items():
            if todo(name):
                g = wfs_pages(WIS, layer).to_crs(CRS)
                g = g.rename(columns={"fid": "wis_fid"})  # GPKG reserves "fid"; a decimal fid cannot be written
                _write(g, a.out / name)
                print(f"{name} ({layer}): {len(g)} features")
    if "ppcg" in parts and todo("ppcg_namjena.gpkg"):
        try:
            g = fetch_ppcg(a.out)
        except SessionExpired:
            print(SESSION_MSG, file=sys.stderr)
            return 2
        print(f"ppcg_namjena.gpkg: {len(g)} polygons")
        print(g["klasa"].value_counts().to_string())
    return 0


if __name__ == "__main__":
    sys.exit(main())

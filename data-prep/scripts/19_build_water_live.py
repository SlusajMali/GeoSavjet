"""Links between our water bodies and official sources, plus a snapshot of the ZHMS live hydrological stations.

1. web/public/data/water/links.json   from data-prep/config/water_stations.json (which lab sites, stations and beaches belong to
                                       which body). Always written.
2. web/public/data/water/hydro_live.json  water level (cm) and water temperature (°C) of the linked ZHMS stations: the last 7
                                       days hourly and the newest 15-minute reading. This is the FALLBACK of the live proxy
                                       /hidro (web/functions/hidro). The page shows it only when the proxy fails, with its age.

ZHMS (www.meteo.co.me) sends an incomplete TLS chain (the Let's Encrypt intermediate "YE2" is missing). We do NOT switch off
certificate checks: we add the official intermediate and its cross-signed root from letsencrypt.org (fetched over a verified
HTTPS connection) to certifi's bundle, so the full chain is verified as usual. ZHMS says of these readings: "Podaci koji se
prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti."

    C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/19_build_water_live.py [--links-only]
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import ssl
import time
import urllib.request
from pathlib import Path

import certifi

ROOT = Path(__file__).resolve().parents[2]
CFG = ROOT / "data-prep" / "config" / "water_stations.json"
OUT = ROOT / "web" / "public" / "data" / "water"
# DATA_DIR is set in CI (no C:\geosavjet-data there); the two certificates are downloaded on first use
CERTS = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw" / "water" / "certs"
LE = ["https://letsencrypt.org/certs/gen-y/int-ye2.pem", "https://letsencrypt.org/certs/gen-y/root-ye-by-x2.pem"]
SERIES = "https://www.meteo.co.me/Hidrologija/aws-graph-h.php?s={code}"
DISCLAIMER = "Podaci koji se prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti."
UA = "GeoSavjet/1.0 (student project, Montenegro water page)"

# Official (non-satellite) sources of the Voda page, written to sources_official.json next to the satellite sources.json
# (that one belongs to 13_build_water_layers.py). Both partners agreed, through the project partner, to their data being
# shown through our server (owner, 2026-11-10).
OFFICIAL_SOURCES = [
    {"file": "bathing.json, bathing_detail_<godina>.json, uživo /kupalista",
     "what": "službene ocjene kvaliteta morske vode na kupalištima po ispitivanju i za sezonu (2020-2026), temperatura i salinitet mora pri uzorkovanju",
     "kind": "stvarni podaci (laboratorija)",
     "source": "JP Morsko dobro, monitoring.morskodobro.me; analize: Institut za biologiju mora Kotor",
     "rule": "Pravilnik o kvalitetu vode za kupanje (Sl. list CG 28/19), usklađen s Direktivom 2006/7/EZ",
     "licence": "uz saglasnost JP Morsko dobro (2026-11); brojevi bakterija se ne objavljuju i ne prikazujemo ih"},
    {"file": "lab_2025.json",
     "what": "49 mjernih mjesta (rijeke, jezera, prelazne i priobalne vode): najmanja, srednja i najveća vrijednost 2025. i ocjena ZHMS po parametru, ukupna ocjena statusa",
     "kind": "stvarni podaci (laboratorija)",
     "source": "ZHMS, Godišnji izvještaj o stanju kvaliteta voda u Crnoj Gori u 2025. godini (objavljen 2026-04-06)",
     "rule": "Pravilnik o načinu i rokovima utvrđivanja statusa površinskih voda (Sl. list CG 25/2019)",
     "licence": "uz saglasnost ZHMS (2026-11)"},
    {"file": "hydro_live.json, uživo /hidro",
     "what": "vodostaj (cm) i temperatura vode (°C) automatskih hidroloških stanica, zadnjih 7 dana",
     "kind": "stvarni podaci, nekontrolisani",
     "source": "ZHMS, automatske hidrološke stanice, www.meteo.co.me",
     "rule": DISCLAIMER,
     "licence": "uz saglasnost ZHMS (2026-11)"},
    {"file": "uživo u pregledniku",
     "what": "temperatura površine mora i visina talasa za obalne opštine",
     "kind": "procjena (model)",
     "source": "Open-Meteo Marine API",
     "rule": "",
     "licence": "CC BY 4.0"},
]



def newest(a: list, b: list):
    """Last point of whichever series ends later (None when both are empty)."""
    cands = [x[-1] for x in (a, b) if x]
    return max(cands, key=lambda p: p[0]) if cands else None

def ssl_context() -> ssl.SSLContext:
    CERTS.mkdir(parents=True, exist_ok=True)
    extra = []
    for url in LE:
        f = CERTS / url.rsplit("/", 1)[1]
        if not f.exists():
            with urllib.request.urlopen(url, timeout=30) as r:  # nosemgrep: dynamic-urllib-use-detected -- fixed https letsencrypt.org URLs from the LE list
                f.write_bytes(r.read())
        extra.append(f.read_text())
    ctx = ssl.create_default_context(cafile=certifi.where())
    ctx.load_verify_locations(cadata="\n".join(extra))
    return ctx


def parse_series(html: str) -> dict:
    """Data_h (hourly, about 2 weeks) and Data_m (15 min, about 24 h): {V: [[ms, cm]], Tv: [[ms, °C]]}."""
    out = {}
    for var in ("Data_h", "Data_m"):
        i = html.find(f"var {var}=")
        if i < 0:
            out[var] = {"V": [], "Tv": []}
            continue
        body = html[i: html.find("}}", i)]
        kv, kt = body.find("V:["), body.find("Tv:[")
        parts = {"V": body[kv: kt if kt > kv else len(body)] if kv >= 0 else "", "Tv": body[kt:] if kt >= 0 else ""}
        out[var] = {k: [[int(t), float(v)] for t, v in re.findall(r"\[(\d{12,13}),\s*(-?\d+(?:\.\d+)?)\]", seg)] for k, seg in parts.items()}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--links-only", action="store_true")
    a = ap.parse_args()
    cfg = json.loads(CFG.read_text(encoding="utf-8"))
    lab = json.loads((OUT / "lab_2025.json").read_text(encoding="utf-8"))
    lab_ids = {s["id"] for s in lab["sites"]}
    for b, v in cfg["bodies"].items():
        for s in v["lab"]:
            if s not in lab_ids:
                raise SystemExit(f"{b}: unknown lab site {s}")
        for h in v["hydro"]:
            if h not in cfg["hydro_stations"]:
                raise SystemExit(f"{b}: unknown hydro station {h}")
    links = {"generated": dt.date.today().isoformat(), "stations": cfg["hydro_stations"], "bodies": cfg["bodies"]}
    (OUT / "links.json").write_text(json.dumps(links, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("links.json ok,", len(cfg["bodies"]), "bodies")
    off = {"generated": dt.date.today().isoformat(), "layers": OFFICIAL_SOURCES}
    (OUT / "sources_official.json").write_text(json.dumps(off, ensure_ascii=False, indent=1), encoding="utf-8")
    if a.links_only:
        return

    ctx = ssl_context()
    prev_file = OUT / "hydro_live.json"
    prev = json.loads(prev_file.read_text(encoding="utf-8")) if prev_file.exists() else {}
    stations = {}
    fresh = 0  # stations that answered in THIS run with readings (a kept old record does not count)
    week_ms = 7 * 86400_000
    for code in cfg["hydro_stations"]:
        time.sleep(0.6)
        req = urllib.request.Request(SERIES.format(code=code), headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=60, context=ctx) as r:  # nosemgrep: dynamic-urllib-use-detected -- fixed ZHMS https endpoint, only the station code varies
                html = r.read().decode("utf-8", "replace")
        except Exception as e:  # one station down must not stop the others
            # the raw error text stays in the log, not in the published file; the previous good record is kept
            print(code, "failed:", e)
            old = prev.get("stations", {}).get(code)
            stations[code] = old if old and old.get("lastMs") else {"error": "nema odgovora"}
            continue
        s = parse_series(html)
        h, m = s["Data_h"], s["Data_m"]
        last_t = max([p[0] for p in h["V"] + m["V"] + h["Tv"] + m["Tv"]], default=None)
        rec = {"lastMs": last_t}
        if last_t:
            cut = last_t - week_ms
            rec["V"] = [p for p in h["V"] if p[0] >= cut]
            rec["Tv"] = [p for p in h["Tv"] if p[0] >= cut]
            # newest of the 15-minute and hourly series (the hourly one can end later)
            rec["nowV"] = newest(m["V"], h["V"])
            rec["nowTv"] = newest(m["Tv"], h["Tv"])
        stations[code] = rec
        fresh += bool(last_t)
        print(code, "points", len(rec.get("V", [])), len(rec.get("Tv", [])), "last", dt.datetime.fromtimestamp((last_t or 0) / 1000, dt.UTC).strftime("%Y-%m-%d %H:%M") if last_t else "-")
    if not fresh:
        raise SystemExit("no station returned data: hydro_live.json left unchanged")
    if {k: v for k, v in prev.get("stations", {}).items()} == stations:
        print("no new readings: hydro_live.json left unchanged")
        return
    snap = {
        "generated": dt.datetime.now(dt.UTC).strftime("%Y-%m-%dT%H:%MZ"),
        "source": {"name": "ZHMS, automatske hidrološke stanice", "url": "https://www.meteo.co.me/page.php?id=79", "permission": "uz saglasnost ZHMS (2026-11)"},
        "disclaimer": DISCLAIMER,
        "timeNote": "Vremena su lokalna, kako ih ZHMS šalje (epoch u milisekundama koji predstavlja lokalno vrijeme).",
        "stations": stations,
    }
    (OUT / "hydro_live.json").write_text(json.dumps(snap, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"hydro_live.json {(OUT / 'hydro_live.json').stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()

"""Snapshot of the sea bathing-water monitoring of JP Morsko dobro (lab: Institut za biologiju mora Kotor) for the Voda page.

The live page uses the Pages Function /kupalista (web/functions/kupalista); this static file is its fallback and the history.
Data use is with the consent of Morsko dobro (asked by the project partner, 2026-11). Polite: one request at a time, a pause
between requests, a handful of calls per season, raw answers cached in C:\\geosavjet-data\\raw\\water\\morskodobro.

Endpoints (no key, no cookie except the language of the session):
  POST /javna/getCalendarData        godina=Y                       -> sampling rounds of a season with dates
  POST /javna/crtajMapu              godina=Y&rb=N&opstina=0&q=     -> class of every beach for one round (rb=-Y: season class)
  GET  /javna/dajRezultateUzorkovanja?id=B&godina=Y                -> every round of one beach with sea temperature, salinity ...

Only what the source publishes is stored: the official class (tezina 1-4 = odlična, dobra, zadovoljavajuća, loša; 0 = nije uzorkovano), sampling
date and time, and the field notes of each sample. The bacterial counts behind the class are NOT published, so we have none.

    C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/18_build_water_bathing.py [--from 2016] [--refresh]
"""
from __future__ import annotations

import argparse
import datetime as dt
import http.cookiejar
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

from shapely import wkt

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(r"C:\geosavjet-data\raw\water\morskodobro")
OUT = ROOT / "web" / "public" / "data" / "water" / "bathing.json"
BASE = "https://monitoring.morskodobro.me"
CLASSES = {0: "Nije uzorkovano", 1: "Odlična", 2: "Dobra", 3: "Zadovoljavajuća", 4: "Loša"}
PAUSE = 0.6

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
opener.addheaders = [("User-Agent", "GeoSavjet/1.0 (student project, Montenegro water page; data used with consent)")]


def session():
    # the class names come in the language of the session: switch it to Montenegrin once
    opener.open(f"{BASE}/?lang=me", timeout=40).read()


def call(path: str, form: dict | None, cache_name: str, refresh: bool):
    f = RAW / cache_name
    if f.exists() and not refresh:
        return json.loads(f.read_text(encoding="utf-8"))
    time.sleep(PAUSE)
    data = urllib.parse.urlencode(form).encode() if form is not None else None
    with opener.open(f"{BASE}{path}", data=data, timeout=60) as r:
        body = r.read().decode("utf-8")
    f.write_text(body, encoding="utf-8")
    return json.loads(body)


def iso(d: str) -> str:
    d = d.strip().rstrip(".")
    return dt.datetime.strptime(d, "%d.%m.%Y").date().isoformat()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="y0", type=int, default=2016)
    ap.add_argument("--refresh", action="store_true", help="download the current season again (history is cached)")
    a = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    session()
    this_year = dt.date.today().year
    beaches: dict[int, dict] = {}
    years: dict[str, dict] = {}
    seen_pairs: set[tuple[int, str]] = set()
    for y in range(a.y0, this_year + 1):
        fresh = a.refresh and y == this_year
        cal = call("/javna/getCalendarData", {"godina": y}, f"cal_{y}.json", fresh)
        rounds = []
        for c in cal.get("data", []):
            if c["id"] < 0:
                continue
            # "10 (28.09.2026. - 30.09.2026.)"
            txt = c["tekst"]
            inner = txt[txt.find("(") + 1: txt.rfind(")")]
            d0, d1 = [s.strip() for s in inner.split(" - ")]
            rounds.append({"rb": c["id"], "from": iso(d0), "to": iso(d1)})
        rounds.sort(key=lambda r: r["rb"])
        yr: dict = {"rounds": rounds, "season": {}, "r": {}}
        for rb in [r["rb"] for r in rounds] + [-y]:
            m = call("/javna/crtajMapu", {"godina": y, "rb": rb, "opstina": 0, "q": ""}, f"map_{y}_{rb}.json", fresh)
            for x in m.get("mjerenja", []):
                bid = x["id"]
                if bid not in beaches:
                    c = wkt.loads(x["geometrija"]).centroid if x.get("geometrija") else None
                    beaches[bid] = {"id": bid, "name": x["naziv"], "plaza": x.get("plaza"), "muni": x["opstina"],
                                    "c": [round(c.x, 5), round(c.y, 5)] if c else None, "years": []}
                if y not in beaches[bid]["years"]:
                    beaches[bid]["years"].append(y)
                cls = int(x["tezina"])
                seen_pairs.add((cls, x["ocjena"]))
                if rb < 0:
                    yr["season"][str(bid)] = cls
                else:
                    yr["r"].setdefault(str(rb), {})[str(bid)] = [iso(x["datumUzorkovanja"]), x["vrijemeUzorkovanja"].split(" ")[-1], cls]
        years[str(y)] = yr
        print(y, "rounds", len(rounds), "season classes", len(yr["season"]), "beaches with a round", len({b for r in yr["r"].values() for b in r}))

    # class names must match the Montenegrin labels of the source exactly
    for cls, name in seen_pairs:
        if CLASSES.get(cls) != name:
            raise SystemExit(f"class {cls} is called '{name}' by the source, expected '{CLASSES.get(cls)}'")

    # detail of every sample of the newest season that has rounds (sea temperature, salinity, field notes)
    last_year = max((int(y) for y, v in years.items() if v["rounds"]), default=this_year)
    detail: dict[str, list] = {}
    for bid in sorted(b for b, v in beaches.items() if last_year in v["years"]):
        r = call(f"/javna/dajRezultateUzorkovanja?id={bid}&godina={last_year}", None, f"beach_{last_year}_{bid}.json", a.refresh)
        rows = []
        for x in r.get("mjerenja", []):
            rows.append({
                "rb": x["kalendar"], "date": iso(x["datumUzorkovanja"]), "time": x["vrijemeUzorkovanja"].split(" ")[-1], "cls": int(x["tezina"]),
                "sea": x.get("temperaturaMora"), "air": x.get("temperaturaVazduha"), "sal": x.get("salinitet"),
                "weather": x.get("vremenskePrilike"), "wind": " ".join(s for s in [x.get("vjetarSmjer"), x.get("vjetarIntenzitet")] if s),
                "waves": x.get("talasi"), "rainBefore": x.get("kisaDanPrijeUzorkovanja"), "rainDay": x.get("kisaNaDanUzorkovanja"),
                "comment": (x.get("komentar") or "").strip() or None,
                "resampled": [{"date": iso(p["datumUzorkovanja"]), "cls": int(p["tezina"])} for p in (x.get("ponovna") or []) if p.get("datumUzorkovanja")],
            })
        rows.sort(key=lambda s: (s["date"], s["time"]))
        detail[str(bid)] = rows

    out = {
        "generated": dt.date.today().isoformat(),
        "source": {
            "name": "JP Morsko dobro, monitoring kvaliteta morske vode na kupalištima",
            "lab": "Institut za biologiju mora Kotor (akreditovana laboratorija)",
            "url": "https://monitoring.morskodobro.me/",
            "method": "https://www.morskodobro.me/me/odrzivi-razvoj-morskog-dobra/pracenje-kvaliteta-morske-vode",
            "rule": "Pravilnik o kvalitetu vode za kupanje (Sl. list CG 28/19), usklađen s Direktivom 2006/7/EZ",
            "basis": "E. coli i crijevne enterokoke na 100 ml; ocjena važi za to kupalište i taj dan uzorkovanja",
            "permission": "uz saglasnost JP Morsko dobro (2026-11)",
        },
        "classes": {str(k): v for k, v in CLASSES.items()},
        "detailYear": last_year,
        "beaches": sorted(({k: v for k, v in b.items()} for b in beaches.values()), key=lambda b: (b["muni"], b["name"])),
        "years": years,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # field notes of every sample of the newest season, loaded only when a beach is opened
    det = OUT.with_name(f"bathing_detail_{last_year}.json")
    det.write_text(json.dumps({"year": last_year, "generated": out["generated"], "detail": detail}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"beaches {len(beaches)}: {OUT.stat().st_size / 1024:.0f} KB; detail {len(detail)} ({last_year}): {det.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()

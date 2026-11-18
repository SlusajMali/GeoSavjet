r"""Official supply lists for Poslovna lokacija: extra pharmacies and a completeness check of OpenStreetMap per opština.

Reads (downloaded to C:\geosavjet-data\raw\official, see `SOURCES` for the URLs and licences):
  montefarm_apoteke.json            Montefarm state pharmacies, 55 sites with coordinates (data.gov.me, CC BY)
  postacg_p1.json, postacg_p2.json  Pošta Crne Gore branch list, 165 names (WordPress REST of postacg.me; no licence stated)
  skole_2025_26.xls                 primary-school units per opština, school year 2025-26 (data.gov.me, CC BY)
  raw/osm/montenegro-latest.osm.pbf place names (to find the opština of each post office by its name)
  web/public/data/location/points.json, municipalities.json  OSM places already on the site, 25 opštine
Writes web/public/data/location/supply.json:
  extra.pharmacy    Montefarm sites with no OSM pharmacy within MATCH_M, added to the supply on the site (CC BY, attribution kept)
  completeness      per category and opština: OSM count, official count, share (0..1) and how it was measured
Pošta CG has no licence statement, so its list is used ONLY to count branches per opština (validation, completeness);
no branch name or coordinate is published. The school list has no coordinates, so it is also only a count.

Download (run once, then this script):
  curl -L -o montefarm_apoteke.json https://data.gov.me/dataset/e89e5e90-2ade-48a6-9689-5a4682a31ff2/resource/c818962c-0cdd-47b9-b1a2-e66b0d74bd50/download/apoteke.json
  curl -o postacg_p1.json "https://www.postacg.me/wp-json/wp/v2/poste?per_page=100&page=1"   (and page=2)
  curl -L -o skole_2025_26.xls <resource URL of data.gov.me dataset broj-ucenika-osnovne-skole-...-po-jedinicama-2025-26>
"""
import html
import json
import math
import os
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import osmium
import xlrd
from dotenv import load_dotenv
from shapely.geometry import Point, shape
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
RAW = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw"
OFF = RAW / "official"
OUT = ROOT / "web" / "public" / "data" / "location"
MATCH_M = 250  # a Montefarm site with an OSM pharmacy this close is the same pharmacy (research note: 33 of 55 within 250 m)

SOURCES = {
    "pharmacy": "Montefarm, 'Apoteke Montefarm' (data.gov.me/dataset/apoteke-montefarm, CC BY, updated 2025-05-09); OpenStreetMap amenity=pharmacy (ODbL). Private pharmacies are only in OSM.",
    "post_office": "Pošta Crne Gore, 'Lokacije poslovnica' (postacg.me/centar-za-korisnike/lokacije-poslovnica, 165 branches, read 2026-11-18; no licence stated, so only the count per opština is used, nothing is republished); OpenStreetMap amenity=post_office (ODbL).",
    "primary_school": "Ministarstvo prosvjete via data.gov.me, 'Broj učenika osnovne škole ... po jedinicama 2025-26' (CC BY, updated 2026-03-23), units with at least one pupil; OpenStreetMap amenity=school without secondary/other names (ODbL).",
}

# post offices whose name is not a place name in OSM (checked by hand against postacg.me, 2026-11-18)
POST_OVERRIDES = {
    "posta 85101": "Bar",  # postcode 85101 = Bar
    "trzni centar bazar": "Podgorica",
    "stoj": "Ulcinj",
    "velika plaza": "Ulcinj",
    "babilonija": "Ulcinj",
    "podkosljun": "Budva",
    "gat v": "Bar",
    "lustica": "Herceg Novi",
    "radanovici": "Kotor",
    "glava zete": "Danilovgrad",
    "slap na zeti": "Danilovgrad",
    "miolje polje": "Nikšić",
    "klicevo": "Nikšić",
    "petrovac": "Budva",
    "pavino polje": "Bijelo Polje",
    "vladimir": "Ulcinj",
    "ostros": "Bar",
}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.replace("đ", "dj").replace("Đ", "Dj")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", s.lower())).strip()


def metres(a, b):
    kx = 111320 * math.cos(math.radians(42.7))
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110574)


def load_munis():
    gj = json.loads((OUT / "municipalities.json").read_text(encoding="utf-8"))
    names = [f["properties"]["name"] for f in gj["features"]]
    polys = [shape(f["geometry"]) for f in gj["features"]]
    tree = STRtree(polys)

    def muni_of(lon, lat):
        p = Point(lon, lat)
        for i in tree.query(p):
            if polys[i].contains(p):
                return names[i]
        return None

    return names, muni_of


def place_gazetteer(muni_of):
    """OSM place name -> Counter of opštine that have a place with that name."""
    gaz = defaultdict(Counter)
    fp = osmium.FileProcessor(str(RAW / "osm" / "montenegro-latest.osm.pbf"), osmium.osm.NODE)
    for o in fp:
        t = o.tags
        if t.get("place") not in ("city", "town", "village", "hamlet", "suburb", "neighbourhood", "quarter", "locality", "isolated_dwelling"):
            continue
        if not o.location.valid() or not t.get("name"):
            continue
        m = muni_of(o.location.lon, o.location.lat)
        if m:
            gaz[norm(t["name"])][m] += 1
    return gaz


def post_offices(names, gaz):
    """Opština of each Pošta CG branch from its name. Returns (Counter per opština, unmatched names)."""
    rows = []
    for f in ("postacg_p1.json", "postacg_p2.json"):
        rows += json.loads((OFF / f).read_text(encoding="utf-8"))
    by_norm = {norm(n): n for n in names}
    out, missing = Counter(), []
    for r in rows:
        title = norm(html.unescape(r["title"]["rendered"]))
        title = re.sub(r"^\d{5} ", "", title)
        m = POST_OVERRIDES.get(title) or next((POST_OVERRIDES[k] for k in POST_OVERRIDES if k in title), None)
        if not m:
            # an opština name inside the title ("Budva Istureni salter", "Dostavna posta Podgorica", "Stari grad Kotor")
            m = next((by_norm[k] for k in sorted(by_norm, key=len, reverse=True) if re.search(rf"\b{k}\b", title)), None)
        if not m:
            head = re.split(r" istureni| \d+$", title)[0].strip()
            hits = gaz.get(head) or gaz.get(re.sub(r" \d+$", "", head))
            if hits and len(hits) == 1:
                m = next(iter(hits))
            elif hits:
                m = hits.most_common(1)[0][0]  # shortcut: a name shared by several opštine takes the one with most such places
        if m:
            out[m] += 1
        else:
            missing.append(title)
    return out, missing, len(rows)


def schools(names):
    """Primary-school units (school + unit name) with at least one pupil, per opština."""
    s = xlrd.open_workbook(str(OFF / "skole_2025_26.xls")).sheet_by_index(0)
    head = [str(x).strip().upper() for x in s.row_values(0)]
    io, isch, iunit, itot = head.index("OPŠTINA"), head.index("ŠKOLA"), head.index("JEDINICA"), head.index("UKUPNO UČENIKA")
    units = defaultdict(float)
    for r in range(1, s.nrows):
        v = s.row_values(r)
        units[(str(v[io]).strip(), str(v[isch]).strip(), str(v[iunit]).strip())] += float(v[itot] or 0)
    by_norm = {norm(n): n for n in names}
    out, unknown = Counter(), set()
    for (o, _, _), pupils in units.items():
        if pupils <= 0:
            continue
        m = by_norm.get(norm(o))
        if m:
            out[m] += 1
        else:
            unknown.add(o)
    return out, sorted(unknown)


def main():
    names, muni_of = load_munis()
    pts = json.loads((OUT / "points.json").read_text(encoding="utf-8"))["points"]
    osm_count = {cat: Counter(muni_of(p[0], p[1]) for p in pts.get(cat, [])) for cat in ("pharmacy", "post_office", "primary_school")}

    # pharmacies: Montefarm sites matched to OSM; unmatched ones are added to the supply
    mf = json.loads((OFF / "montefarm_apoteke.json").read_text(encoding="utf-8"))
    osm_ph = [(p[0], p[1]) for p in pts.get("pharmacy", [])]
    extra, matched, sites = [], Counter(), Counter()
    for a in mf:
        ll = (float(a["lng"]), float(a["lat"]))
        m = muni_of(*ll)
        sites[m] += 1
        if any(metres(ll, o) <= MATCH_M for o in osm_ph):
            matched[m] += 1
        else:
            extra.append([round(ll[0], 5), round(ll[1], 5), a["name"]])
    national = sum(matched.values()) / max(1, sum(sites.values()))

    gaz = place_gazetteer(muni_of)
    posts, post_missing, post_total = post_offices(names, gaz)
    units, unknown_munis = schools(names)

    comp = {"pharmacy": {}, "post_office": {}, "primary_school": {}}
    for n in names:
        s = sites.get(n, 0)
        comp["pharmacy"][n] = {
            "osm": osm_count["pharmacy"].get(n, 0), "official": s, "extra": sum(1 for e in extra if muni_of(e[0], e[1]) == n),
            "share": round(matched[n] / s, 3) if s >= 3 else round(national, 3),
            "basis": "Montefarm sites found in OSM within 250 m" if s >= 3 else "fewer than 3 Montefarm sites here: national share",
            "national": s < 3,
        }
        for cat, off in (("post_office", posts), ("primary_school", units)):
            o, k = osm_count[cat].get(n, 0), off.get(n, 0)
            comp[cat][n] = {"osm": o, "official": k, "share": round(min(1.0, o / k), 3) if k else None, "basis": "OSM count / official count"}

    OUT.joinpath("supply.json").write_text(json.dumps({
        "built": "2026-11-18",
        "note": "Official lists for Poslovna lokacija. extra = supply points added to OSM on the site; completeness = how much of the official list OSM holds, per opština (share 0..1, null = no official count). Built by data-prep/scripts/25_build_location_supply.py.",
        "sources": SOURCES,
        "extra": {"pharmacy": extra},
        "completeness": comp,
        "totals": {"montefarm_sites": len(mf), "montefarm_in_osm_250m": sum(matched.values()), "post_offices_official": post_total,
                   "post_offices_assigned": sum(posts.values()), "post_offices_osm": sum(osm_count["post_office"].values()),
                   "school_units_official": sum(units.values()), "primary_schools_osm": sum(osm_count["primary_school"].values())},
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Montefarm {len(mf)}: {sum(matched.values())} in OSM within {MATCH_M} m, {len(extra)} added")
    print(f"Pošta CG {post_total}: {sum(posts.values())} assigned, unmatched: {post_missing}")
    print(f"School units {sum(units.values())}, opštine not in our 25: {unknown_munis}")
    for n in names:
        c = comp
        print(f"{n:14} ph {c['pharmacy'][n]['osm']:3}/{c['pharmacy'][n]['official']:2} {c['pharmacy'][n]['share']}  "
              f"post {c['post_office'][n]['osm']:3}/{c['post_office'][n]['official']:3} {c['post_office'][n]['share']}  "
              f"school {c['primary_school'][n]['osm']:3}/{c['primary_school'][n]['official']:3} {c['primary_school'][n]['share']}")


if __name__ == "__main__":
    main()

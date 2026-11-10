"""Extract the ZHMS yearly surface-water quality report (lab data) into web/public/data/water/lab_<year>.json.

Source: Zavod za hidrometeorologiju i seizmologiju (ZHMS), "Godisnji izvjestaj o stanju kvaliteta voda u Crnoj Gori u 2025.g."
(Ekoloski godisnjak VII-2025), https://www.meteo.co.me/page.php?id=57. The PDF has a text layer; this script reads the words
with their positions (PyMuPDF) and rebuilds the tables of Prilog 1 and Prilog 2:

  * Tabela 5.3.1.1.     overall status per site: HS (prioritetne supstance), ES/EP (opsti fizicko-hemijski), ES (specificne
                        zagadjujuce supstance)                                               -> sites[].overall
  * Tabele 5.3.2.1.x a  class per parameter (vd, d, u, ...) per site                         -> sites[].classes
  * Tabele 5.3.2.1.x.1  min, mean (sr.) and max of the 4 samplings per site and parameter     -> sites[].values

Bacteria counts (E. coli, intestinal enterococci, total and faecal coliforms per 100 ml, live germs per 1 ml) are only in the
"b" value tables of transitional and coastal waters; they land in sites[].values like any other parameter and the ids of the
sites that have them are listed in meta.bacteria (no limit or class: the report prints none for them).

The report publishes min / mean / max of the year, NOT each sampling on its own: we store exactly that. Nothing is computed or
re-classified here: classes are copied verbatim from the report. Pages are configured in data-prep/config/water_lab.json
(they move a little from year to year). Run, then check the printed self-test and a sample against the PDF by eye.

    C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/17_build_water_lab.py [--year 2025] [--pdf PATH]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(r"C:\geosavjet-data\raw\water\zhms")
OUT = ROOT / "web" / "public" / "data" / "water"
CFG = ROOT / "data-prep" / "config" / "water_lab.json"

STAT = {"min": "min", "sr.": "mean", "sr": "mean", "max": "max"}
CLASS_RE = re.compile(r"^(vd|d|u|l|vl|dbP|DP|vdD|VD|D|U|L|ND|dP)$")
NUM_RE = re.compile(r"^[<>]?\d+(?:[.,]\d+)?$")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


# header text (normalised) -> parameter key. Order matters: first match wins.
PARAMS: list[tuple[str, str]] = [
    (r"^ph", "ph"), (r"^provm$", "secchi"), (r"ecoli", "ecoli"), (r"entero", "entero"), (r"elprov|elektro", "cond"), (r"mutno", "turb"), (r"providn", "secchi"),
    (r"suviostat|suvi", "dry"), (r"susp", "tss"), (r"^o2mg|^o2$|^o2l|^o2mgl", "o2"), (r"^o2%|^%o2|o2%|^%$", "o2pct"),
    (r"bpk", "bod5"), (r"hpk", "cod"), (r"toc", "toc"), (r"hco", "hco3"), (r"tvrd", "hard"), (r"^ca", "ca"), (r"^mg2|^mg$", "mg"),
    (r"^na", "na"), (r"^k", "k"), (r"^fe", "fe"), (r"nh4", "nh4"), (r"^cl", "cl"), (r"so4|so42", "so4"), (r"^opo|^orto", "opo4"),
    (r"^upo|^ukpo|^ukup|^ukupo", "tpo4"), (r"no3", "no3"), (r"no2", "no2"), (r"^tn", "tn"), (r"salin", "sal"),
    (r"kolikl|ukbrkoli|koliklica|ukbrkol", "coli_total"), (r"fekal", "coli_faecal"), (r"zivih|ukbrzivih|aerob", "count_total"),
    (r"malkal|alkal", "alk"), (r"tvode", "temp"),
]


def param_key(label: str) -> str | None:
    n = norm(label)
    if not n:
        return None
    # "% O2" headers come as "% o2" or "o2 %"
    if "o2" in n and "%" in label:
        return "o2pct"
    for pat, key in PARAMS:
        if re.search(pat, n):
            return key
    return None


def dms(s: str) -> float:
    """'42 17 15.3' (degrees, minutes, seconds as printed in Tabela 3.1.1a) -> decimal degrees, 5 decimals."""
    d, m, sec = (float(x) for x in s.split())
    return round(d + m / 60 + sec / 3600, 5)


def words(page) -> list[tuple[float, float, float, float, str]]:
    return [(w[0], w[1], w[2], w[3], w[4]) for w in page.get_text("words")]


def cluster(xs: list[float], gap: float) -> list[list[float]]:
    xs = sorted(xs)
    out: list[list[float]] = []
    for x in xs:
        if out and x - out[-1][-1] <= gap:
            out[-1].append(x)
        else:
            out.append([x])
    return out


def num(s: str):
    s = s.strip()
    if s in ("", "-", "/"):
        return None
    t = s.replace(",", ".")
    if t.startswith("<"):
        try:
            return {"lt": float(t[1:])}
        except ValueError:
            return s
    try:
        return float(t)
    except ValueError:
        return s


def table_regions(page, caption_word="Tabela"):
    """Split a page into vertical regions, one per table caption."""
    caps = sorted({round(b[1]) for b in page.get_text("blocks") if b[4].strip().startswith(caption_word)})
    if not caps:
        return [(0.0, page.rect.height)]
    bounds = caps + [page.rect.height]
    return [(bounds[i], bounds[i + 1]) for i in range(len(caps))]


def parse_value_table(page, y0: float, y1: float, sites: list[str]):
    """A min/sr./max table: returns ({site_no: {param: {min, mean, max}}}, extra per site (date, ranges), header labels)."""
    # skip the caption line(s): "Pregled min, srednjih i max ..." would look like row labels
    ws = [w for w in words(page) if y0 <= w[1] < y1]
    cap_y = [w[1] for w in ws if w[4] in ("Tabela", "Pregled", "vrijednosti", "vrijed.", "vrijeddnosti", "parametara")]
    ws = [w for w in ws if not any(abs(w[1] - cy) < 3 for cy in cap_y)]
    labels = [w for w in ws if w[4] in STAT]
    if not labels:
        return {}, {}, []
    lab_x = min(w[0] for w in labels)
    lab_x1 = max(w[2] for w in labels)
    rows: list[tuple[float, str, list]] = []
    for lw in labels:
        cy = (lw[1] + lw[3]) / 2
        vals = [w for w in ws if abs((w[1] + w[3]) / 2 - cy) < 3.5 and w[0] > lab_x1 - 1 and w is not lw]
        left = [w for w in ws if abs((w[1] + w[3]) / 2 - cy) < 3.5 and w[2] < lab_x + 1]
        rows.append((cy, STAT[lw[4]], vals, left))
    first_data_y = min(r[0] for r in rows) - 6
    # columns: cluster value-word centres
    cents = [((w[0] + w[2]) / 2) for _, _, vals, _ in rows for w in vals]
    cols = cluster(cents, 7.0)
    col_c = [sum(c) / len(c) for c in cols]
    # header: words above the first data row, right of the label column
    head = [w for w in ws if w[1] < first_data_y and w[0] > lab_x1 - 4 and not w[4].startswith("Tabela")]
    hdr = []
    for c in col_c:
        hw = [w for w in head if w[0] - 6 <= c <= w[2] + 6]
        hw.sort(key=lambda w: (round(w[1]), w[0]))
        hdr.append(" ".join(w[4] for w in hw))
    keys = [param_key(h) for h in hdr]
    # group rows into site triplets by the site number found left of the labels (or order)
    nums_left = [w for w in ws if re.fullmatch(r"\d{1,2}", w[4]) and w[2] < lab_x and w[1] >= first_data_y - 2]
    out: dict[int, dict] = {}
    extra: dict[int, dict] = {}
    rows.sort(key=lambda r: r[0])
    triplets = [rows[i:i + 3] for i in range(0, len(rows), 3)]
    for t in triplets:
        top, bot = t[0][0] - 8, t[-1][0] + 8
        cand = [w for w in nums_left if top <= (w[1] + w[3]) / 2 <= bot]
        cand.sort(key=lambda w: w[0])
        no = int(cand[0][4]) if cand else None
        if no is None:
            raise ValueError(f"no site number for rows at y={t[0][0]:.0f} on page {page.number + 1}")
        site: dict[str, dict] = {}
        for cy, stat, vals, left in t:
            for w in vals:
                c = (w[0] + w[2]) / 2
                j = min(range(len(col_c)), key=lambda k: abs(col_c[k] - c))
                key = keys[j]
                if key is None:
                    continue
                v = num(w[4])
                if isinstance(v, str) and re.search(r"\d+,\d+-\d", w[4]):
                    # a range in the right part (providnost): keep as text
                    site.setdefault(key, {})["range"] = w[4]
                    continue
                site.setdefault(key, {})[stat] = v
            # left part of the "sr." row holds date and temperature ranges in the "a" tables
            rng = [w[4] for w in sorted(left, key=lambda w: w[0]) if re.search(r"\d", w[4]) and ("-" in w[4] or "/" in w[4])]
            if rng:
                e = extra.setdefault(no, {})
                for s_ in rng:
                    if "/" in s_:
                        e["dates"] = s_
                    elif "temp_water" not in e:
                        e["temp_water"] = s_
                    else:
                        e["temp_air"] = s_
        out.setdefault(no, {}).update(site)
    return out, extra, list(zip(hdr, keys))


def parse_class_table(page, y0: float, y1: float, site_names: list[str], numbered: bool):
    """A class table (vd/d/u): rows are found by the class words; columns by header words."""
    ws = [w for w in words(page) if y0 <= w[1] < y1]
    cls = [w for w in ws if CLASS_RE.match(w[4])]
    if not cls:
        return {}, []
    # rows: cluster class-word y centres
    ys = cluster([(w[1] + w[3]) / 2 for w in cls], 4.0)
    row_y = [sum(c) / len(c) for c in ys]
    # merge "vd" + "dbP" stacked rows (ecological potential): rows closer than 9 pt to the previous are continuation rows
    merged: list[list[float]] = []
    for y in row_y:
        if merged and y - merged[-1][-1] < 9.5:
            merged[-1].append(y)
        else:
            merged.append([y])
    xs = cluster([(w[0] + w[2]) / 2 for w in cls], 8.0)
    col_c = [sum(c) / len(c) for c in xs]
    first = min(row_y) - 6
    x_min = min(w[0] for w in cls) - 4
    stop = {"KATEGORIJE", "EKOLOŠKOG", "STATUSA", "PRIRODNA", "JEZERA-KATEGORIJE", "POTENCIJALA", "ES", "VJEŠTAČKA"}
    head = [w for w in ws if first - 48 < w[1] < first and w[0] > x_min - 10 and w[4] not in stop and w[4].upper() not in stop]
    hdr = []
    for c in col_c:
        hw = [w for w in head if w[0] - 5 <= c <= w[2] + 5]
        hw.sort(key=lambda w: (round(w[1]), w[0]))
        hdr.append(" ".join(w[4] for w in hw))
    keys = [param_key(h) for h in hdr]
    out: dict[str, dict] = {}
    for i, grp in enumerate(merged):
        if i >= len(site_names):
            break
        rec: dict[str, str] = {}
        for w in cls:
            cy = (w[1] + w[3]) / 2
            if not any(abs(cy - y) < 3 for y in grp):
                continue
            c = (w[0] + w[2]) / 2
            j = min(range(len(col_c)), key=lambda k: abs(col_c[k] - c))
            if keys[j] is None:
                continue
            rec[keys[j]] = (rec[keys[j]] + " " + w[4]) if keys[j] in rec else w[4]
        out[site_names[i]] = rec
    return out, list(zip(hdr, keys))


def parse_overall(page):
    """Tabela 5.3.1.1.: one row per site, last three columns HS / ES-EP / ES specific."""
    ws = words(page)
    status = [w for w in ws if re.fullmatch(r"vdD|VD|D|U|DP|ND|L|VL", w[4]) and w[0] > 380]
    hs_x, es_x, sp_x = None, None, None
    for w in ws:
        if w[4] == "HS" and w[1] < 200:
            hs_x = (w[0] + w[2]) / 2
        if w[4] == "ES/EP" and w[1] < 200:
            es_x = (w[0] + w[2]) / 2
        if w[4] == "ES" and w[1] < 200 and w[0] > 450:
            sp_x = (w[0] + w[2]) / 2
    names = [w for w in ws if 290 < w[0] < 368 and w[1] > 140]
    anchors = sorted({round((w[1] + w[3]) / 2, 1) for w in status if abs((w[0] + w[2]) / 2 - es_x) < 15})
    out = []
    for cy in anchors:
        nm = " ".join(w[4] for w in sorted([w for w in names if abs((w[1] + w[3]) / 2 - cy) < 8], key=lambda w: (round(w[1]), w[0])))
        rec = {"name": nm, "y": cy}
        for w in status:
            wy = (w[1] + w[3]) / 2
            if abs(wy - cy) < 6:
                c = (w[0] + w[2]) / 2
                k = min((("hs", hs_x), ("es", es_x), ("spec", sp_x)), key=lambda kv: abs(kv[1] - c))[0]
                rec[k] = w[4]
        # VT code and type: columns at x ~ 290 and ~ 420
        vt = [w for w in ws if 185 < w[0] < 268 and abs((w[1] + w[3]) / 2 - cy) < 2.5]
        tp = [w for w in ws if 268 < w[0] < 292 and abs((w[1] + w[3]) / 2 - cy) < 2.5]
        if vt:
            rec["vt"] = " ".join(w[4] for w in sorted(vt, key=lambda w: w[0]))
        if tp:
            rec["type"] = tp[0][4]
        out.append(rec)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", default="2025")
    ap.add_argument("--pdf", default=None)
    ap.add_argument("--headers", action="store_true", help="print the parsed table headers")
    a = ap.parse_args()
    cfg = json.loads(CFG.read_text(encoding="utf-8"))[a.year]
    pdf = Path(a.pdf) if a.pdf else RAW / cfg["file"]
    doc = pymupdf.open(pdf)
    groups = cfg["groups"]
    sites: dict[str, dict] = {}
    for g, lst in groups.items():
        for i, s in enumerate(lst, start=1):
            sites[f"{g}:{i}"] = {"id": s["id"], "no": i, "group": g, "name": s["name"], "water": s["water"], "lonlat": [dms(s["dms"][1]), dms(s["dms"][0])],
                                 "classes": {}, "values": {}, "pages": []}

    problems: list[str] = []
    warnings: list[str] = []
    # overall status (Prilog 1)
    ov = parse_overall(doc[cfg["overall_page"] - 1])
    order = [k for g in ("river", "lake", "transitional", "coastal") for k in sites if k.startswith(g + ":")]
    named = [r for r in ov if r.get("es")]
    if len(named) != len(order):
        problems.append(f"overall table: {len(named)} rows with ES/EP, expected {len(order)}")
    for k, r in zip(order, named):
        s = sites[k]
        s["overall"] = {"hs": r.get("hs"), "es": r.get("es"), "spec": r.get("spec")}
        cfg_site = next(x for x in groups[s["group"]] if x["id"] == s["id"])
        if cfg_site.get("vt"):
            s["vt"], s["vt_type"] = cfg_site["vt"], cfg_site.get("vt_type")
        elif r.get("vt"):
            s["vt"] = r["vt"]
        if r.get("type") and not cfg_site.get("vt"):
            s["vt_type"] = r["type"]
        if not (set(norm(x) for x in r["name"].split()) & set(norm(x) for x in s["name"].replace("(", " ").replace(")", " ").split())):
            warnings.append(f"overall row '{r['name']}' matched to '{s['name']}' (check)")
        s["pages"].append(cfg["overall_page"])

    headers_seen = []
    for t in cfg["class_tables"]:
        page = doc[t["page"] - 1]
        y0, y1 = t["y"]
        g = t["group"]
        names = [f"{g}:{i}" for i in range(t.get("from", 1), t.get("from", 1) + t["rows"])]
        got, hdr = parse_class_table(page, y0, y1, names, numbered=g == "river")
        headers_seen.append((t["page"], "class", hdr))
        for k, rec in got.items():
            sites[k]["classes"].update(rec)
            sites[k]["pages"].append(t["page"])
        if len(got) != t["rows"]:
            problems.append(f"class table p{t['page']} {g}: {len(got)} rows, expected {t['rows']}")

    for t in cfg["value_tables"]:
        page = doc[t["page"] - 1]
        y0, y1 = t["y"]
        g = t["group"]
        got, extra, hdr = parse_value_table(page, y0, y1, [])
        headers_seen.append((t["page"], "values", hdr))
        if None in [k for _, k in hdr]:
            problems.append(f"value table p{t['page']} y{y0}: unknown header {[h for h, k in hdr if k is None]}")
        for no, rec in got.items():
            k = f"{g}:{no}"
            if k not in sites:
                problems.append(f"value table p{t['page']}: site number {no} not in group {g}")
                continue
            for p, v in rec.items():
                sites[k]["values"].setdefault(p, {}).update(v)
            sites[k]["pages"].append(t["page"])
        for no, e in extra.items():
            k = f"{g}:{no}"
            if k in sites:
                sites[k].update({kk: vv for kk, vv in e.items()})

    # hand-checked extras from the config (specific pollutants and metals, one sampling; verified against the PDF by eye)
    for sid, ex in cfg.get("specific", {}).items():
        hit = [s for s in sites.values() if s["id"] == sid]
        if not hit:
            problems.append(f"specific: unknown site {sid}")
            continue
        hit[0]["specific"] = ex

    out_sites = []
    for s in sites.values():
        # reservoirs (Pivsko) are rated by ecological POTENTIAL; the table prints "dbP" (dobar i bolji potencijal) under most classes
        if s["group"] == "lake" and (s.get("vt_type") or "").startswith("R"):
            s["class_kind"] = "potencijal"
            s["classes"] = {k: v.replace(" dbP", "").strip() for k, v in s["classes"].items()}
        s["pages"] = sorted(set(s["pages"]))
        # completeness: every triplet must have min, mean and max
        s["values"] = {p: v for p, v in s["values"].items() if any(x is not None for x in v.values())}
        for p, v in s["values"].items():
            if isinstance(v, dict) and "range" not in v and not all(x in v for x in ("min", "mean", "max")):
                problems.append(f"{s['id']} {p}: incomplete {v}")
        out_sites.append({k: v for k, v in s.items()})

    # bacteria counts: only the sites whose value tables carry them (transitional and coastal in 2025). No limit or class is
    # stored: the report gives none for these tables, so the page shows none. Sites without counts are listed nowhere and get
    # nothing filled in.
    bact_cfg = cfg.get("bacteria", {"keys": [], "limit": None, "note": ""})
    bacteria = {
        "keys": bact_cfg["keys"],
        "limit": bact_cfg.get("limit"),
        "note": bact_cfg.get("note", ""),
        "sites": [s["id"] for s in out_sites if any(k in s["values"] for k in bact_cfg["keys"])],
    }
    for k in bact_cfg["keys"]:
        if k not in cfg["params"]:
            problems.append(f"bacteria key {k} has no label/unit in params")

    meta = {
        "year": int(a.year),
        "bacteria": bacteria,
        "source": cfg["source"],
        "legend": cfg["legend"],
        "params": cfg["params"],
        "sampling": cfg["sampling"],
        "note": cfg["note"],
        "generated": __import__("datetime").date.today().isoformat(),
        "sites": out_sites,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"lab_{a.year}.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"sites: {len(out_sites)}, with values: {sum(1 for s in out_sites if s['values'])}, with classes: {sum(1 for s in out_sites if s['classes'])}, "
          f"with bacteria counts: {len(bacteria['sites'])} ({', '.join(bacteria['sites'])})")
    if a.headers:
        for h in headers_seen:
            print(h)
    for w in warnings:
        print("  note:", w)
    if problems:
        print("PROBLEMS:")
        for p in problems:
            print("  -", p)
        sys.exit(1)
    print("self-test ok")


if __name__ == "__main__":
    main()

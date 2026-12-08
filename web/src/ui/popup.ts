import type { CropConfig } from "../analysis/advice";
import type { Criterion, Zone, ZoneClass } from "../data/suitability";
import { classBand, confidenceTextV2, ratingClass, ratingRows, type CellText } from "../explain/classes";
import type { MultiPolygon } from "geojson";
import { formatArea, scoreBand, zoneLabels } from "../explain/templates";
import { weekAdvice, zoneAdvice } from "../explain/advice";
import { limitLine, spotLines } from "../explain/resultadvice";
import type { Outlook } from "../map/api";
import { classCss } from "../map/overlay";
import { todayInPodgorica } from "../map/parcel-feed";
import { loadSpotWeek } from "../map/spotweek";
import { outlookLines, WEATHER_CREDIT, WEATHER_DOWN } from "../explain/weather";
import { geoCard } from "./geo-card";
import { h } from "./dom";
import { kakoCrop, kakoZnamo } from "./kakoznamo";
import { advicePanel, saveBlock } from "./advice-panel";
import { latestOnly, STALE } from "./latest";
import { chillText, citation, cropIdByLabel, VARIETY_NOTE, varietyNotes, type VarietyTable } from "../explain/varieties";
import { GRAPE_GROUPS, grapeText } from "../explain/grapes";
import { parcelFold } from "./parcel-fold";
import { fetchData } from "../data/fetchData";

export interface ZoneCardInput {
  /** municipality name, shown top left */
  place: string;
  cropLabel: string;
  cropId: string;
  crop: CropConfig;
  areaM2: number;
  meanScore: number;
  zone: Zone | null; // null when the Python build did not list this zone (only the 1500 best are listed)
  /** score of the exact clicked cell (20 m), shown next to the area's mean; absent for a place picked from the list */
  pointScore?: number | null;
  /** where the week is read for; absent means no week block */
  spot?: { lon: number; lat: number };
  /** saves the clicked point as a Moja parcela parcel and opens it; false when the browser refuses storage. Absent in "Imam svoju parcelu" mode, which has its own save. */
  onSave?: () => boolean;
  /** "Imam svoju parcelu": the card is the advice panel for the clicked spot (needs spot and onSave) */
  panel?: boolean;
  /** municipality slug: names the parcele file for the "Parcele u ovoj zoni" fold */
  slug?: string;
  /** the zone's real outline (zonePolygon), what the parcel fold intersects with */
  zoneShape?: MultiPolygon;
  /** model v2: class words instead of score bands, rating rows, the limiting line (approved screen v2-zona-s1) */
  v2: ZoneV2;
}

export interface ZoneV2 {
  /** index.json criteria (Bosnian factor names) */
  criteria?: Criterion[];
  /** class of the zone (zoneStats cls) */
  zoneCls?: ZoneClass;
  /** class code of the clicked cell */
  pointCls?: number;
  /** extra lines of the clicked cell (its mask label) */
  cellLines?: string[];
  /** "U opštini X: vrlo pogodno ..." under the breakdown */
  areaLine?: string;
}

export type PopupSection = "verdict" | "limit" | "risk" | "week" | "save" | "why" | "varieties" | "kako";

/** Section order of the approved popup (design/pencil/exports/agri-advice-popup-*.png). */
export const popupOrder = (i: { inZone: boolean }): PopupSection[] =>
  i.inZone ? ["verdict", "limit", "risk", "week", "save", "why", "varieties", "kako"] : ["verdict", "why", "kako"];


const head = (place: string, onClose: () => void) => {
  const close = h("button", { class: "x", text: "Zatvori", attrs: { type: "button" } });
  close.addEventListener("click", onClose);
  return h("div", { class: "card-head" }, h("span", { class: "card-place", text: place }), close);
};

const label = (tone: "green" | "blue", text: string) => h("h4", { class: `pp-label pp-${tone}`, text });

const fold = (title: string, ...body: (Node | string)[]) =>
  h("details", { class: "pp-fold" }, h("summary", { text: title }), h("div", { class: "pp-fold-b" }, ...body));

const render = (order: PopupSection[], parts: Partial<Record<PopupSection, HTMLElement | null>>) =>
  order.map((k) => parts[k]).filter((x): x is HTMLElement => !!x);

/** "Danas i narednih dana" for the info panel of the result page (Open-Meteo). Fills in when the answer arrives, never blocks. */
export function weatherBlock(outlook: Promise<Outlook | null>, credit = true): HTMLElement {
  const box = h("section", { class: "wx" }, h("h4", { text: "Danas i narednih dana" }));
  const body = h("div", { class: "wx-body", attrs: { "aria-live": "polite" } }, h("p", { class: "fine", text: "Učitavamo vrijeme..." }));
  box.append(body);
  void outlook.then((o) => {
    body.replaceChildren(...(o ? [...outlookLines(o).map((t) => h("p", { text: t })), ...(credit ? [h("p", { class: "fine", text: WEATHER_CREDIT })] : [])] : [h("p", { class: "fine", text: WEATHER_DOWN })]));
  });
  return box;
}

const onlyWeek = latestOnly<string[] | null>();
/** A closed card must not paint a late answer. */
export const cancelSpotWeek = () => onlyWeek.cancel();
/** Week advice lines for a spot; null when the forecast is missing, STALE when a newer click took over before this one arrived. */
export const spotWeekLines = (lon: number, lat: number, cropId: string, load: typeof loadSpotWeek = loadSpotWeek) =>
  onlyWeek(load(lon, lat, cropId).then((d) => (d ? weekAdvice(d) : null), () => null));

function weekBlock(spot: { lon: number; lat: number }, cropId: string): HTMLElement {
  const body = h("div", { class: "pp-week", attrs: { "aria-live": "polite" } }, geoCard("load", "Učitavamo prognozu."));
  void spotWeekLines(spot.lon, spot.lat, cropId).then((lines) => {
    if (lines === STALE) return; // another spot was clicked meanwhile; this card is gone
    body.replaceChildren(...(lines ? [...lines.map((t) => h("p", { text: t })), h("p", { class: "fine", text: WEATHER_CREDIT })] : [geoCard("err", "Prognoza trenutno nije dostupna.")]));
  });
  return h("section", { class: "pp-sec" }, label("blue", "Ova sedmica ovdje"), body);
}

let varietiesP: Promise<VarietyTable | null> | undefined;
const loadVarieties = () =>
  (varietiesP ??= fetchData(import.meta.env.BASE_URL + "data/varieties.json")
    .then((r) => (r.ok ? (r.json() as Promise<VarietyTable>) : null))
    .catch(() => null));

const sourceLine = (t: VarietyTable, id: string, lead: string) => {
  const s = t.sources[id];
  const p = h("p", { class: "fine", text: `${lead}Izvor: ` });
  p.append(s?.url ? h("a", { text: citation(s), attrs: { href: s.url, target: "_blank", rel: "noopener" } }) : citation(s));
  return p;
};

/** "Sorte za ovo područje": sourced varieties for the crop; a chill verdict only where a source gives the need. Hidden until the table arrives and has something to say. */
export function varietyBlock(cropLabel: string, zone: Zone): HTMLElement {
  const box = h("details", { class: "pp-fold var", attrs: { hidden: "" } }, h("summary", { text: "Sorte za ovo područje" }));
  const inner = h("div", { class: "pp-fold-b" });
  box.append(inner);
  void loadVarieties().then((t) => {
    const crop = t && cropIdByLabel(t, cropLabel);
    if (!t || !crop) return box.remove();
    if (crop === "vinova_loza") {
      for (const g of GRAPE_GROUPS) {
        inner.append(h("h5", { text: g.title }));
        for (const v of g.grapes) {
          inner.append(h("div", { class: "zl zl-osm" }, h("p", { class: "zl-t", text: v.name }),
            h("p", { class: "fine", text: grapeText(v) + " Izvor: " }, h("a", { text: v.source, attrs: { href: v.url, target: "_blank", rel: "noopener" } }))));
        }
      }
      inner.append(h("p", { class: "fine", text: VARIETY_NOTE }));
      box.hidden = false;
      return;
    }
    const cp = zone.values?.chill_cp_p10 ?? null;
    const n = varietyNotes(t, crop, cp);
    if (!n.chill.length && !n.recorded.length) return box.remove();
    for (const l of n.chill) inner.append(h("div", { class: "zl" }, h("p", { class: "zl-t", text: chillText(l, cp!) }), sourceLine(t, l.source, "")));
    for (const g of n.recorded) {
      inner.append(h("div", { class: "zl zl-osm" }, h("p", { class: "zl-t", text: g.names.join(", ") }), sourceLine(t, g.source, `Gdje: ${g.where}. `)));
    }
    inner.append(h("p", { class: "fine", text: VARIETY_NOTE }));
    box.hidden = false;
  });
  return box;
}

/** Band words of a v2 zone and of the clicked cell (the class wins over the score, worst factor counts). */
const zoneBandV2 = (i: ZoneCardInput, v2: ZoneV2) => (v2.zoneCls ? classBand(v2.zoneCls) : null) ?? scoreBand(i.meanScore);
const pointBandV2 = (i: ZoneCardInput, v2: ZoneV2) => (v2.pointCls ? classBand(v2.pointCls) : null) ?? scoreBand(i.pointScore ?? i.meanScore);

/** One factor bar: the map's steps (85 orange, 95 amber) on the unrounded rating, the number rounded down so it never crosses an
 * edge the colour has not crossed, and a neutral colour for nepogodno (under 40). */
export function ratingBar(r: number): { label: string; color: string } {
  return { label: `${Math.floor(r)} od 100`, color: classCss(ratingClass(r), r) ?? "var(--muted)" };
}

/** "Zašto ova ocjena" of a model v2 zone: point against area, rating bars 0-100 in the class colours, labels, confidence, municipality. */
function zoneWhyV2(i: ZoneCardInput, v2: ZoneV2): HTMLElement {
  const body: HTMLElement[] = [];
  const zb = zoneBandV2(i, v2);
  body.push(h("p", { text: i.pointScore != null
    ? `Ocjena same tačke na koju ste kliknuli (ćelija 20 × 20 m): ${pointBandV2(i, v2)}. Prosjek označenog područja (${formatArea(i.areaM2)}) je ${zb}, a područje nikad nije veće od 400 × 400 m.`
    : `Prosjek označenog područja (${formatArea(i.areaM2)}): ${zb}.` }));
  if (!i.zone) {
    body.push(h("p", { text: "Ovo područje je premalo ili je daleko niže na listi, pa za njega nemamo detaljan raspis po osobinama." }));
  } else {
    const rows = h("div", { class: "fac" });
    for (const row of ratingRows(i.zone.rating_means ?? {}, v2.criteria).sort((a, b) => a.value - b.value)) {
      const r = row.value * 100;
      const b = ratingBar(r);
      const bar = h("i");
      bar.style.width = `${Math.round(r)}%`;
      bar.style.background = b.color;
      rows.append(h("div", { class: "f", attrs: { "data-level": row.level } },
        h("span", { class: "t" }, h("span", { text: row.label }), h("span", { class: "v mono", text: b.label })),
        h("span", { class: "bar" }, bar),
      ));
    }
    body.push(rows);
    for (const l of zoneLabels(i.zone)) {
      body.push(h("div", { class: `zl zl-${l.kind}` }, h("p", { class: "zl-t", text: l.title }), h("p", { class: "fine", text: l.text })));
    }
    body.push(h("p", { class: "fine", text: confidenceTextV2(i.zone.confidence) }));
  }
  if (v2.areaLine) body.push(h("p", { class: "fine", text: v2.areaLine }));
  return fold("Zašto ova ocjena", ...body);
}

/** The side card for a clicked zone: verdict and advice first, the maths and sources behind folds. */
export function zoneCard(i: ZoneCardInput, onClose: () => void): HTMLElement {
  const parcels = i.slug && i.zoneShape ? { slug: i.slug, zone: i.zoneShape } : undefined;
  const a = zoneAdvice({ cropLabel: i.cropLabel, cropId: i.cropId, score: i.meanScore, zone: i.zone, crop: i.crop, month: Number(todayInPodgorica().slice(5, 7)) });
  if (i.panel && i.spot && i.onSave) {
    const p = advicePanel({ cropId: i.cropId, doLines: spotLines(i.pointScore ?? i.meanScore, i.zone, i.v2.pointCls), limit: limitLine(i.zone, i.v2.criteria), spot: i.spot, onSave: i.onSave, parcels })
    return h("div", { class: "card-in" }, head(i.place, onClose), h("h3", { text: `${i.cropLabel} ovdje: ${pointBandV2(i, i.v2)}.` }), h("div", { class: "adv" }, ...p.body), h("div", { class: "adv-foot" }, ...p.foot, p.credit), zoneWhyV2(i, i.v2), ...(i.zone ? [varietyBlock(i.cropLabel, i.zone)] : []));
  }
  const limitText = limitLine(i.zone, i.v2.criteria);
  const risk = [a.riskLine, a.watchLine].filter((t): t is string => t !== null);
  const v2Lines = [limitText, ...(i.v2.cellLines ?? [])].filter((t): t is string => !!t);
  const parts = {
    verdict: h("h3", { text: `${i.cropLabel} ovdje: ${zoneBandV2(i, i.v2)}.` }),
    // approved screen v2-zona-s1: the limit is a plain line under the verdict, no label
    limit: v2Lines.length ? h("div", { class: "pp-lim" }, ...v2Lines.map((t) => h("p", { text: t }))) : null,
    risk: risk.length ? h("section", { class: "pp-sec" }, label("green", "Za ovu kulturu ovdje"), ...risk.map((t) => h("p", { text: t }))) : null,
    week: i.spot ? weekBlock(i.spot, i.cropId) : null,
    save: i.onSave ? h("div", {}, saveBlock(i.onSave), ...(parcels ? [parcelFold(parcels.slug, parcels.zone)] : [])) : null,
    why: zoneWhyV2(i, i.v2),
    varieties: i.zone ? varietyBlock(i.cropLabel, i.zone) : null,
    kako: kakoZnamo("agri-v2", kakoCrop(i.cropId)),
  };
  return h("div", { class: "card-in" }, head(i.place, onClose), ...render(popupOrder({ inZone: true }), parts));
}

/** The side card of a model v2 cell outside every zone (approved screens v2-izrezano, v2-izrezano-razlozi): a masked cell says why and
 * shows no score, an excluded crop says so and why, a scored cell gives its class words, its limit and its label. */
export function pointCardV2(i: { place: string; cropId: string; text: CellText; score: number | null; cls: number;
  /** "Imam svoju parcelu": the advice panel for this point (only with a score) */
  panel?: { spot: { lon: number; lat: number }; onSave: () => boolean } }, onClose: () => void): HTMLElement {
  const t = i.text;
  const lines = [...(t.text ? [t.text] : []), ...t.lines].map((x) => h("p", { text: x }));
  if (i.panel && t.band && i.score !== null) {
    const p = advicePanel({ cropId: i.cropId, doLines: spotLines(i.score, null, i.cls), limit: null, spot: i.panel.spot, onSave: i.panel.onSave });
    return h("div", { class: "card-in" }, head(i.place, onClose), h("h3", { text: t.title }), ...lines, h("div", { class: "adv" }, ...p.body), h("div", { class: "adv-foot" }, ...p.foot, p.credit));
  }
  return h("div", { class: "card-in short" }, head(i.place, onClose), h("div", { class: "pp-lim" }, h("h3", { text: t.title }), ...lines), kakoZnamo("agri-v2", kakoCrop(i.cropId)));
}

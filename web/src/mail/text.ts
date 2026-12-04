// Mail texts, fixed templates over our own numbers: confirmation, report and danger. Never products or doses.
// Text and HTML come from the same blocks, and every string is escaped in one place (html below).
import { FROST_SENSITIVE_MONTHS } from "../analysis/frost";
import type { YearSplit } from "../analysis/ndvi";
import type { ParcelDay } from "../analysis/parcelday";
import { alertLine } from "../explain/parcel";
import { weekLines } from "../explain/parcelday";
import { dayName, parcelReport } from "../explain/report";
import { ADVISOR_NOTE, dateList } from "../explain/warnings";
import { CROPS, MUNICIPALITIES } from "./catalog";
import { esc, everyDays, type Sub } from "./core";
import type { Hazard, HazardKind } from "./danger";
import type { Mail } from "./sender";

export interface Links { parcel: string; manage: string; privacy: string }
interface Block { title?: string; lines: string[] }
interface Action { label: string; href: string }

const n0 = (x: number) => String(Math.round(x)).replace("-", "−");
/** Crop and municipality from our own list: what a subject line shows, never the name the visitor typed. */
const placeTitle = (s: Pick<Sub, "crop_id" | "slug">) => `${CROPS[s.crop_id] ?? s.crop_id}, ${MUNICIPALITIES[s.slug] ?? s.slug}`;
const parcelTitle = (s: Pick<Sub, "name" | "crop_id" | "slug">) => s.name ?? placeTitle(s);

function html(title: string, blocks: Block[], actions: Action[]): string {
  const p = (t: string) => `<p style="margin:0 0 8px">${esc(t)}</p>`;
  const body = blocks.map((b) => (b.title ? `<h2 style="font-size:16px;margin:20px 0 6px">${esc(b.title)}</h2>` : "") + b.lines.map(p).join("")).join("");
  const links = actions.map((a) => `<p style="margin:14px 0 0"><a style="color:#0b5c3b" href="${esc(a.href)}">${esc(a.label)}</a></p>`).join("");
  return (
    `<!doctype html><html lang="bs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>` +
    `<body style="margin:0;background:#eef3ea;color:#10241a;font:16px/1.5 Verdana,sans-serif"><div style="max-width:600px;margin:0 auto;padding:24px 16px"><h1 style="font-size:21px;margin:0 0 12px">${esc(title)}</h1>${body}${links}</div></body></html>`
  );
}
const text = (title: string, blocks: Block[], actions: Action[]) =>
  [title, ...blocks.map((b) => [b.title, ...b.lines].filter(Boolean).join("\n")), ...actions.map((a) => `${a.label}:\n${a.href}`)].join("\n\n");

const compose = (to: string, subject: string, title: string, blocks: Block[], actions: Action[], headers?: Record<string, string>): Mail =>
  ({ to, subject, text: text(title, blocks, actions), html: html(title, blocks, actions), ...(headers ? { headers } : {}) });

const footer = (l: Links): Action[] => [{ label: "Otvori Moju parcelu", href: l.parcel }, { label: "Promijeni razmak ili se odjavi", href: l.manage }, { label: "Privatnost", href: l.privacy }];
/** RFC 8058: the inbox's own unsubscribe button sends a POST to this address. */
const oneClick = (l: Links) => ({ "List-Unsubscribe": `<${l.manage}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });

/** No text typed by the visitor here: anyone can type a stranger's address, so this mail must not carry a message for them. */
export function confirmMail(s: Pick<Sub, "email" | "crop_id" | "slug" | "interval_days" | "danger">, href: string, privacy: string): Mail {
  return compose(s.email, "Potvrdite obavještenja, GeoSavjet", "Potvrdite obavještenja", [
    { lines: [
      `Neko je na GeoSavjetu upisao ovu adresu za izvještaj o parceli (${placeTitle(s)}), ${everyDays(s.interval_days)}${s.danger ? ", uz upozorenje čim prognoza pokaže opasnost" : ""}.`,
      "Ako ste to vi, otvorite vezu i kliknite dugme Potvrdi. Veza važi 48 sati.",
      "Ako niste, ne morate ništa, bez potvrde ne šaljemo izvještaje, a adresu brišemo poslije 48 sati.",
    ] },
  ], [{ label: "Otvori stranicu za potvrdu", href }, { label: "Privatnost", href: privacy }]);
}

const NOT_SEEN = "Prognoza važi za šire područje, razliku u uvalama i dolinama ne vidimo.";

/** The site's lines without talk of method: the mail says what we see, and "ne vidimo" for the rest (copy voice, 2026-11-26). */
const PLAIN: [RegExp, string][] = [
  [/^Procjena(, prognoza)?: /, ""],
  [/, (?:palo je )?10 mm kiše ili više pri temperaturi.*$/, ". To je rizik od vremena, bolest na listu ne vidimo."],
  [/, što po Millsovoj tablici odgovara/, ", što odgovara"],
  [/nema upozorenja po našim pravilima/, "nema upozorenja na mraz ni vrućinu"],
  [/^Po našim pravilima nema vremenskog rizika od bolesti/, "Nema vremenskog rizika od bolesti koje pratimo"],
  [/^Za ovu kulturu još nemamo pravil.*$/, "Rizik od bolesti za ovu kulturu ne vidimo."],
  [/^nema dovoljno podataka o kiši i isparavanju za račun navodnjavanja\.$/, "Koliko vode treba ne vidimo, nedostaju podaci o kiši i isparavanju."],
  [/^Za račun vode nemamo kišu i isparavanje, ovo ne vidimo\.$/, "Kišu i isparavanje ne vidimo."],
  [/, oko \d+ % varijanti(?: prognoze)?/, ""],
  [/indeks rizika od pepelnice je \d+ od 100, (\S+)\./, "rizik od pepelnice je $1."],
  [/indeks pepelnice je/i, "rizik od pepelnice je"],
  [/^Pepelnica: indeks \d+ od 100\.$/, "Pepelnica."],
];
export const plain = (line: string) => {
  const s = PLAIN.reduce((t, [a, b]) => t.replace(a, b), line);
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const frostNoRule = (dates: string[], minC: number) => `Mraz moguć ${dateList(dates)}, do ${n0(minC)} °C (vazduh na 2 m). Koliko bi smetao ovoj kulturi ne vidimo.`;

export function reportMail(s: Sub, day: ParcelDay, ndvi: YearSplit | undefined, l: Links): Mail {
  const r = parcelReport({ parcel: { name: s.name ?? undefined, cropId: s.crop_id, cropLabel: CROPS[s.crop_id] ?? s.crop_id, municipality: MUNICIPALITIES[s.slug] ?? s.slug }, day, ndvi, diary: [] });
  const frost = day.warnings.warnings.find((w) => w.kind === "frost");
  // a crop without frost months must not be told that damage is unlikely
  const risk = r.risk.kind === "frost" && frost && !FROST_SENSITIVE_MONTHS[s.crop_id] ? frostNoRule(frost.dates, frost.extremeC ?? 0) : r.risk.text;
  const sec = (key: string) => r.sections.find((x) => x.key === key)!.lines.map(plain);
  return compose(s.email, `Izvještaj, ${placeTitle(s)}, ${r.dateLine}`, r.title, [
    { lines: [`${r.dateLine[0].toUpperCase()}${r.dateLine.slice(1)}`, plain(r.verdict)] },
    { title: "Glavni rizik", lines: [plain(risk)] },
    { title: "Šta uraditi danas", lines: sec("danas") },
    { title: "Kiša, isparavanje i zalivanje", lines: sec("voda") },
    { title: "Narednih 7 dana", lines: weekLines(day).map((w) => `${w.tag}: ${plain(w.text)}`) },
    { title: "Bolesti", lines: sec("zastita") },
    { title: "Stanje biljaka iz satelita", lines: sec("satelit") },
    // the server has no diary, so the line about "Zalio sam" is said for the mail
    { title: "Šta ne vidimo", lines: [r.cannotSee[0], NOT_SEEN, "Zalivanja upisana na sajtu ostaju u vašem pregledaču, pa ih u ovom mailu ne vidimo."] },
    { lines: ["Izvori: prognoza Open-Meteo, satelit Sentinel-2."] },
  ], footer(l), oneClick(l));
}

const HAZARD_TITLE: Record<HazardKind, string> = { frost: "Opasnost od mraza", rain: "Opasnost od jake kiše", heat: "Opasnost od vrućine", wind: "Opasnost od olujnog vjetra" };

export function dangerLines(h: Hazard, cropId: string): string[] {
  switch (h.kind) {
    case "frost": return [FROST_SENSITIVE_MONTHS[cropId] && h.alert ? alertLine(h.alert, cropId) : frostNoRule(h.dates, h.extreme), ADVISOR_NOTE];
    case "heat": return [h.alert ? alertLine(h.alert, cropId) : `Vrućina do ${n0(h.extreme)} °C.`, "Radove na parceli obavite ujutro."];
    case "rain": return [`Jaka kiša ${dateList(h.dates)}, do ${n0(h.extreme)} mm za dan.`, "Provjerite odvode, a radove na parceli ostavite za suh dan."];
    case "wind": return [`Olujni vjetar ${dateList(h.dates)}, udari do ${n0(h.extreme)} km/h.`, "Učvrstite ili sklonite ono što vjetar može odnijeti."];
  }
}

export function dangerMail(s: Sub, h: Hazard, l: Links): Mail {
  const title = HAZARD_TITLE[h.kind];
  return compose(s.email, `${title}, ${placeTitle(s)}`, title, [
    { lines: [parcelTitle(s), `Kada: ${h.dates.map(dayName).join("; ")}.`] },
    { lines: dangerLines(h, s.crop_id) },
    { title: "Šta ne vidimo", lines: [NOT_SEEN, "Grad i stanje na samoj parceli ne vidimo."] },
    { lines: ["Izvor: prognoza Open-Meteo."] },
  ], footer(l), oneClick(l));
}

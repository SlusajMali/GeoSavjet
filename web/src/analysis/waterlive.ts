// Official (non-satellite) water data for the Voda page: shapes, parsers and small pure helpers.
//   Morsko dobro / IBM Kotor   sea bathing water, official class per beach and sampling round      (lab, stvarni podaci)
//   ZHMS yearly report         river, lake and coastal lab parameters with official status classes (lab, stvarni podaci)
//   ZHMS hydrological stations water level and water temperature every 15 min                      (uživo, nekontrolisani)
// Nothing here invents or re-classifies a value: classes are copied from the publisher, numbers are shown as published.
// The same parsers run in the Pages Functions (functions/kupalista, functions/hidro) and in the tests.

/** Official bathing classes of Morsko dobro ("tezina" 1 to 4, 0 = not sampled), verbatim Montenegrin names of the source. */
export const BATHING_CLASS: Record<number, string> = { 0: "Nije uzorkovano", 1: "Odlična", 2: "Dobra", 3: "Zadovoljavajuća", 4: "Loša" };
const okCls = (c: number) => Number.isInteger(c) && c >= 0 && c <= 4;

export interface Round { rb: number; from: string; to: string }
/** One sample: ISO date, local time "HH:MM", class 1-4 */
export type RoundResult = [string, string, number];
export interface Beach { id: number; name: string; plaza?: string | null; muni: string; c: [number, number] | null; years: number[] }
export interface Sample {
  rb: number; date: string; time: string; cls: number;
  sea?: number | null; air?: number | null; sal?: number | null;
  weather?: string | null; wind?: string | null; waves?: string | null; rainBefore?: string | null; rainDay?: string | null;
  comment?: string | null; resampled?: { date: string; cls: number }[];
}
export interface BathingYear { rounds: Round[]; season: Record<string, number>; r: Record<string, Record<string, RoundResult>> }
export interface BathingFile {
  generated: string;
  source: Record<string, string>;
  classes: Record<string, string>;
  detailYear: number;
  beaches: Beach[];
  years: Record<string, BathingYear>;
}
export interface BathingDetailFile { year: number; generated: string; detail: Record<string, Sample[]> }

export interface LabValue { min?: number | { lt: number } | string | null; mean?: number | { lt: number } | string | null; max?: number | { lt: number } | string | null; range?: string }
export interface LabSite {
  id: string; no: number; group: "river" | "lake" | "transitional" | "coastal"; name: string; water: string; lonlat: [number, number];
  vt?: string; vt_type?: string; class_kind?: "potencijal";
  overall?: { hs: string | null; es: string | null; spec: string | null };
  classes: Record<string, string>;
  values: Record<string, LabValue>;
  dates?: string; temp_water?: string; temp_air?: string;
  pages: number[];
}
export interface LabFile {
  year: number;
  source: Record<string, string>;
  legend: Record<string, string>;
  params: Record<string, { label: string; unit: string; note?: string }>;
  sampling: { series: string[]; count: number; text: string };
  note: string;
  generated: string;
  /** which sites carry bacteria counts; limit is null when the report gives none (2025) */
  bacteria?: { keys: string[]; limit: Record<string, string | number> | null; note: string; sites: string[] };
  sites: LabSite[];
}

export interface HydroStation { name: string; water: string; lonlat: [number, number] | null }
export interface Links {
  stations: Record<string, HydroStation>;
  bodies: Record<string, { lab: string[]; hydro: string[]; bathing?: string }>;
}
/** [epoch ms of LOCAL wall time, value] as ZHMS sends it */
export type Pt = [number, number];
export interface HydroSeries { lastMs: number | null; V?: Pt[]; Tv?: Pt[]; nowV?: Pt | null; nowTv?: Pt | null; error?: string }
export interface HydroSnapshot { generated: string; source: Record<string, string>; disclaimer: string; stations: Record<string, HydroSeries> }

// ---------------------------------------------------------------- dates

const pad = (n: number) => String(n).padStart(2, "0");
/** "2026-09-29" -> "29. 9. 2026." */
export const dmy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d}. ${m}. ${y}.`; };
/** ZHMS epochs are local wall time written as if UTC: format them with UTC getters, no zone shift. */
export const zhmsTime = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}. u ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
/** "now" in the same local-as-UTC frame, for ages of ZHMS readings (Montenegro: UTC+1, summer UTC+2) */
export const localNowMs = (now = new Date()): number => {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  } catch {
    return now.getTime() - now.getTimezoneOffset() * 60_000;
  }
};

// ---------------------------------------------------------------- ZHMS live series

/** Parse the aws-graph-h.php page of one station: Data_h (hourly, about 2 weeks) and Data_m (15 min, about 24 h). */
export function parseZhmsSeries(html: string): { h: { V: Pt[]; Tv: Pt[] }; m: { V: Pt[]; Tv: Pt[] } } {
  const one = (name: string) => {
    const i = html.indexOf(`var ${name}=`);
    if (i < 0) return { V: [] as Pt[], Tv: [] as Pt[] };
    const end = html.indexOf("}}", i);
    const body = html.slice(i, end < 0 ? undefined : end);
    const kv = body.indexOf("V:["), kt = body.indexOf("Tv:[");
    const seg = (s: string) => [...s.matchAll(/\[(\d{12,13}),\s*(-?\d+(?:\.\d+)?)\]/g)].map((m) => [Number(m[1]), Number(m[2])] as Pt);
    return { V: kv >= 0 ? seg(body.slice(kv, kt > kv ? kt : undefined)) : [], Tv: kt >= 0 ? seg(body.slice(kt)) : [] };
  };
  return { h: one("Data_h"), m: one("Data_m") };
}

/** Reduce a parsed station page to what the page shows: last 7 days hourly plus the newest reading. */
export function compactSeries(p: ReturnType<typeof parseZhmsSeries>, days = 7): HydroSeries {
  const all = [...p.h.V, ...p.m.V, ...p.h.Tv, ...p.m.Tv].map((x) => x[0]);
  const lastMs = all.length ? Math.max(...all) : null;
  if (lastMs === null) return { lastMs: null, V: [], Tv: [], nowV: null, nowTv: null };
  const cut = lastMs - days * 86_400_000;
  const last = (a: Pt[]) => (a.length ? a[a.length - 1] : null);
  // the hourly series can end later than the 15-minute one (seen at Podgorica: 15-min ends 23:00, hourly 00:00): take the newer
  const newest = (a: Pt | null, b: Pt | null) => (a && b ? (b[0] > a[0] ? b : a) : a ?? b);
  return {
    lastMs,
    V: p.h.V.filter((x) => x[0] >= cut),
    Tv: p.h.Tv.filter((x) => x[0] >= cut),
    nowV: newest(last(p.m.V), last(p.h.V)),
    nowTv: newest(last(p.m.Tv), last(p.h.Tv)),
  };
}

export interface HydroSummary { now: Pt; min: number; max: number; n: number; days: number; ageH: number; stale: boolean; vs: "iznad" | "ispod" | "unutar" }
/**
 * The newest value against the range of the last days (no thresholds of ours: only "higher than any reading of the last 7 days",
 * "lower than any", or "inside the range"). stale = newest reading older than `staleH` hours.
 */
export function hydroSummary(series: Pt[], now: Pt | null | undefined, nowLocalMs: number, staleH = 6): HydroSummary | null {
  const pts = series.filter((p) => Number.isFinite(p[1]));
  const cur = now ?? pts[pts.length - 1];
  if (!cur) return null;
  const before = pts.filter((p) => p[0] < cur[0]);
  const vals = (before.length ? before : pts).map((p) => p[1]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = pts.length ? (cur[0] - pts[0][0]) / 86_400_000 : 0;
  const ageH = (nowLocalMs - cur[0]) / 3_600_000;
  return { now: cur, min, max, n: pts.length, days: Math.max(0, Math.round(span)), ageH, stale: ageH > staleH, vs: cur[1] > max ? "iznad" : cur[1] < min ? "ispod" : "unutar" };
}

// ---------------------------------------------------------------- Morsko dobro

const isoFromDmy = (s: string) => { const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s); return m ? `${m[3]}-${pad(+m[2])}-${pad(+m[1])}` : ""; };

/** getCalendarData -> rounds with ISO dates (the "for season" entry with a negative id is dropped). */
export function normaliseCalendar(j: unknown): Round[] {
  const data = (j as { data?: { id: number; tekst: string }[] })?.data ?? [];
  const out: Round[] = [];
  for (const c of data) {
    if (typeof c?.id !== "number" || c.id < 0) continue;
    const m = /\(([^)]*)\)/.exec(c.tekst ?? "");
    const [a, b] = (m?.[1] ?? "").split(" - ");
    const from = isoFromDmy(a ?? ""), to = isoFromDmy(b ?? "");
    if (from && to) out.push({ rb: c.id, from, to });
  }
  return out.sort((x, y) => x.rb - y.rb);
}

/** crtajMapu -> {beach id: [date, time, class]} plus the beaches themselves (centroid of the published polygon). */
export function normaliseRound(j: unknown): { results: Record<string, RoundResult>; beaches: Omit<Beach, "years">[] } {
  const rows = (j as { mjerenja?: Record<string, unknown>[] })?.mjerenja ?? [];
  const results: Record<string, RoundResult> = {};
  const beaches: Omit<Beach, "years">[] = [];
  for (const x of rows) {
    const id = Number(x.id), cls = Number(x.tezina);
    if (!Number.isFinite(id) || !okCls(cls)) continue;
    const date = isoFromDmy(String(x.datumUzorkovanja ?? ""));
    const time = /(\d{1,2}:\d{2})/.exec(String(x.vrijemeUzorkovanja ?? ""))?.[1] ?? "";
    if (date) results[String(id)] = [date, time, cls];
    beaches.push({ id, name: String(x.naziv ?? ""), plaza: (x.plaza as string) ?? null, muni: String(x.opstina ?? ""), c: centroidOfWkt(String(x.geometrija ?? "")) });
  }
  return { results, beaches };
}

/** dajRezultateUzorkovanja -> samples of one beach (field notes as the source writes them, Montenegrin session). */
export function normaliseBeach(j: unknown): Sample[] {
  const rows = (j as { mjerenja?: Record<string, unknown>[] })?.mjerenja ?? [];
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const out: Sample[] = [];
  for (const x of rows) {
    const cls = Number(x.tezina);
    const date = isoFromDmy(String(x.datumUzorkovanja ?? ""));
    if (!date || !okCls(cls)) continue;
    out.push({
      rb: Number(x.kalendar), date, time: /(\d{1,2}:\d{2})/.exec(String(x.vrijemeUzorkovanja ?? ""))?.[1] ?? "", cls,
      sea: num(x.temperaturaMora), air: num(x.temperaturaVazduha), sal: num(x.salinitet),
      weather: str(x.vremenskePrilike), wind: [str(x.vjetarSmjer), str(x.vjetarIntenzitet)].filter(Boolean).join(" ") || null, waves: str(x.talasi),
      rainBefore: str(x.kisaDanPrijeUzorkovanja), rainDay: str(x.kisaNaDanUzorkovanja), comment: str(x.komentar),
      resampled: ((x.ponovna as Record<string, unknown>[]) ?? []).map((p) => ({ date: isoFromDmy(String(p.datumUzorkovanja ?? "")), cls: Number(p.tezina) })).filter((p) => p.date && okCls(p.cls)),
    });
  }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** Centroid (vertex mean of the outer ring) of a WKT POLYGON, enough to place a marker. */
export function centroidOfWkt(w: string): [number, number] | null {
  const m = /POLYGON\s*\(\(([^)]*)\)/i.exec(w);
  if (!m) return null;
  const pts = m[1].split(",").map((p) => p.trim().split(/\s+/).map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite));
  if (!pts.length) return null;
  const ring = pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.slice(0, -1) : pts;
  const lon = ring.reduce((a, p) => a + p[0], 0) / ring.length, lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  return [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5];
}

export interface SeasonState {
  year: number;
  last: Round | null;
  /** a new round is due about 14 days after the last one (Morsko dobro samples about every 15 days in season): an ESTIMATE */
  nextEstimate: string | null;
  ended: boolean;
  /** no round at all yet this year */
  notStarted: boolean;
}
/** Where the bathing season stands on `todayIso`. The season runs from late May to the end of September or early October. */
export function seasonState(rounds: Round[], year: number, todayIso: string): SeasonState {
  const done = rounds.filter((r) => r.from <= todayIso).sort((a, b) => a.rb - b.rb);
  const last = done[done.length - 1] ?? null;
  const today = Date.parse(todayIso);
  const ty = Number(todayIso.slice(0, 4));
  const month = Number(todayIso.slice(5, 7));
  if (!last) return { year, last: null, nextEstimate: null, ended: ty > year || (ty === year && month >= 10), notStarted: ty === year && month < 10 };
  const sinceLast = (today - Date.parse(last.to)) / 86_400_000;
  const ended = ty > year || month >= 11 || (month >= 10 && sinceLast > 10) || sinceLast > 25;
  let nextEstimate: string | null = null;
  if (!ended) {
    const n = new Date(Date.parse(last.from) + 14 * 86_400_000);
    nextEstimate = n.toISOString().slice(0, 10);
  }
  return { year, last, nextEstimate, ended, notStarted: false };
}

/** Count of beaches per class in one round */
export function tally(results: Record<string, RoundResult>, ids?: Set<string>): Record<number, number> {
  const t: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const [id, r] of Object.entries(results)) if (!ids || ids.has(id)) t[r[2]] = (t[r[2]] ?? 0) + 1;
  return t;
}

/** Every published result of one beach over the years, oldest first: [year, rb, date, class] */
export function beachHistory(file: Pick<BathingFile, "years">, id: number | string): { year: number; rb: number; date: string; cls: number }[] {
  const out: { year: number; rb: number; date: string; cls: number }[] = [];
  for (const [y, yr] of Object.entries(file.years)) for (const [rb, res] of Object.entries(yr.r)) { const r = res[String(id)]; if (r) out.push({ year: Number(y), rb: Number(rb), date: r[0], cls: r[2] }); }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface BeachSummary {
  /** newest published class of the beach (any season), null when it has never been sampled */
  latest: { year: number; rb: number; date: string; cls: number } | null;
  /** whole days between the newest sampling and `todayIso` */
  ageDays: number | null;
  /** the last `n` seasons that have a result for this beach, oldest first; cls = official season class (null when not published) */
  seasons: { year: number; cls: number | null; results: { date: string; cls: number }[] }[];
}
/** Newest official result and the last seasons of one beach. Only copies what Morsko dobro published, never combines or rates. */
export function beachSummary(file: Pick<BathingFile, "years">, id: number | string, todayIso: string, n = 3): BeachSummary {
  const hist = beachHistory(file, id);
  const l = hist[hist.length - 1];
  const years = [...new Set(hist.map((h) => h.year))].sort((a, b) => a - b).slice(-n);
  return {
    latest: l ?? null,
    ageDays: l ? Math.max(0, Math.round((Date.parse(todayIso.slice(0, 10)) - Date.parse(l.date.slice(0, 10))) / 86_400_000)) : null,
    seasons: years.map((year) => ({ year, cls: file.years[String(year)]?.season?.[String(id)] ?? null, results: hist.filter((h) => h.year === year).map((h) => ({ date: h.date, cls: h.cls })) })),
  };
}

// ---------------------------------------------------------------- lab (ZHMS yearly report)

export const labSitesFor = (bodyId: string, links: Links | null, lab: LabFile | null): LabSite[] => {
  if (!links || !lab) return [];
  const ids = links.bodies[bodyId]?.lab ?? [];
  return ids.map((id) => lab.sites.find((s) => s.id === id)).filter((s): s is LabSite => !!s);
};

/** A published number as text: comma decimal, "<0,5" stays "<0,5", missing = "nije mjereno". */
export function fmtLab(v: LabValue[keyof LabValue] | undefined): string {
  if (v === undefined || v === null) return "nije objavljeno";
  if (typeof v === "string") return v;
  if (typeof v === "object") return `<${String(v.lt).replace(".", ",")}`;
  return String(v).replace(".", ",");
}

/** Class code -> words from the report legend ("vd" -> "vrlo dobar"); unknown codes stay as printed. */
export const classWord = (code: string | null | undefined, legend: Record<string, string>) =>
  !code ? "" : code.split(/\s+/).map((c) => legend[c] ?? c).join(" / ");

/** Lab parameters in the order the page lists them (the ones people ask about first). */
export const LAB_ORDER = ["o2", "o2pct", "bod5", "cod", "ph", "turb", "secchi", "no3", "no2", "nh4", "tn", "opo4", "tpo4", "fe", "tss", "toc", "cond", "sal", "cl", "so4", "temp", "alk", "hard", "ca", "mg", "na", "k", "hco3", "dry"] as const;

// ---------------------------------------------------------------- "new since your last visit"

/**
 * Compare what the visitor saw last time with what is there now. Each source gives a stamp (latest round, newest live reading,
 * report year); only stamps that grew count as new. Pure: storage is the caller's job (in a try/catch).
 */
export function newSince(prev: Record<string, string> | null, now: Record<string, string>): string[] {
  if (!prev) return [];
  return Object.keys(now).filter((k) => prev[k] !== undefined && now[k] > prev[k]);
}

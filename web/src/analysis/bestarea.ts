// Facts about where each crop does best, for GEO's tip on the landing page. Pure maths on the per-municipality summaries
// (<suitability folder>/<crop>/<slug>.json; model v2: good_area_ha = summary.s1_area_ha + s2_area_ha) plus two numbers the
// build script reads from the grids: the municipality's land area and the mean score of its S1 and S2 cells. The build script
// web/scripts/best-areas.ts runs this once and writes the tiny table <suitability folder>/best.json.

/** The "note" of best.json: what the table is, in one plain line (model v2 has no weights). */
export const BEST_NOTE =
  "procjena: po kulturi opština s najviše pogodne površine (vrlo pogodno i pogodno uz ograničenja, granice iz izvora za svaku kulturu) i nekoliko činjenica za GEO savjet (largest, score = prosječna ocjena pogodnih ćelija, share = % površine opštine, north, coast, second = druga po površini kad sve ostale navode istu opštinu)";

export interface AreaSummaryRow {
  crop: string;
  /** municipality slug, for example "berane" */
  municipality: string;
  /** hectares the model rates as suitable; null or missing counts as 0 */
  good_area_ha: number | null | undefined;
}

export interface BestArea {
  crop: string;
  municipality: string;
  good_area_ha: number;
}

/** One row per crop and municipality, with what the grid adds. */
export interface CropMuniRow extends AreaSummaryRow {
  /** hectares inside the municipality that have a score at all (the grid's non-empty cells) */
  land_ha: number;
  /** mean score (0..100) of the good cells, null when there are none */
  good_mean_score: number | null;
}

export type FactKind = "largest" | "score" | "share" | "north" | "coast" | "second";

export interface CropFact {
  kind: FactKind;
  municipality: string;
  /** largest/north/coast/second: hectares; score: mean score 0..100; share: percent of the municipality's land */
  value: number;
}

/** Municipalities by region, for the "alternative" facts. Central ones (Podgorica, Nikšić, Danilovgrad, Cetinje) are in neither. */
export const COAST = ["bar", "budva", "herceg_novi", "kotor", "tivat", "ulcinj"] as const;
export const NORTH = [
  "andrijevica", "berane", "bijelo_polje", "gusinje", "kolasin", "mojkovac", "petnjica",
  "plav", "pljevlja", "pluzine", "rozaje", "savnik", "zabljak",
] as const;

/** A score, a share or an alternative only means something on a real amount of land: below this a few hundred hectares
 *  of frost-pocket or canyon cells could "win" (vine in Kolašin had 186 ha and the best mean score at 100 ha). */
export const MIN_FACT_HA = 500;

const ha = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * For every crop, the municipality with the largest suitable area. Crops whose largest area is 0 (or less than
 * minHa) are left out, so the caller can say honestly that nothing was found. Ties go to the alphabetically first slug,
 * so the result never depends on file order.
 */
export function bestByCrop(rows: readonly AreaSummaryRow[], minHa = 0): Record<string, BestArea> {
  const out: Record<string, BestArea> = {};
  for (const r of rows) {
    const a = ha(r.good_area_ha);
    if (a <= 0 || a < minHa) continue;
    const cur = out[r.crop];
    if (!cur || a > cur.good_area_ha || (a === cur.good_area_ha && r.municipality < cur.municipality)) {
      out[r.crop] = { crop: r.crop, municipality: r.municipality, good_area_ha: r2(a) };
    }
  }
  return out;
}

/** The row with the highest key; ties go to the alphabetically first slug. */
function top<T extends CropMuniRow>(rows: readonly T[], key: (r: T) => number): T | undefined {
  let best: T | undefined;
  for (const r of rows) {
    if (!best || key(r) > key(best) || (key(r) === key(best) && r.municipality < best.municipality)) best = r;
  }
  return best;
}

/**
 * Up to five true statements per crop, in a fixed order: the largest suitable area, the best mean score of the good
 * land, the largest share of the municipality's land, and the largest area in the crop's own region (north for the
 * northern fruit, coast for the southern crops and vine) when that place is not already named by the largest-area fact.
 * When all of these name one place (olive: Ulcinj), the second largest suitable area is added so GEO has two places.
 * Score, share and the regional fact need at least minHa of good land. Crops with no suitable land anywhere get an empty list.
 */
export function cropFacts(
  rows: readonly CropMuniRow[],
  regions: Readonly<Record<string, "north" | "south" | "all">> = {},
  minHa = MIN_FACT_HA,
): Record<string, CropFact[]> {
  const byCrop = new Map<string, CropMuniRow[]>();
  for (const r of rows) {
    if (!byCrop.has(r.crop)) byCrop.set(r.crop, []);
    byCrop.get(r.crop)!.push(r);
  }
  const out: Record<string, CropFact[]> = {};
  for (const [crop, all] of byCrop) {
    const facts: CropFact[] = [];
    const good = all.filter((r) => ha(r.good_area_ha) > 0);
    const largest = top(good, (r) => ha(r.good_area_ha));
    if (largest) facts.push({ kind: "largest", municipality: largest.municipality, value: r2(ha(largest.good_area_ha)) });

    const big = good.filter((r) => ha(r.good_area_ha) >= minHa);
    const scored = top(big.filter((r) => r.good_mean_score !== null), (r) => r.good_mean_score!);
    if (scored) facts.push({ kind: "score", municipality: scored.municipality, value: r1(scored.good_mean_score!) });
    const shared = top(big.filter((r) => r.land_ha > 0), (r) => ha(r.good_area_ha) / r.land_ha);
    if (shared) facts.push({ kind: "share", municipality: shared.municipality, value: r1((100 * ha(shared.good_area_ha)) / shared.land_ha) });

    const kind: FactKind = regions[crop] === "north" ? "north" : "coast";
    const set: readonly string[] = kind === "north" ? NORTH : COAST;
    const alt = top(big.filter((r) => set.includes(r.municipality)), (r) => ha(r.good_area_ha));
    if (alt && alt.municipality !== largest?.municipality) facts.push({ kind, municipality: alt.municipality, value: r2(ha(alt.good_area_ha)) });
    if (new Set(facts.map((f) => f.municipality)).size === 1) {
      const second = top(big.filter((r) => r.municipality !== largest!.municipality), (r) => ha(r.good_area_ha));
      if (second) facts.push({ kind: "second", municipality: second.municipality, value: r2(ha(second.good_area_ha)) });
    }
    out[crop] = facts;
  }
  return out;
}

/** Bosnian crop names in the accusative, as the tip needs them: "Za jabuku ...". */
const CROP_ACC: Record<string, string> = {
  vinova_loza: "vinovu lozu",
  maslina: "maslinu",
  jabuka: "jabuku",
  sljiva: "šljivu",
  kruska: "krušku",
  dunja: "dunju",
  breskva: "breskvu",
  tresnja: "trešnju",
  kajsija: "kajsiju",
  orah: "orah",
  lijeska: "lijesku",
  smokva: "smokvu",
  nar: "nar",
  mandarina: "mandarinu",
};

/** "where": municipality names in the locative with their preposition ("u Pljevljima", "na Cetinju"). */
const LOC: Record<string, string> = {
  andrijevica: "u Andrijevici", bar: "u Baru", berane: "u Beranama", bijelo_polje: "u Bijelom Polju", budva: "u Budvi",
  cetinje: "na Cetinju", danilovgrad: "u Danilovgradu", gusinje: "u Gusinju", herceg_novi: "u Herceg Novom",
  kolasin: "u Kolašinu", kotor: "u Kotoru", mojkovac: "u Mojkovcu", niksic: "u Nikšiću", petnjica: "u Petnjici",
  plav: "u Plavu", pljevlja: "u Pljevljima", pluzine: "u Plužinama", podgorica: "u Podgorici", rozaje: "u Rožajama",
  savnik: "u Šavniku", tivat: "u Tivtu", ulcinj: "u Ulcinju", zabljak: "na Žabljaku",
};

/** "u Pljevljima", or "u opštini <name>" for a slug we have no locative for. */
export function whereIn(slug: string, name: string | undefined): string {
  return LOC[slug] ?? `u opštini ${name ?? slug}`;
}

/** Municipality names that change in the accusative ("Izaberi Podgoricu"); every other name stays as it is. */
const ACC: Record<string, string> = { andrijevica: "Andrijevicu", budva: "Budvu", petnjica: "Petnjicu", podgorica: "Podgoricu", zeta: "Zetu" };

export function whomAcc(slug: string, name: string): string {
  return ACC[slug] ?? name;
}

/** Hectares rounded to a sensible step and written with a dot between thousands: 34.900 ha. */
export function fmtHa(v: number): string {
  const step = v >= 1000 ? 100 : v >= 100 ? 10 : 1;
  return String(Math.round(v / step) * step).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** The line GEO says for one fact. Every line ends with "(procjena)": these are model estimates, not measurements. */
export function factTip(crop: string, f: CropFact, name: string | undefined): string {
  const acc = CROP_ACC[crop] ?? crop;
  const loc = whereIn(f.municipality, name);
  switch (f.kind) {
    case "largest":
      return `Za ${acc} je najviše pogodne površine ${loc}, oko ${fmtHa(f.value)} ha (procjena).`;
    case "score":
      return `Za ${acc} pogodno zemljište ${loc} ima najbolju prosječnu ocjenu, ${Math.round(f.value)} od 100 (procjena).`;
    case "share":
      return `Za ${acc} je ${loc} najveći udio pogodnog zemljišta, oko ${Math.max(1, Math.round(f.value))}% opštine (procjena).`;
    case "north":
      return `Na sjeveru je za ${acc} najviše pogodne površine ${loc}, oko ${fmtHa(f.value)} ha (procjena).`;
    case "coast":
      return `Na primorju je za ${acc} najviše pogodne površine ${loc}, oko ${fmtHa(f.value)} ha (procjena).`;
    case "second":
      return `Za ${acc} je druga po pogodnoj površini opština ${name ?? f.municipality}, oko ${fmtHa(f.value)} ha (procjena).`;
  }
}

/** The honest line when the model finds nothing for a crop. */
export function noAreaTip(crop: string): string {
  return `Za ${CROP_ACC[crop] ?? crop} model trenutno ne nalazi pogodnu površinu (procjena).`;
}

/** The line for a crop that is on the grid but has no model yet. */
export function soonTip(crop: string): string {
  return `Za ${CROP_ACC[crop] ?? crop} model još nije gotov, stiže uskoro.`;
}

/** Older single-line tip (largest area only). Kept for callers that only have the best-area row. */
export function bestAreaTip(crop: string, best: BestArea | undefined, name: string | undefined): string {
  if (!best || !name) return noAreaTip(crop);
  return factTip(crop, { kind: "largest", municipality: best.municipality, value: best.good_area_ha }, name);
}

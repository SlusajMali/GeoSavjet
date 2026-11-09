// Which municipality has the most suitable area for each crop. Pure maths on the per-municipality summaries
// (web/public/data/suitability/<crop>/<slug>.json, field summary.good_area_ha). The build script web/scripts/best-areas.ts
// runs it once and writes the tiny table web/public/data/suitability/best.json that the landing page reads.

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

/**
 * For every crop, the municipality with the largest suitable area. Crops whose largest area is 0 (or less than
 * minHa) are left out, so the caller can say honestly that nothing was found. Ties go to the alphabetically first slug,
 * so the result never depends on file order.
 */
export function bestByCrop(rows: readonly AreaSummaryRow[], minHa = 0): Record<string, BestArea> {
  const out: Record<string, BestArea> = {};
  for (const r of rows) {
    const ha = typeof r.good_area_ha === "number" && Number.isFinite(r.good_area_ha) ? r.good_area_ha : 0;
    if (ha <= 0 || ha < minHa) continue;
    const cur = out[r.crop];
    if (!cur || ha > cur.good_area_ha || (ha === cur.good_area_ha && r.municipality < cur.municipality)) {
      out[r.crop] = { crop: r.crop, municipality: r.municipality, good_area_ha: Math.round(ha * 100) / 100 };
    }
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
};

/** The short line GEO says over a crop tile. `name` is the municipality's display name. */
export function bestAreaTip(crop: string, best: BestArea | undefined, name: string | undefined): string {
  const acc = CROP_ACC[crop] ?? crop;
  if (!best || !name) return `Za ${acc} model trenutno ne nalazi pogodnu površinu (procjena).`;
  return `Za ${acc} najviše pogodne površine ima ${name} (procjena).`;
}

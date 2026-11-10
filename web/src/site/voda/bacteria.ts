// Bacteria counts from the ZHMS yearly lab report, shown inside the Laboratorija block of the Voda page.
// Only sites whose report tables carry the counts get numbers; every other water gets the same plain sentence.
// Nothing is filled, averaged or inferred, and no limit is shown unless the data file stores one (2025: it stores none,
// because the report prints no limit or class next to these counts).
import { fmtLab, type LabFile, type LabSite, type LabValue } from "../../analysis/waterlive";

export const BACT_NONE = "Nemamo informacija za sada.";
export const BACT_LABEL = "stvarni podaci, ZHMS 2025, uz saglasnost";
/** fallback order when an older file has no meta.bacteria */
const DEFAULT_KEYS = ["ecoli", "entero", "coli_faecal", "coli_total", "count_total"];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A published count as text: "1683" -> "1 683" (narrow no-break space), "<2" stays, anything missing or broken = "nije objavljeno". */
export function fmtCount(v: LabValue[keyof LabValue] | undefined): string {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "nije objavljeno";
    if (Number.isInteger(v) && Math.abs(v) >= 1000) return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }
  return fmtLab(v);
}

/** "20/06-07/11" (report text) -> "od 20. 6. do 7. 11. 2025." */
function period(dates: string | undefined, year: number): string {
  const m = dates?.match(/^(\d{1,2})\/(\d{1,2})-(\d{1,2})\/(\d{1,2})$/);
  return m ? `od ${+m[1]}. ${+m[2]}. do ${+m[3]}. ${+m[4]}. ${year}.` : `u ${year}.`;
}

/** Keys of the bacteria parameters a site really has (min, mean or max published), in the file's order. */
export function bacteriaKeys(site: LabSite, lab: LabFile): string[] {
  const keys = lab.bacteria?.keys ?? DEFAULT_KEYS;
  return keys.filter((k) => { const v = site.values[k]; return !!v && [v.min, v.mean, v.max].some((x) => x !== undefined && x !== null); });
}

/**
 * The "Bakterije" part of the Laboratorija block for one water body.
 * sites: the ZHMS sites linked to the body (may be empty). lab: the loaded file (null = not loaded; the caller already
 * says the file failed, so we add nothing).
 */
export function bacteriaHtml(sites: LabSite[], lab: LabFile | null): string {
  if (!lab) return "";
  const withCounts = sites.map((s) => ({ s, keys: bacteriaKeys(s, lab) })).filter((x) => x.keys.length);
  const limit = lab.bacteria?.limit ?? null;
  const head = `<h4>Bakterije u vodi <span class="chip sm real">${BACT_LABEL}</span></h4>`;
  if (!withCounts.length) return `<div class="bact">${head}<p class="ev-none bact-none">${BACT_NONE}</p></div>`;
  const tables = withCounts.map(({ s, keys }) => {
    const rows = keys.map((k) => {
      const p = lab.params[k] ?? { label: k, unit: "" };
      const v = s.values[k];
      // a stored limit is shown only for the parameter it belongs to; an empty cell never gets a typed-in number
      const lim = limit ? `<td>${limit[k] !== undefined ? esc(String(limit[k])) : "-"}</td>` : "";
      return `<tr><th scope="row">${esc(p.label)}${p.unit ? ` <i>${esc(p.unit)}</i>` : ""}</th><td>${esc(fmtCount(v.min))}</td><td>${esc(fmtCount(v.mean))}</td><td>${esc(fmtCount(v.max))}</td>${lim}</tr>`;
    }).join("");
    const limHead = limit ? `<th scope="col">granica</th>` : "";
    return `<div class="bact-site"><p class="bact-where"><b>${esc(s.water)}, ${esc(s.name)}</b> <span class="src">uzorci ${period(s.dates, lab.year)}</span></p>
      <div class="tw"><table class="lt" aria-label="Bakterije, ${esc(s.water)}, ${esc(s.name)}, ${lab.year}."><thead><tr><th scope="col">Broj bakterija</th><th scope="col">najmanje</th><th scope="col">srednje</th><th scope="col">najviše</th>${limHead}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }).join("");
  const noLimit = limit ? "" : " Izvještaj uz ove brojeve ne navodi ocjenu ni graničnu vrijednost, pa je ni mi ne prikazujemo.";
  return `<div class="bact">${head}${tables}
    <p class="ev-src">Najmanja, srednja i najveća vrijednost iz ${lab.sampling.count} uzorkovanja ZHMS na mjernom mjestu, ne na kupalištu, pa se ne mogu porediti s ocjenama kupališta.${noLimit}</p></div>`;
}

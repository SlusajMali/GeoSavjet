// "Jezera i rijeke": the ZHMS annual report values exactly as published (min, mean, max of the year), one row per measuring point.
// Nothing is computed. A class is shown only where the report states one.
import { classWord, fmtLab, type LabFile, type LabSite } from "../../analysis/waterlive";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const KEYS = ["o2", "bod5", "ph", "tpo4", "no3"] as const;

function cell(s: LabSite, k: string): string {
  const v = s.values[k];
  if (!v) return `<td class="na">nije u tabeli</td>`;
  if (v.range) return `<td>${esc(v.range)}</td>`;
  return `<td><b>${esc(fmtLab(v.mean))}</b> <i>${esc(fmtLab(v.min))} do ${esc(fmtLab(v.max))}</i></td>`;
}

function rows(sites: LabSite[], lab: LabFile): string {
  return sites.map((s) => {
    const es = s.overall?.es;
    const kind = s.class_kind === "potencijal" ? "ekološki potencijal" : "ekološki status";
    return `<tr><th scope="row">${esc(s.water)}, ${esc(s.name)}</th>${KEYS.map((k) => cell(s, k)).join("")}<td class="cls">${es ? `${esc(classWord(es, lab.legend))} <i>${kind}</i>` : `<span class="na">nije navedena</span>`}</td></tr>`;
  }).join("");
}

export function annualHtml(lab: LabFile): string {
  const fresh = lab.sites.filter((s) => s.group === "lake" || s.group === "river");
  const lakes = fresh.filter((s) => s.group === "lake");
  const rivers = fresh.filter((s) => s.group === "river");
  const head = `<thead><tr><th scope="col">Mjerno mjesto</th>${KEYS.map((k) => `<th scope="col">${esc(lab.params[k].label)}${lab.params[k].unit ? ` <i>${esc(lab.params[k].unit)}</i>` : ""}</th>`).join("")}<th scope="col">Ocjena ZHMS</th></tr></thead>`;
  const part = (title: string, list: LabSite[]) => `<h3>${title}</h3><div class="tw"><table class="lt ann-t">${head}<tbody>${rows(list, lab)}</tbody></table></div>`;
  return `<p class="lead">Ovo su vrijednosti iz godišnjeg izvještaja ZHMS za ${lab.year}. godinu, prepisane onako kako su objavljene: srednja vrijednost godine, a kraj nje najmanja i najveća. Ocjenu prikazujemo samo gdje je izvještaj daje. Češći laboratorijski podaci za jezera i rijeke nisu objavljeni, izvještaj izlazi jednom godišnje.</p>
  <p class="ann-lab"><span class="chip sm real">stvarni podaci, ZHMS, godišnji izvještaj ${lab.year}</span> <span class="sub">uzorkovanje ${lab.year}: ${esc(lab.sampling.series.join("; "))}</span></p>
  <details class="more ann-more"><summary>Prikaži ${fresh.length} mjernih mjesta (${lakes.length} na jezerima, ${rivers.length} na rijekama)</summary>${part("Jezera", lakes)}${part("Rijeke", rivers)}</details>
  <p class="ev-src">Izvor: <a class="u" href="${esc(lab.source.url)}" target="_blank" rel="noopener">${esc(lab.source.name)}</a>, objavljen ${esc(lab.source.published)}, ${esc(lab.source.permission ?? "")}.</p>`;
}

// "Jezera i rijeke": the ZHMS annual report values exactly as published (min, mean, max of the year), one row per measuring point.
// Nothing is computed. A class is shown only where the report states one.
import { classWord, dmy, fmtLab, type LabFile, type LabSite } from "../../analysis/waterlive";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const KEYS = ["o2", "bod5", "ph", "tpo4", "no3"] as const;
/** plain-language meaning of each column, general reference knowledge (not text from the ZHMS report) */
const PLAIN: Record<(typeof KEYS)[number], string> = {
  o2: "kiseonik kojim dišu ribe i ostali živi svijet u vodi; što je niži, to je voda lošije stanja.",
  bod5: "koliko kiseonika organske materije potroše za pet dana; veća vrijednost znači više organskog opterećenja, na primjer od otpadnih voda.",
  ph: "kiselost vode; 7 je neutralno, a prirodne vode su obično između 6,5 i 8,5.",
  tpo4: "hranjiva koja potiču rast algi; više ih ima gdje se ulivaju otpadne vode ili đubrivo.",
  no3: "azotna hranjiva, također iz đubriva i otpadnih voda; u većoj količini potiču rast algi.",
};

function cell(s: LabSite, k: string, lab: LabFile): string {
  const v = s.values[k];
  const dl = `data-l="${esc(lab.params[k].label)}"`;
  if (!v) return `<td ${dl} class="na"><span>nije u tabeli</span></td>`;
  if (v.range) return `<td ${dl}><span>${esc(v.range)}</span></td>`;
  return `<td ${dl}><span><b>${esc(fmtLab(v.mean))}</b> <i>${esc(fmtLab(v.min))} do ${esc(fmtLab(v.max))}</i></span></td>`;
}

function rows(sites: LabSite[], lab: LabFile): string {
  return sites.map((s) => {
    const es = s.overall?.es;
    const kind = s.class_kind === "potencijal" ? "ekološki potencijal" : "ekološki status";
    return `<tr><th scope="row">${esc(s.water)}, ${esc(s.name)}</th>${KEYS.map((k) => cell(s, k, lab)).join("")}<td class="cls" data-l="Ocjena ZHMS"><span>${es ? `${esc(classWord(es, lab.legend))} <i>${kind}</i>` : `<span class="na">nije navedena</span>`}</span></td></tr>`;
  }).join("");
}

export function annualHtml(lab: LabFile): string {
  const fresh = lab.sites.filter((s) => s.group === "lake" || s.group === "river");
  const lakes = fresh.filter((s) => s.group === "lake");
  const rivers = fresh.filter((s) => s.group === "river");
  const head = `<thead><tr><th scope="col">Mjerno mjesto</th>${KEYS.map((k) => `<th scope="col">${esc(lab.params[k].label)}${lab.params[k].unit ? ` <i>${esc(lab.params[k].unit)}</i>` : ""}</th>`).join("")}<th scope="col">Ocjena ZHMS</th></tr></thead>`;
  const part = (title: string, list: LabSite[]) => `<h3>${title}</h3><div class="tw"><table class="lt ann-t">${head}<tbody>${rows(list, lab)}</tbody></table></div>`;
  const plain = `<dl class="ann-plain">${KEYS.map((k) => `<div><dt>${esc(lab.params[k].label.replace(/ \(.*\)/, ""))}</dt><dd>${PLAIN[k]}</dd></div>`).join("")}</dl><p class="sub ann-plain-n">Objašnjenja su opšta, nisu iz izvještaja.</p>`;
  return `<p class="lead">Ovo su vrijednosti iz godišnjeg izvještaja ZHMS za ${lab.year}. godinu, prepisane onako kako su objavljene: srednja vrijednost godine, a kraj nje najmanja i najveća. Ocjenu prikazujemo samo gdje je izvještaj daje. Češći laboratorijski podaci za jezera i rijeke nisu objavljeni, izvještaj izlazi jednom godišnje.</p>
  <p class="ann-lab"><span class="chip sm real">stvarni podaci, ZHMS, godišnji izvještaj ${lab.year}</span> <span class="sub">uzorkovanje ${lab.year}: ${esc(lab.sampling.series.join("; "))}</span></p>
  ${plain}
  <details class="more ann-more"><summary>Prikaži ${fresh.length} mjernih mjesta (${lakes.length} na jezerima, ${rivers.length} na rijekama)</summary>${part("Jezera", lakes)}${part("Rijeke", rivers)}</details>
  <p class="ev-src">Izvor: <a class="u" href="${esc(lab.source.url)}" target="_blank" rel="noopener">${esc(lab.source.name)}</a>, objavljen ${esc(dmy(lab.source.published))}, ${esc(lab.source.permission ?? "")}.</p>`;
}

// Moja parcela "Danas": the daily report (template text from explain/report), split into the verdict for the Danas lead
// and the full report body for its "Više" fold. Text and numbers come from explain/report; this file only renders.
import { parcelReport } from "../explain/report";
import type { StepContext } from "./mojaparcela";
import { h } from "./dom";

const label = (text: string) => h("h4", { class: "mpr-lb", text });
const block = (title: string, ...body: HTMLElement[]) => h("section", { class: "mpr-sec" }, label(title), ...body);
const paras = (lines: string[]) => lines.map((t) => h("p", { class: "mpr-p", text: t }));

export function reportView(ctx: StepContext): { verdict: string; dateLine: string; body: HTMLElement } {
  const { parcel, day } = ctx;
  const r = parcelReport({ parcel: { name: parcel.name, cropId: parcel.cropId, cropLabel: ctx.cropLabel(parcel.cropId), municipality: ctx.muniName(parcel.slug) }, day, diary: ctx.entries });
  const sec = (k: string) => r.sections.find((s) => s.key === k)!;
  return {
    verdict: r.verdict,
    dateLine: r.dateLine,
    body: h("div", { class: "mpr" },
      block("Glavni rizik", h("p", { class: "mpr-p", text: r.risk.text })),
      block(sec("danas").title, h("ul", { class: "mpr-ul" }, ...sec("danas").lines.map((t) => h("li", { text: t })))),
      block("Voda, narednih 7 dana", ...paras(sec("voda").lines.slice(0, 1))), // the watering state sits in the Navodnjavanje item
      block(sec("zastita").title, ...paras(sec("zastita").lines))),
  };
}

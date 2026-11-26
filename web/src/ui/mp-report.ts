// Moja parcela "Danas": the daily report panel (template text from explain/report) and the last-three-diary-entries panel.
// Text and numbers come from explain/report and analysis/report; this file only renders.
import { KINDS } from "../data/diary";
import { recentDiary } from "../analysis/report";
import { parcelReport, REPORT_LABEL } from "../explain/report";
import type { StepContext } from "./mojaparcela";
import { shortDay } from "./mp-diary";
import { h } from "./dom";
import { kakoZnamo } from "./kakoznamo";

const dec = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
const label = (text: string) => h("h4", { class: "mpr-lb", text });
const block = (title: string, ...body: HTMLElement[]) => h("section", { class: "mpr-sec" }, label(title), ...body);
const paras = (lines: string[]) => lines.map((t) => h("p", { class: "mpr-p", text: t }));

export function reportPanel(ctx: StepContext): HTMLElement {
  const { parcel, day } = ctx;
  const r = parcelReport({ parcel: { name: parcel.name, cropId: parcel.cropId, cropLabel: ctx.cropLabel(parcel.cropId), municipality: ctx.muniName(parcel.slug) }, day, diary: ctx.entries });
  const sec = (k: string) => r.sections.find((s) => s.key === k)!;
  return h("div", { class: "mp-glass mp-panel mpr" },
    h("div", { class: "mpr-top" }, h("h3", { class: "mp-h", attrs: { id: "h-mp-danas" }, text: "Dnevni izvještaj" }), h("p", { class: "mp-fine", text: r.dateLine })),
    h("p", { class: "mp-verdict mpr-verdict", text: r.verdict }),
    block("Glavni rizik", h("p", { class: "mpr-p", text: r.risk.text })),
    block(sec("danas").title, h("ul", { class: "mpr-ul" }, ...sec("danas").lines.map((t) => h("li", { text: t })))),
    block("Voda, narednih 7 dana", ...paras(sec("voda").lines)),
    block(sec("zastita").title, ...paras(sec("zastita").lines)),
    block("Šta ne vidimo", h("ul", { class: "mpr-ul" }, ...r.cannotSee.map((t) => h("li", { text: t })))),
    h("p", { class: "mp-fine mpr-src", text: REPORT_LABEL }),
    kakoZnamo("mp-danas"));
}

export function diaryPanel(ctx: StepContext): HTMLElement {
  const rows = recentDiary(ctx.entries, ctx.day.today);
  const open = h("a", { class: "mp-link", text: "Otvori dnevnik", attrs: { href: "#mp-dnevnik", "data-open-diary": "" } });
  open.addEventListener("click", (e) => { e.preventDefault(); ctx.openDiary(); });
  return h("div", { class: "mp-glass mp-panel mpr-diary" },
    label("Dnevnik, zadnja tri unosa"),
    rows.length
      ? h("ul", { class: "mpr-rows" }, ...rows.map((e) => h("li", { class: "mpr-row" },
        h("span", { class: "mpr-d", text: shortDay(e.date) }),
        h("span", { class: `mpd-kind k-${KINDS.indexOf(e.kind)}`, text: e.kind }),
        h("span", { class: "mpr-a", text: e.amount ? `${dec(e.amount.value)} ${e.amount.unit}` : "" }))))
      : h("p", { class: "mpr-p", text: "Dnevnik je prazan." }),
    open);
}

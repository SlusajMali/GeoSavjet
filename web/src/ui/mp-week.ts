// Moja parcela step 2 "Narednih 7 dana": the 7-day row, the warning lines, the "Više" table, and the radar panel.
// Text and columns come from explain/parcelday; this file only renders and keeps the radar alive across rerenders.
import { RADAR_CREDIT } from "../map/radar";
import { RAIN_CAP_NOTE, weekColumns, weekLines, weekMore, weekVerdict, type WeekColumn } from "../explain/parcelday";
import type { StepContext } from "./mojaparcela";
import { mountRadar } from "./mp-radar";
import { h } from "./dom";

const BAR_PX = 56;

/** Per host: the radar panel and its map, kept while the same parcel is rerendered. */
interface HostState { parcelId: string; panel: HTMLElement; radar: { destroy(): void } }
const hosts = new WeakMap<HTMLElement, HostState>();

function disposeWeek(host: HTMLElement): void {
  hosts.get(host)?.radar.destroy();
  hosts.delete(host);
}

function column(c: WeekColumn): HTMLElement {
  const mm = Math.round(c.rainMm);
  const [day, ...rest] = c.label.split(" ");
  const rain = h("span", { class: mm > 0 ? `mp-wk-bar${c.capped ? " cap" : ""}` : "mp-wk-dash" });
  if (mm > 0) rain.style.height = `${Math.max(2, c.rainShare * BAR_PX)}px`;
  return h("li", { class: "mp-wk-col" + (c.highlight ? " hot" : ""), attrs: { "aria-label": c.aria } },
    h("div", { class: "mp-wk-in", attrs: { "aria-hidden": "true" } },
      h("span", { class: "mp-wk-day" }, day, rest.length ? h("span", { class: "mp-long", text: ` ${rest.join(" ")}` }) : ""),
      h("span", { class: "mp-wk-max", text: `${Math.round(c.maxC)}°` }),
      h("span", { class: "mp-wk-min", text: `${Math.round(c.minC)}°` }),
      h("span", { class: "mp-wk-rain" }, rain),
      h("span", { class: "mp-wk-mm" + (mm > 0 ? " wet" : "") }, String(mm), h("span", { class: "mp-long", text: " mm" }))));
}

function radarPanel(ctx: StepContext): HostState {
  const frame = h("div", { class: "mp-radar-frame" });
  const panel = h("div", { class: "mp-glass mp-panel mp-radar" },
    h("div", { class: "mp-panel-head" },
      h("h4", { class: "mp-radar-h", text: "Kiša na radaru" }),
      h("span", { class: "mp-chip real", text: "STVARNI PODACI · RADAR" })),
    frame,
    h("p", { class: "mp-fine", text: "Zadnja dva sata, kašnjenje do 10 minuta. Piksel je oko 1 km, pa radar ne vidi vašu parcelu posebno." }),
    h("a", { class: "mp-link mp-credit", text: RADAR_CREDIT.text, attrs: { href: RADAR_CREDIT.href, target: "_blank", rel: "noopener" } }));
  return { parcelId: ctx.parcel.id, panel, radar: mountRadar(frame, { lon: ctx.parcel.lon, lat: ctx.parcel.lat }) };
}

/** Draws the step into its host; the returned function removes the radar (close or another parcel). */
export function renderWeek(host: HTMLElement, ctx: StepContext): () => void {
  const { day } = ctx;
  let st = hosts.get(host);
  if (st && st.parcelId !== ctx.parcel.id) { disposeWeek(host); st = undefined; }
  if (!st) { st = radarPanel(ctx); hosts.set(host, st); }

  const cols = weekColumns(day);
  const more = weekMore(day, ctx.feed.forecast?.days ?? []);
  const table = h("table", { class: "mp-wk-table" },
    h("caption", { text: `Narednih ${more.rows.length} dana, procjena modela` }),
    h("thead", {}, h("tr", {}, ...["Dan", "Najviša °C", "Najniža °C", "Kiša mm", "ET0 mm", "Svjetlost mol/m²"].map((t) => h("th", { text: t, attrs: { scope: "col" } })))),
    h("tbody", {}, ...more.rows.map((r) => h("tr", {},
      h("th", { text: r.label, attrs: { scope: "row" } }),
      ...[r.maxC, r.minC, r.rainMm, r.et0Mm, r.dli].map((v) => h("td", { text: String(v) }))))));

  const panel = h("div", { class: "mp-glass mp-panel mp-week" },
    h("div", { class: "mp-panel-head" },
      h("h3", { class: "mp-h", attrs: { id: "h-mp-7dana" }, text: "Narednih 7 dana" }),
      h("span", { class: "mp-chip tpl" }, "PROCJENA · MODEL", h("span", { class: "mp-long", text: ", NE MJERENJE NA PARCELI" }))),
    h("p", { class: "mp-verdict", text: weekVerdict(day) }),
    h("ol", { class: "mp-wk", attrs: { "aria-label": "Prognoza za 7 dana" } }, ...cols.map(column)),
    h("p", { class: "mp-fine mp-wk-cap" }, h("span", { class: "mp-wk-unit", text: "Kiša u mm po danu. " }), cols.some((c) => c.capped) ? RAIN_CAP_NOTE : ""),
    h("ul", { class: "mp-wk-lines" }, ...weekLines(day).map((l) =>
      h("li", {}, h("span", { class: `mp-tag ${l.tone}`, text: l.tag }), h("span", { text: l.text })))),
    h("details", { class: "mp-more" },
      h("summary", { class: "mp-link", text: "Više: tabela s isparavanjem, svjetlošću i 16 dana" }),
      h("div", { class: "mp-wk-scroll", attrs: { tabindex: "0", role: "region", "aria-label": "Tabela prognoze" } }, table),
      ...more.lines.map((line) => h("p", { class: "mp-fine", text: line }))));

  host.removeAttribute("aria-busy");
  host.replaceChildren(panel, st.panel);
  return () => disposeWeek(host);
}

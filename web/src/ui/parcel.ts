// "Moja parcela": the part of the parcel card a farmer comes back for. Frost and heat alerts for the next 7 days
// (Open-Meteo forecast) and the vegetation history of the marked point (Sentinel-2 NDVI). The parcel can be remembered in
// this browser only (localStorage); nothing goes to our server.
import { parcelAlerts } from "../analysis/frost";
import { browserStorage } from "../agent/history";
import { parcelStore, type SavedParcel } from "../data/parcels";
import { fetchNdviHistory, splitYears, type NdviPoint } from "../analysis/ndvi";
import { ALERT_NOTE, alertLine, calmLine, NDVI_NO_SCENES, NDVI_NOTE, NDVI_WAIT, ndviLines, ndviServiceLine, STALE_PARCEL, STORAGE_BLOCKED } from "../explain/parcel";
import type { Outlook } from "../map/api";
import { h } from "./dom";
import "./parcel.css";

export type { SavedParcel };

const parcels = () => parcelStore(browserStorage());

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag: string, attrs: Record<string, string | number>) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const MONTH = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];

/** Line chart on one 12-month axis: the last 12 months solid, the 12 months before them dashed, shifted one year forward.
 *  The viewBox is as wide as the card in CSS px, so axis text and strokes keep their real size on a phone. */
function chart(recent: NdviPoint[], before: NdviPoint[], now: Date, label: string, width: number): SVGSVGElement {
  const W = Math.max(280, Math.round(width) || 480), H = 160, L = 34, R = 8, T = 22, B = 24;
  const end = now.getTime();
  const span = 365 * 86_400_000;
  const x = (iso: string, shift = 0) => L + ((new Date(`${iso}T12:00:00Z`).getTime() + shift - (end - span)) / span) * (W - L - R);
  const y = (v: number) => T + (1 - Math.max(0, Math.min(1, v))) * (H - T - B);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "pc-chart", role: "img", "aria-label": label }) as SVGSVGElement;
  const unit = svg("text", { x: L - 6, y: 12, class: "pc-ax", "text-anchor": "end" });
  unit.textContent = "NDVI";
  root.append(unit);
  for (const v of [0, 0.5, 1]) {
    root.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "pc-grid" }));
    const t = svg("text", { x: L - 6, y: y(v) + 4, class: "pc-ax", "text-anchor": "end" });
    t.textContent = String(v).replace(".", ",");
    root.append(t);
  }
  for (let k = 0; k < 12; k += 3) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + k, 1));
    const t = svg("text", { x: x(d.toISOString().slice(0, 10)), y: H - 6, class: "pc-ax" });
    t.textContent = MONTH[d.getUTCMonth()];
    root.append(t);
  }
  const line = (pts: NdviPoint[], shift: number, cls: string) => {
    if (!pts.length) return;
    root.append(svg("polyline", { points: pts.map((p) => `${x(p.date, shift).toFixed(1)},${y(p.ndvi).toFixed(1)}`).join(" "), class: cls }));
  };
  line(before, span, "pc-before");
  line(recent, 0, "pc-recent");
  for (const p of recent) root.append(svg("circle", { cx: x(p.date).toFixed(1), cy: y(p.ndvi).toFixed(1), r: 2.6, class: "pc-dot" }));
  return root;
}

const link = (href: string, text: string) => h("a", { text, attrs: { href, target: "_blank", rel: "noopener" } });

/** Zone popup "Sačuvaj kao moju parcelu": remembers the point (or finds it again) and makes it the active parcel. Returns its id, null when storage is refused. */
export function saveParcel(cropId: string, slug: string, lon: number, lat: number): string | null {
  const st = parcels();
  const p = st.find(cropId, lon, lat) ?? st.save({ cropId, slug, lon, lat });
  if (p) st.setActive(p.id); // the point is stored even when it cannot be made active
  return p?.id ?? null;
}

/** A remembered parcel that can no longer be scored: say so and offer to forget it. */
export function staleParcelBlock(text = STALE_PARCEL): HTMLElement {
  const note = h("p", { class: "fine", attrs: { "aria-live": "polite" } });
  const forget = h("button", { class: "btn ghost pc-save", attrs: { type: "button" }, text: "Zaboravi parcelu" });
  const target = parcels().active()?.id;
  forget.addEventListener("click", () => {
    if (target && !parcels().remove(target)) { note.textContent = STORAGE_BLOCKED; return; }
    forget.remove();
    note.textContent = "Parcela je zaboravljena u ovom pregledaču.";
  });
  return h("section", { class: "pc", attrs: { "aria-labelledby": "h-pc" } },
    h("h4", { attrs: { id: "h-pc" }, text: "Moja parcela" }), h("p", { text }), forget, note);
}

/** signal: aborted when the card closes or another card opens, so the ~48 satellite reads stop; onOpen opens the saved parcel in Moja parcela */
export interface ParcelInput { cropId: string; slug: string; lon: number; lat: number; weather: Promise<Outlook | null>; signal?: AbortSignal; onOpen?: (id: string) => void }

export function parcelBlock(i: ParcelInput): HTMLElement {
  const now = new Date();

  // alerts
  const alertHead = h("h5", { text: "Mraz i vrućina, narednih 7 dana" });
  const alertBody = h("div", { class: "pc-body", attrs: { "aria-live": "polite" } }, h("p", { class: "fine", text: "Učitavamo prognozu..." }));
  void i.weather.then((o) => {
    if (!o) { alertBody.replaceChildren(h("p", { class: "fine", text: "Prognoza trenutno nije dostupna." })); return; }
    const alerts = parcelAlerts(o.days, i.cropId);
    const frost = alerts.some((a) => a.kind === "frost"), heat = alerts.some((a) => a.kind === "heat");
    alertHead.textContent = `${frost && heat ? "Mraz i vrućina" : frost ? "Mraz" : heat ? "Vrućina" : "Bez mraza i vrućine"}, narednih 7 dana`;
    alertBody.replaceChildren(...(alerts.length
      ? alerts.map((a) => h("p", { class: a.sensitive ? "pc-alert" : "", text: alertLine(a, i.cropId) }))
      : [h("p", { text: calmLine() })]), h("p", { class: "fine", text: ALERT_NOTE }));
  });

  // vegetation history
  const ndviBody = h("div", { class: "pc-body", attrs: { "aria-live": "polite" } }, h("p", { class: "fine", text: NDVI_WAIT }));
  void fetchNdviHistory(i.lon, i.lat, now, undefined, i.signal).then((hist) => {
    if (i.signal?.aborted) return;
    if (!hist) { ndviBody.replaceChildren(h("p", { class: "fine", text: "Satelitski snimci trenutno nisu dostupni. Pokušajte kasnije." })); return; }
    if (!hist.checked) { ndviBody.replaceChildren(h("p", { class: "fine", text: NDVI_NO_SCENES })); return; }
    const split = splitYears(hist.points, now);
    const partial = hist.failed * 2 > hist.checked; // most reads unanswered: the gaps are the service, not the clouds
    const lines = [...(partial ? [ndviServiceLine(hist.failed, hist.checked)] : []), ...(partial && !split.recent.length ? [] : ndviLines(split))];
    ndviBody.replaceChildren(
      ...(split.recent.length ? [chart(split.recent, split.before, now, lines.join(" "), ndviBody.clientWidth),
        h("p", { class: "pc-key mono" }, h("span", { class: "k-recent", text: "zadnjih 12 mjeseci" }), h("span", { class: "k-before", text: "godinu ranije" }))] : []),
      ...lines.map((t) => h("p", { text: t })),
      h("p", { class: "fine", text: NDVI_NOTE }),
      // wording required by the Sentinel Data Legal Notice (sentinels.copernicus.eu) for adapted data
      h("p", { class: "fine" }, `„Contains modified Copernicus Sentinel data ${now.getFullYear() - 2}-${now.getFullYear()}“ (sadrži izmijenjene Copernicus Sentinel podatke), preko servisa `, link("https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a", "Microsoft Planetary Computer"), "."),
    );
  });

  // remember in this browser
  const saved = () => parcels().find(i.cropId, i.lon, i.lat);
  const save = h("button", { class: "btn ghost pc-save", attrs: { type: "button" } });
  const saveNote = h("p", { class: "fine", attrs: { "aria-live": "polite" } });
  const openBtn = h("button", { class: "pc-open", attrs: { type: "button" }, text: "Otvori Moju parcelu" });
  openBtn.addEventListener("click", () => { const p = saved(); if (p) i.onOpen?.(p.id); });
  const paint = () => {
    openBtn.hidden = !i.onOpen || !saved();
    save.textContent = saved() ? "Zaboravi parcelu" : "Zapamti parcelu";
    saveNote.textContent = saved()
      ? "Parcela je zapamćena samo u ovom pregledaču. Kad se vratite, otvara se odmah s novim snimcima i prognozom."
      : "Pamti se samo u ovom pregledaču, ništa se ne šalje na naš server.";
  };
  save.addEventListener("click", () => {
    const st = parcels(), cur = saved();
    const made = cur ? null : st.save({ cropId: i.cropId, slug: i.slug, lon: i.lon, lat: i.lat });
    if (cur ? !st.remove(cur.id) : !made || !st.setActive(made.id)) {
      saveNote.textContent = STORAGE_BLOCKED;
      return;
    }
    paint();
  });
  paint();

  return h("section", { class: "pc", attrs: { "aria-labelledby": "h-pc" } },
    h("h4", { attrs: { id: "h-pc" }, text: "Moja parcela" }),
    h("p", { class: "fine", text: "Vratite se kroz sezonu: upozorenja na mraz i vrućinu i zelenilo vaše parcele sa satelita." }),
    alertHead, alertBody,
    h("p", { class: "fine" }, link("https://open-meteo.com/", "Weather data by Open-Meteo.com"), " (", link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0"), ")."),
    h("h5", { text: "Zelenilo (NDVI), zadnjih 12 mjeseci" }), ndviBody,
    save, saveNote, openBtn,
  );
}

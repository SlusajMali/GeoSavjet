// Advice panel of the result screen (best-areas mode, left info panel): what to do, risk and water of the week, what limits the score,
// what we cannot see. Wording lives in explain/resultadvice.ts; the forecast fills in when it arrives and never blocks the rest.
import type { ParcelDay } from "../analysis/parcelday";
import { CANT_SEE_LINE, FORECAST_DOWN, riskLine, waterLine } from "../explain/resultadvice";
import { STORAGE_BLOCKED } from "../explain/parcel";
import { WEATHER_CREDIT } from "../explain/weather";
import { loadSpotWeek } from "../map/spotweek";
import { h } from "./dom";
import { geoCard } from "./geo-card";
import { kakoCrop, kakoZnamo } from "./kakoznamo";
import { parcelFold } from "./parcel-fold";
import type { MultiPolygon } from "geojson";
import { latestOnly, STALE } from "./latest";

export function saveBlock(onSave: () => boolean): HTMLElement {
  const note = h("p", { class: "fine", attrs: { "aria-live": "polite" } });
  const btn = h("button", { class: "pp-save", text: "Sačuvaj kao moju parcelu", attrs: { type: "button" } });
  btn.addEventListener("click", () => { note.textContent = onSave() ? "" : STORAGE_BLOCKED; });
  return h("div", { class: "pp-sec" }, btn, note);
}

const only = latestOnly<ParcelDay | null>();
/** A new search must not paint a late forecast of the previous one. */
export const cancelAdvice = () => only.cancel();

type Tone = "green" | "amber" | "blue";
const label = (tone: Tone, text: string) => h("h4", { class: `adv-label adv-${tone}`, text });
const sec = (tone: Tone, title: string, ...body: HTMLElement[]) => h("section", { class: "adv-sec" }, label(tone, title), ...body);

export interface AdviceInput {
  cropId: string;
  /** model v2 data: "Kako znamo" opens the v2 sheet with the crop's own section */
  v2: boolean;
  doLines: string[];
  /** null when the best zone has no factor breakdown */
  limit: string | null;
  /** where the week is read for: the best place */
  spot: { lon: number; lat: number };
  /** saves the best place as a Moja parcela parcel; false when the browser refuses storage */
  onSave: () => boolean;
  /** the zone whose parcels the fold lists; absent for a bare point */
  parcels?: { slug: string; zone: MultiPolygon };
}

/** `body` goes under the verdict, `foot` (save button and "Kako znamo") under the "Najbolja mjesta" list, `credit` is the last line of the panel. */
export function advicePanel(i: AdviceInput): { body: HTMLElement[]; foot: HTMLElement[]; credit: HTMLElement } {
  const risk = h("div", { class: "adv-body", attrs: { "aria-live": "polite" } }, geoCard("load", "Učitavamo prognozu."));
  const water = h("div", { class: "adv-body", attrs: { "aria-live": "polite" } }, geoCard("load", "Učitavamo prognozu."));
  void only(loadSpotWeek(i.spot.lon, i.spot.lat, i.cropId).catch(() => null)).then((d) => {
    if (d === STALE) return;
    if (!d) {
      risk.replaceChildren(geoCard("err", FORECAST_DOWN));
      water.replaceChildren(geoCard("err", FORECAST_DOWN));
      return;
    }
    risk.replaceChildren(h("p", { text: riskLine(d) }));
    water.replaceChildren(h("p", { text: waterLine(d) }));
  });
  const body = [
    sec("green", "Šta uraditi", h("ul", { class: "adv-list" }, ...i.doLines.map((t) => h("li", { text: t })))),
    sec("amber", "Glavni rizik ove sedmice", risk),
    ...(i.limit ? [sec("blue", "Šta ograničava ocjenu", h("p", { text: i.limit }))] : []),
    sec("blue", "Voda ove sedmice", water),
    sec("amber", "Šta ne vidimo", h("p", { text: CANT_SEE_LINE })),
  ];
  return { body, foot: [saveBlock(i.onSave), ...(i.parcels ? [parcelFold(i.parcels.slug, i.parcels.zone)] : []), kakoZnamo(i.v2 ? "agri-v2" : "agri-popup", i.v2 ? kakoCrop(i.cropId) : undefined)], credit: h("p", { class: "fine adv-credit", text: WEATHER_CREDIT }) };
}

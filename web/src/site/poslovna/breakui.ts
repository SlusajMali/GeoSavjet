// Dev only (loaded with ?breakui in `vite dev`, never in the build): feeds the spot panel, the top list and the status line worst-case data.
import type { BusinessType } from "../../analysis/location";
import type { SpotResult } from "../../analysis/spot";
import { renderSpot } from "./spotview";

const LONG = "Veoma dugačko ime lokala bez razmaka u sredini ".repeat(3).trim();
const NOSPACE = "A".repeat(90);

export function worstCase(pane: HTMLElement, top: HTMLElement, sum: HTMLElement): void {
  const type: BusinessType = {
    label: "Dostavna baza", radius_m: 4000, lambda: 0.3, pop: 1,
    attractors: { shop_any: 3, restaurant: 3, university: 300 },
    competitors: { courier: 1, cafe: 1, restaurant: 0.3 },
  };
  const result: SpotResult = {
    lon: 19.2, lat: 42.4, radius: 800, cellId: "x", muni: 0,
    people: 123456789,
    competitors: { count: 12345, nearestM: 99999, names: [LONG, NOSPACE, "Ćevabdžinica Šišmiš Đurđevdan"], byCategory: [{ category: "courier", count: 9999 }, { category: "cafe", count: 1 }, { category: "restaurant", count: 0 }] },
    schools: { count: 0, nearestM: null, names: [] },
    transit: { count: 4321, nearestM: 0, names: [] },
    roads: { km: 987.6, nearestM: 0 },
    score: 100, demand: 1, competition: 1, beats: 0.999,
  };
  renderSpot(pane, {
    title: "Mjesto C", muniName: "Opština s veoma dugačkim imenom " + NOSPACE, result, type,
    places: [{ letter: "A", score: 100 }, { letter: "B", score: 1 }, { letter: "C", score: 0 }], rank: 3,
    confidence: LONG + " " + LONG, cannotSee: [LONG, NOSPACE, "日本語の店 и кириллица"], extras: true,
    countsSource: "Overpass API, OpenStreetMap uživo, stvarni podaci", liveNote: LONG,
    route: { costing: "pedestrian", state: "ok", source: "Valhalla (FOSSGIS), OpenStreetMap", nearest: { name: NOSPACE, minutes: 1234.5, km: 99.9 }, inside: { minutes: 10, competitors: 0, schools: 99999, transit: 0 } },
  }, { onRadius: () => {}, onClear: () => { pane.replaceChildren(); }, onZoom: () => {}, onRoute: () => {} });
  top.append(Object.assign(document.createElement("p"), { className: "pl-hint", textContent: "BREAKUI: " + LONG }));
  sum.append(Object.assign(document.createElement("span"), { className: "mono dim", textContent: NOSPACE }));
}

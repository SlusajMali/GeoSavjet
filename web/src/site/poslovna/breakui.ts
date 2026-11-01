// Dev only (loaded with ?breakui in `vite dev`, never in the build): feeds the sheet and the top list worst-case data.
import type { BusinessType, Place } from "../../analysis/location";
import { demandShares, explainCell } from "../../explain/location-tool";
import { fillSheet } from "./tool";

const LONG = "Veoma dugačko ime lokala bez razmaka u sredini ".repeat(3).trim();
const NOSPACE = "A".repeat(90);

export function worstCase(sheet: HTMLElement, top: HTMLElement, sum: HTMLElement): void {
  const type: BusinessType = {
    label: "Dostavna baza", radius_m: 4000, lambda: 0.3, pop: 1,
    attractors: { shop_any: 3, restaurant: 3, university: 300, lodging: 40, attraction: 60, transit: 20, workplace: 15, school: 100 },
    competitors: { courier: 1 },
  };
  const place: Place = {
    id: "x", muni: 0, demand: 1, competition: 1, demandRaw: 1e9, competitionRaw: 1e9, score: 100, lat: 42.4, lon: 19.2, confidence: "niska",
    breakdown: {
      peopleInCatchment: 123456789,
      attractors: [
        { category: "shop_any", count: 99999, names: [LONG, NOSPACE, "Ćevabdžinica Šišmiš Đurđevdan", "Ж кириллица", "日本語の店"] },
        { category: "university", count: 1, names: [] },
        { category: "restaurant", count: 0, names: [] },
        { category: "lodging", count: 4, names: [LONG] },
      ],
      competitors: { count: 12345, names: [LONG, NOSPACE, "x", "y", "z"], nearestM: 99999 },
      demand: 1, competition: 1, lambda: 0.3, radius_m: 4000, mappedPer1000: 0.1,
    },
  };
  const ex = explainCell(place, "dostavna_baza", type, "Opština s veoma dugačkim imenom " + NOSPACE, 1);
  fillSheet(sheet, ex, place, 0.3, 4000, 1, demandShares(place, type), () => { sheet.hidden = true; }, () => {});
  sheet.hidden = false;
  top.append(Object.assign(document.createElement("p"), { className: "pl-hint", textContent: "BREAKUI: " + LONG }));
  sum.append(Object.assign(document.createElement("span"), { className: "mono dim", textContent: NOSPACE }));
}

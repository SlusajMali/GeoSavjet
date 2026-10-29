import type { Zone } from "../data/suitability";
import { CANNOT_SEE, confidenceText, factorRows, formatArea, formatDay } from "../explain/templates";
import { h } from "./dom";

export interface ZonePopupInput {
  cropLabel: string;
  areaM2: number;
  meanScore: number;
  zone: Zone | null; // null when the Python build did not list this zone (only the 100 best are listed)
}

export function zonePopup(i: ZonePopupInput): HTMLElement {
  const root = h("div", { class: "pop" },
    h("h3", { text: `${i.cropLabel}: područje ${formatArea(i.areaM2)}, ocjena ${Math.round(i.meanScore)}` }),
  );

  if (i.zone) {
    for (const row of factorRows(i.zone.factor_means)) {
      const bar = h("i");
      bar.style.width = `${Math.round(row.value * 100)}%`;
      root.append(h("div", { class: "factor", attrs: { "data-level": row.level } },
        h("span", { text: row.label }),
        h("span", { text: row.level }),
        h("span", { class: "bar" }, bar),
      ));
    }
    root.append(h("p", { text: confidenceText(i.zone.confidence) }));
    if (i.zone.newest_image_day) root.append(h("p", { text: `Najnoviji satelitski snimak: ${formatDay(i.zone.newest_image_day)}` }));
  } else {
    root.append(h("p", { text: "Ovo područje nije među 100 najvećih, pa nema detaljnog raspisa po faktorima." }));
  }

  root.append(
    h("h4", { text: "Šta satelit ne vidi" }),
    h("ul", {}, ...CANNOT_SEE.map((t) => h("li", { text: t }))),
    h("p", { text: "Ovo je procjena, ne mjerenje. Konačnu odluku donosite vi, uz provjeru na terenu." }),
  );
  return root;
}

export function pointPopup(cropLabel: string, score: number | null): HTMLElement {
  if (score === null) {
    return h("div", { class: "pop" }, h("p", { text: "Za ovu tačku nema procjene (more, jezero ili van opštine)." }));
  }
  return h("div", { class: "pop" },
    h("h3", { text: `${cropLabel}: ocjena ${score} od 100` }),
    h("p", { text: score >= 60 ? "Tačka je pogodna, ali je premala ili izolovana da bi bila izdvojena kao područje." : "Ispod praga od 60: ova tačka nije izdvojena kao pogodno područje." }),
    h("p", { text: "Procjena iz satelitskih i terenskih podataka; provjerite na terenu." }),
  );
}

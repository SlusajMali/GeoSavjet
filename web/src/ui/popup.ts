import type { Zone } from "../data/suitability";
import { CANNOT_SEE, confidenceText, factorRows, formatArea, formatDay, LAND_COVER_NOTE, zoneLabels } from "../explain/templates";
import type { Outlook } from "../map/api";
import { rampCss } from "../map/overlay";
import { outlookLines, WEATHER_CREDIT, WEATHER_DOWN, WEATHER_SOURCE } from "../explain/weather";
import { h } from "./dom";

export interface ZoneCardInput {
  weather?: Promise<Outlook | null>;
  cropLabel: string;
  areaM2: number;
  meanScore: number;
  zone: Zone | null; // null when the Python build did not list this zone (only the 1500 best are listed)
  /** score of the exact clicked cell (20 m), shown next to the area's mean; absent for a place picked from the list */
  pointScore?: number | null;
}

const head = (onClose: () => void, chip: HTMLElement) => {
  const close = h("button", { class: "x", text: "Zatvori", attrs: { type: "button" } });
  close.addEventListener("click", onClose);
  return h("div", { class: "card-head" }, chip, close);
};

const chip = (kind: "real" | "est" | "demo" | "plain", text: string) => h("span", { class: `chip ${kind}`, text });

const cannotSee = () => [
  h("h4", { text: "Šta satelit ne vidi" }),
  h("ul", {}, ...CANNOT_SEE.map((t) => h("li", { text: t }))),
  h("p", { class: "fine", text: LAND_COVER_NOTE }),
  h("p", { class: "fine", text: "Ovo je procjena, ne mjerenje. Konačnu odluku donosite vi, uz provjeru na terenu." }),
];

/** "Danas i narednih dana": live weather for the clicked place (Open-Meteo). Fills in when the answer arrives, never blocks the card. */
export function weatherBlock(outlook: Promise<Outlook | null>): HTMLElement {
  const box = h("section", { class: "wx" }, h("h4", { text: "Danas i narednih dana" }), chip("real", WEATHER_SOURCE));
  const body = h("div", { class: "wx-body", attrs: { "aria-live": "polite" } }, h("p", { class: "fine", text: "Učitavamo vrijeme..." }));
  box.append(body);
  void outlook.then((o) => {
    if (!o) {
      body.replaceChildren(h("p", { class: "fine", text: WEATHER_DOWN }));
      return;
    }
    body.replaceChildren(...outlookLines(o).map((t) => h("p", { text: t })), h("p", { class: "fine", text: WEATHER_CREDIT }));
  });
  return box;
}

/** The side card for a clicked zone: factor breakdown, confidence, what the satellite cannot see. */
export function zoneCard(i: ZoneCardInput, onClose: () => void): HTMLElement {
  const root = h("div", { class: "card-in" },
    head(onClose, chip("est", "OCJENA · PROCJENA")),
    h("h3", { text: `${i.cropLabel}: područje ${formatArea(i.areaM2)}, ocjena ${Math.round(i.meanScore)}` }),
  );
  // the area is at most 400 x 400 m (one block); the clicked spot itself can be better or worse than its average
  if (i.pointScore != null) {
    root.append(h("p", { class: "fine", text: `Ocjena same tačke na koju ste kliknuli (ćelija 20 × 20 m): ${i.pointScore}. Ocjena ${Math.round(i.meanScore)} je prosjek označenog područja, a područje nikad nije veće od 400 × 400 m.` }));
  }

  if (i.zone) {
    const rows = h("div", { class: "fac" });
    for (const row of factorRows(i.zone.factor_means)) {
      const bar = h("i");
      bar.style.width = `${Math.round(row.value * 100)}%`;
      bar.style.background = rampCss(row.value);
      rows.append(h("div", { class: "f", attrs: { "data-level": row.level } },
        h("span", { class: "t" }, h("span", { text: row.label }), h("span", { class: "v mono", text: `${Math.round(row.value * 100)}% · ${row.level}` })),
        h("span", { class: "bar" }, bar),
      ));
    }
    root.append(rows);
    for (const label of zoneLabels(i.zone)) {
      root.append(h("div", { class: `zl zl-${label.kind}` },
        chip(label.kind === "osm" ? "real" : "est", label.kind === "osm" ? "OSM · STVARNI PODACI" : "PROVJERI NA TERENU"),
        h("p", { class: "zl-t", text: label.title }),
        h("p", { class: "fine", text: label.text }),
      ));
    }
    root.append(h("p", { class: "conf", text: confidenceText(i.zone.confidence) }));
    if (i.zone.newest_image_day) {
      root.append(chip("real", "SATELITSKI SNIMCI · STVARNI PODACI"), h("p", { class: "fine", text: `Najnoviji satelitski snimak: ${formatDay(i.zone.newest_image_day)}` }));
    }
  } else {
    root.append(h("p", { text: "Ovo područje je premalo ili je daleko niže na listi, pa za njega nemamo detaljan raspis po faktorima." }));
  }
  if (i.weather) root.append(weatherBlock(i.weather));
  root.append(...cannotSee());
  return root;
}

/** The side card for a point outside every zone (below the threshold, too small, sea, lake or outside the municipality). */
export function pointCard(cropLabel: string, score: number | null, onClose: () => void, weather?: Promise<Outlook | null>): HTMLElement {
  if (score === null) {
    return h("div", { class: "card-in" },
      head(onClose, chip("plain", "NEMA PROCJENE")),
      h("h3", { text: "Za ovu tačku nema procjene" }),
      h("p", { text: "Tačka je more, jezero, močvara, izgrađeno zemljište, nepristupačan kanjon ili je van opštine." }),
    );
  }
  const good = score >= 60;
  return h("div", { class: "card-in" },
    head(onClose, chip("est", good ? "OCJENA · PROCJENA" : "NIJE POGODNO · PROCJENA")),
    h("h3", { text: `${cropLabel}: ocjena ${score} od 100` }),
    h("p", { text: good ? "Tačka je pogodna, ali je premala ili izolovana da bi bila izdvojena kao područje." : "Ocjena je ispod praga od 60, pa ova tačka nije izdvojena kao pogodno područje." }),
    h("p", { class: "fine", text: "Procjena iz satelitskih snimaka i digitalnog modela terena. Provjerite na terenu." }),
    ...(weather ? [weatherBlock(weather)] : []),
    ...cannotSee(),
  );
}

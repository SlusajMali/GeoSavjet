// Moja parcela "Granica parcele": the one place to draw or edit the parcel outline (redesign A, owner 2026-12-08).
// With an outline it is one line and a button; with none, or while the outline is edited, it holds the live parcel map.
import type { SavedParcel } from "../data/parcels";
import { polygonAreaHa } from "../analysis/polygon";
import { parcelGrid } from "../map/cropstatus-feed";
import { h } from "./dom";

export const granicaText = (ha: number, cells: number) =>
  `${ha.toFixed(1).replace(".", ",")} ha unutar vaše granice. Satelit u njoj vidi ${cells} ${cells === 1 ? "kvadrat" : "kvadrata"} od 20 x 20 m, pa savjet važi za cijelu parcelu, ne samo za jednu tačku.`;

/** The map sits in the strip while there is no outline (it is where you draw) or while the outline is edited; otherwise in Sezona. */
export const mapAtTop = (editing: boolean, hasPolygon: boolean) => editing || !hasPolygon;

/** Fills #mp-granica. `map` is the live map panel when it belongs here, else null. */
export function renderGranica(host: HTMLElement, parcel: SavedParcel, map: HTMLElement | null, editing: boolean, draw: () => void): void {
  host.removeAttribute("aria-busy");
  if (editing && map) { host.replaceChildren(h("div", { class: "mp-glass mpa-strip editing" }, map)); return; }
  const poly = parcel.polygon;
  const btn = h("button", { class: `btn mp-edit-btn${poly ? " ghost" : ""}`, attrs: { type: "button" }, text: poly ? "Uredi granicu" : "Nacrtaj granicu" });
  btn.addEventListener("click", draw);
  if (poly) {
    const cells = parcelGrid(parcel).inside.reduce((n, v) => n + v, 0);
    host.replaceChildren(h("div", { class: "mp-glass mpa-strip" },
      h("div", { class: "mpa-strip-txt" }, h("h3", { class: "mpa-strip-h", text: "Granica parcele" }), h("p", { class: "mpa-strip-p", text: granicaText(polygonAreaHa(poly), cells) })),
      btn));
    return;
  }
  host.replaceChildren(h("div", { class: "mp-glass mpa-strip empty" },
    ...(map ? [map] : []),
    h("div", { class: "mpa-strip-txt" },
      h("h3", { class: "mpa-strip-big", text: "Nacrtajte granicu svoje parcele" }),
      h("p", { class: "mpa-strip-p", text: "Kliknite uglove svoje zemlje na karti, pa Sačuvaj. Bez granice čitamo samo jedan kvadrat od 20 x 20 m oko tačke." }),
      h("p", { class: "mp-fine", text: "Sa granicom vidimo zone unutar parcele i koji je dio bio najzeleniji u prošlim sezonama." }),
      btn)));
}

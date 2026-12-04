// "Parcele u ovoj zoni": collapsed fold under the save button of the zone advice popup. Loads on first open, once per municipality.
import { EMAPA_OPEN, hitLine, loadParcelState, PARCEL_LINK, PARCELS_DOWN, PARCELS_EMPTY, PARCELS_LOADING, PARCELS_NONE, PARCELS_NONE_HINT, PARCELS_OVERLAP, PARCELS_PARTIAL, parcelsNote } from "../explain/parcelfold";
import type { MultiPolygon } from "geojson";
import { h } from "./dom";
import { geoCard } from "./geo-card";

const ext = (text: string, href: string, label?: string) => h("a", { text, attrs: { href, target: "_blank", rel: "noopener noreferrer", ...(label ? { "aria-label": label } : {}) } });

export function parcelFold(slug: string, zone: MultiPolygon): HTMLElement {
  const body = h("div", { class: "pp-fold-b pf", attrs: { "aria-live": "polite" } });
  const fold = h("details", { class: "pp-fold pf-fold" }, h("summary", { text: "Parcele u ovoj zoni" }), body);
  let started = false;
  const load = () => {
    body.replaceChildren(geoCard("load", PARCELS_LOADING));
    loadParcelState(slug, zone).then((s) => {
      if (s.kind === "none") {
        body.replaceChildren(h("p", { class: "pf-none", text: s.covered ? PARCELS_EMPTY : PARCELS_NONE }), h("p", { text: PARCELS_NONE_HINT }), h("p", {}, ext(EMAPA_OPEN, s.link)));
        return;
      }
      body.replaceChildren(
        ...s.hits.map((x) => h("div", { class: "pf-row" },
          h("span", { class: "pf-n", text: `Parcela ${x.broj}` }), h("span", { class: "pf-a", text: hitLine(x) }),
          h("span", { class: "pf-l" }, ext(PARCEL_LINK, x.link, `Parcela ${x.broj} na eMapi`)))),
        ...(s.partial ? [h("p", { class: "fine", text: PARCELS_PARTIAL })] : parcelsNote(s.hits.length) ? [h("p", { class: "fine", text: parcelsNote(s.hits.length)! })] : []),
        ...(s.overlap ? [h("p", { class: "fine", text: PARCELS_OVERLAP })] : []));
    }, () => {
      const retry = h("button", { class: "btn", text: "Pokušaj ponovo", attrs: { type: "button" } });
      retry.addEventListener("click", load);
      body.replaceChildren(geoCard("err", PARCELS_DOWN, "", retry));
    });
  };
  fold.addEventListener("toggle", () => { if (fold.open && !started) { started = true; load(); } });
  return fold;
}

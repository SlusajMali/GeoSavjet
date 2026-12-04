// "Parcele u ovoj zoni": collapsed fold under the save button of the zone advice popup. Loads on first open, once per municipality.
import { hitLine, loadParcelState, OWNER_LINK, PARCELS_DOWN, PARCELS_LOADING, PARCELS_NONE, PARCELS_NONE_HINT, parcelsNote, type Bbox } from "../explain/parcelfold";
import { h } from "./dom";
import { geoCard } from "./geo-card";

const ext = (text: string, href: string) => h("a", { text, attrs: { href, target: "_blank", rel: "noopener" } });

export function parcelFold(slug: string, bbox: Bbox): HTMLElement {
  const body = h("div", { class: "pp-fold-b pf", attrs: { "aria-live": "polite" } });
  const fold = h("details", { class: "pp-fold pf-fold" }, h("summary", { text: "Parcele u ovoj zoni" }), body);
  let started = false;
  const load = () => {
    body.replaceChildren(geoCard("load", PARCELS_LOADING));
    loadParcelState(slug, bbox).then((s) => {
      if (s.kind === "none") {
        body.replaceChildren(h("p", { class: "pf-none", text: PARCELS_NONE }), h("p", { text: PARCELS_NONE_HINT }), h("p", {}, ext("Otvori eMapu (otvara eMapu)", s.link)));
        return;
      }
      body.replaceChildren(
        ...s.hits.map((x) => h("div", { class: "pf-row" },
          h("span", { class: "pf-n", text: `Parcela ${x.broj}` }), h("span", { class: "pf-a", text: hitLine(x) }),
          h("span", { class: "pf-ko", text: `KO ${x.ko}` }), h("span", { class: "pf-l" }, ext(OWNER_LINK, x.link)))),
        ...(parcelsNote(s.hits.length) ? [h("p", { class: "fine", text: parcelsNote(s.hits.length)! })] : []));
    }, () => {
      const retry = h("button", { class: "btn", text: "Pokušaj ponovo", attrs: { type: "button" } });
      retry.addEventListener("click", load);
      body.replaceChildren(geoCard("err", PARCELS_DOWN, "", retry));
    });
  };
  fold.addEventListener("toggle", () => { if (fold.open && !started) { started = true; load(); } });
  return fold;
}

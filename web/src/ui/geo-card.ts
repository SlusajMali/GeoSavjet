// GEO state card: the satellite and one plain message (loading with signal arcs, dimmed when a service is down, info, error).
// Shared by the advice popup and Moja parcela. Without a body the title is a single line.
import { h } from "./dom";
import "./geo-card.css";

const NS = "http://www.w3.org/2000/svg";
const arcs = () => {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "geo-arcs"); s.setAttribute("aria-hidden", "true");
  for (const r of [5, 9, 13]) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", `M ${12 - r} 12 A ${r} ${r} 0 0 1 12 ${12 - r}`);
    p.setAttribute("class", "geo-arc");
    s.append(p);
  }
  return s;
};

export function geoCard(kind: "load" | "dim" | "info" | "err", title: string, body = "", ...actions: HTMLElement[]): HTMLElement {
  const img = h("img", { class: "geo-img", attrs: { src: `${import.meta.env.BASE_URL}img/geo-sat.svg`, alt: "", width: "72", height: "49" } });
  return h("div", { class: `geo-card ${kind}`, attrs: kind === "load" ? { "aria-busy": "true" } : {} },
    h("div", { class: "geo-fig" }, img, ...(kind === "load" ? [arcs()] : [])),
    h("div", { class: "geo-txt" }, ...(body ? [h("h4", { text: title }), h("p", { text: body })] : [h("p", { text: title })]), ...actions));
}

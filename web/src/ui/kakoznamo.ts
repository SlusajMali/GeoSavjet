// "Kako znamo": one link per panel that folds open an inline glass sheet (sources, confidence, what we cannot see, credits).
// Text lives in explain/sources.ts; this file only renders it.
import { SOURCES, type PanelId } from "../explain/sources";
import { h } from "./dom";
import "./kakoznamo.css";

let uid = 0;

const section = (tone: string, title: string, ...body: (Node | string)[]) =>
  h("section", { class: "kz-sec" }, h("h4", { class: `kz-label kz-${tone}`, text: title }), ...body);

export function kakoZnamo(id: PanelId): HTMLElement {
  const s = SOURCES[id];
  const sheetId = `kz-sheet-${id}-${++uid}`;
  const root = h("div", { class: "kz" });
  const link = h("button", { class: "kz-link", text: "Kako znamo", attrs: { type: "button", "aria-expanded": "false", "aria-controls": sheetId } });
  const close = h("button", { class: "kz-close", text: "Zatvori", attrs: { type: "button" } });

  const sources = h("ul", { class: "kz-list kz-src" }, ...s.sources.map((x) =>
    h("li", {}, x.url ? h("a", { text: x.text, attrs: { href: x.url, target: "_blank", rel: "noopener" } }) : x.text)));
  const cannot = h("ul", { class: "kz-list kz-no" }, ...s.cannotSee.map((t) => h("li", { text: t })));

  const sheet = h("div", { class: "kz-sheet", attrs: { id: sheetId, role: "region", "aria-labelledby": `${sheetId}-h` } },
    h("div", { class: "kz-clip" }, h("div", { class: "kz-inner" },
      h("div", { class: "kz-head" }, h("h3", { text: "Kako znamo", attrs: { id: `${sheetId}-h` } }), close),
      h("div", { class: "kz-cols" },
        h("div", {}, section("blue", "Odakle su podaci", sources)),
        h("div", {},
          section("green", "Koliko smo sigurni", h("p", { text: s.confidence })),
          section("amber", "Šta ovo ne vidi", cannot),
          section("teal", "Zasluge", h("p", {}, ...s.credits.flatMap((c, i) => [i ? " " : "", c.url ? h("a", { text: c.text, attrs: { href: c.url, target: "_blank", rel: "noopener" } }) : c.text]))))))));
  sheet.inert = true;

  const set = (open: boolean) => {
    link.setAttribute("aria-expanded", String(open));
    sheet.inert = !open;
    root.classList.toggle("kz-open", open);
    (open ? close : link).focus({ preventScroll: true });
  };
  link.addEventListener("click", () => set(link.getAttribute("aria-expanded") !== "true"));
  close.addEventListener("click", () => set(false));
  root.addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("kz-open")) { e.stopPropagation(); set(false); } });

  root.append(link, sheet);
  return root;
}

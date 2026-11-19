import type { CropInfo } from "../data/suitability";
import { h } from "./dom";
import { CROP_REGION_NOTE, cropPhoto } from "./regions";
import { sparkle } from "./sparkle";

/** The crop grid: same glass tiles as the landing page (softly blurred photo plus a sharp twin for hover, name, small region line). */
/** soon: crops with a profile but no data yet (index.json coming_soon), shown as disabled "uskoro" tiles with their photo. */
export function renderCrops(grid: HTMLElement, crops: CropInfo[], onPick: (cropId: string) => void,
  soon: { id: string; label: string }[] = []): void {
  grid.replaceChildren();
  for (const crop of crops) {
    const url = `url(${cropPhoto(crop.id)})`;
    const ph = h("span", { class: "ph" });
    ph.style.backgroundImage = url;
    const ph2 = h("span", { class: "ph2", attrs: { "aria-hidden": "true" } });
    ph2.style.backgroundImage = url;
    const tile = h("button", { class: "tile", attrs: { type: "button", "aria-pressed": "false", "data-crop": crop.id } },
      ph, ph2, h("b", { text: crop.label }), h("i", { text: CROP_REGION_NOTE[crop.id] ?? "" }));
    tile.addEventListener("click", (e) => {
      grid.querySelectorAll(".tile").forEach((t) => t.setAttribute("aria-pressed", String(t === tile)));
      // a short star burst first, then the page moves on (no wait under reduced motion)
      const wait = sparkle(tile, e);
      if (wait) setTimeout(() => onPick(crop.id), wait);
      else onPick(crop.id);
    });
    grid.append(tile);
  }
  for (const crop of soon) {
    const ph = h("span", { class: "ph" });
    ph.style.backgroundImage = `url(${cropPhoto(crop.id)})`;
    grid.append(h("button", { class: "tile", attrs: { type: "button", disabled: "", "data-soon": crop.id } }, ph, h("b", { text: crop.label }), h("i", { text: "USKORO" })));
  }
  if (soon.length) return;
  const more = h("span", { class: "ph" });
  more.style.backgroundImage = `url(${cropPhoto("")})`;
  grid.append(h("button", { class: "tile", attrs: { type: "button", disabled: "" } }, more, h("b", { text: "Još kultura" }), h("i", { text: "USKORO" })));
}

export function selectCropTile(grid: HTMLElement, cropId: string): void {
  grid.querySelectorAll<HTMLElement>(".tile[data-crop]").forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.crop === cropId)));
}

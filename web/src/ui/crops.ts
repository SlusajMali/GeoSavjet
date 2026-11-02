import type { CropInfo } from "../data/suitability";
import { h } from "./dom";
import { CROP_REGION_NOTE, cropPhoto } from "./regions";

/** The crop grid: same glass tiles as the landing page (blurred photo, name, small region line). */
export function renderCrops(grid: HTMLElement, crops: CropInfo[], onPick: (cropId: string) => void): void {
  grid.replaceChildren();
  for (const crop of crops) {
    const ph = h("span", { class: "ph" });
    ph.style.backgroundImage = `url(${cropPhoto(crop.id)})`;
    const tile = h("button", { class: "tile", attrs: { type: "button", "aria-pressed": "false", "data-crop": crop.id } },
      ph, h("b", { text: crop.label }), h("i", { text: CROP_REGION_NOTE[crop.id] ?? "" }));
    tile.addEventListener("click", () => {
      grid.querySelectorAll(".tile").forEach((t) => t.setAttribute("aria-pressed", String(t === tile)));
      onPick(crop.id);
    });
    grid.append(tile);
  }
  const more = h("span", { class: "ph" });
  more.style.backgroundImage = `url(${cropPhoto("")})`;
  grid.append(h("button", { class: "tile", attrs: { type: "button", disabled: "" } }, more, h("b", { text: "Još kultura" }), h("i", { text: "USKORO" })));
}

export function selectCropTile(grid: HTMLElement, cropId: string): void {
  grid.querySelectorAll<HTMLElement>(".tile[data-crop]").forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.crop === cropId)));
}

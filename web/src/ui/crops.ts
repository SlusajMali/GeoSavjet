import type { CropInfo } from "../data/suitability";
import { $, h } from "./dom";

// Provisional tint per crop until real photos are added (blue/green family only).
const TINT: Record<string, string> = {
  vinova_loza: "#1b4f7a", maslina: "#1f5c47", jabuka: "#23603a", sljiva: "#1d3f73",
  kruska: "#2c6a4d", dunja: "#2a5a7d", breskva: "#2a6a5e",
};

export function renderCrops(crops: CropInfo[], onPick: (cropId: string) => void): void {
  const grid = $("#crop-grid");
  grid.replaceChildren();
  for (const crop of crops) {
    const tile = h("button", { class: "crop-tile", attrs: { type: "button", "aria-pressed": "false", "data-crop": crop.id } },
      h("span", { class: "crop-name", text: crop.label }),
      h("span", { class: "crop-note", text: "fotografija uskoro" }),
    );
    tile.style.setProperty("--tint", TINT[crop.id] ?? "#0d3a5c");
    tile.addEventListener("click", () => {
      grid.querySelectorAll(".crop-tile").forEach((t) => t.setAttribute("aria-pressed", String(t === tile)));
      onPick(crop.id);
    });
    grid.append(tile);
  }
  grid.append(h("button", { class: "crop-tile", attrs: { type: "button", disabled: "" } },
    h("span", { class: "crop-name", text: "Uskoro" }),
    h("span", { class: "crop-note", text: "još kultura" }),
  ));
}

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chillFit, chillText, citation, cropIdByLabel, varietyNotes, type VarietyTable } from "./varieties";

const table: VarietyTable = {
  labels: { jabuka: "Jabuka", sljiva: "Šljiva" },
  crops: {
    jabuka: [
      { name: "Busuta", origin: "autohtona", mne: { value: "sjeverna Crna Gora", source: "boz", confidence: "izvor" }, chill: null },
      { name: "Gala", origin: "introdukovana", mne: null, chill: { value: [50, 55], source: "rev", confidence: "izvor" } },
      { name: "Golden Delicious", origin: "introdukovana", mne: null, chill: { value: [50, 50], source: "rev", confidence: "izvor" } },
      { name: "Luma", origin: "autohtona", mne: { value: "sjeverna Crna Gora", source: "boz", confidence: "izvor" }, chill: null },
    ],
  },
  sources: { rev: { title: "Review", publisher: "Butcaru et al., Sci. Papers", year: 2023, url: "https://example.org" } },
};

describe("varietyNotes", () => {
  it("compares the sourced chill need with the zone and ranks the better fit first", () => {
    const n = varietyNotes(table, "jabuka", 52);
    expect(n.chill.map((l) => [l.name, l.fit])).toEqual([["Golden Delicious", "dovoljno"], ["Gala", "na granici"]]);
    expect(varietyNotes(table, "jabuka", 30).chill.every((l) => l.fit === "premalo")).toBe(true);
  });

  it("gives no chill verdict without the zone value", () => {
    expect(varietyNotes(table, "jabuka", null).chill).toEqual([]);
  });

  it("keeps recorded-in-Montenegro varieties apart, grouped by place and source", () => {
    expect(varietyNotes(table, "jabuka", 52).recorded).toEqual([{ where: "sjeverna Crna Gora", names: ["Busuta", "Luma"], source: "boz" }]);
  });

  it("returns nothing for a crop without varieties", () => {
    expect(varietyNotes(table, "breskva", 60)).toEqual({ chill: [], recorded: [] });
  });
});

describe("texts", () => {
  it("says the need, the zone value and the verdict", () => {
    const [l] = varietyNotes(table, "jabuka", 61.6).chill;
    expect(chillText(l, 61.6)).toBe("Gala traži 50 do 55 jedinica zimskog hlađenja (Chill Portions); ovo područje ih u 9 od 10 zima dobije oko 62, dovoljno.");
    expect(chillFit(10, [50, 50])).toBe("premalo");
  });

  it("cites the source and finds the crop by its label", () => {
    expect(citation(table.sources.rev)).toBe("Butcaru et al., Sci. Papers, 2023");
    expect(citation(undefined)).toBe("izvor nije naveden");
    expect(cropIdByLabel(table, "Šljiva")).toBe("sljiva");
  });
});

describe("shipped varieties.json", () => {
  it("has a source for every fact and a label for every crop", () => {
    const t = JSON.parse(readFileSync(fileURLToPath(new URL("../../public/data/varieties.json", import.meta.url)), "utf-8")) as VarietyTable;
    for (const [crop, rows] of Object.entries(t.crops)) {
      expect(t.labels[crop], crop).toBeTruthy();
      for (const r of rows) for (const f of [r.mne, r.chill]) if (f) expect(t.sources[f.source], `${crop} ${r.name}`).toBeTruthy();
    }
  });
});

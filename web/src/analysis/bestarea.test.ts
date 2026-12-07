import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BEST_NOTE, bestAreaTip, bestByCrop, cropFacts, factTip, fmtHa, whereIn, whomAcc, type CropFact, type CropMuniRow } from "./bestarea";

describe("BEST_NOTE (best.json copy, model v2)", () => {
  it("says what the table is in one plain line, without weights", () => {
    expect(BEST_NOTE).not.toMatch(/težin|privremen/);
    expect(BEST_NOTE).not.toMatch(/S[123]|FAO/);
    expect(BEST_NOTE).toMatch(/vrlo pogodno i pogodno uz ograničenja/);
    expect(BEST_NOTE.split("\n")).toHaveLength(1);
  });
});

describe("bestByCrop", () => {
  it("picks the municipality with the largest suitable area per crop", () => {
    const b = bestByCrop([
      { crop: "jabuka", municipality: "berane", good_area_ha: 4717 },
      { crop: "jabuka", municipality: "niksic", good_area_ha: 34919.564 },
      { crop: "jabuka", municipality: "plav", good_area_ha: 900 },
      { crop: "maslina", municipality: "bar", good_area_ha: 5000 },
      { crop: "maslina", municipality: "berane", good_area_ha: 0 },
    ]);
    expect(b.jabuka).toEqual({ crop: "jabuka", municipality: "niksic", good_area_ha: 34919.56 });
    expect(b.maslina.municipality).toBe("bar");
  });

  it("leaves out crops with no suitable area and treats null as 0", () => {
    const b = bestByCrop([
      { crop: "breskva", municipality: "zabljak", good_area_ha: 0 },
      { crop: "breskva", municipality: "pluzine", good_area_ha: null },
      { crop: "dunja", municipality: "kotor", good_area_ha: undefined },
    ]);
    expect(b).toEqual({});
  });

  it("is independent of row order and breaks ties by slug", () => {
    const rows = [
      { crop: "sljiva", municipality: "plav", good_area_ha: 10 },
      { crop: "sljiva", municipality: "andrijevica", good_area_ha: 10 },
    ];
    expect(bestByCrop(rows).sljiva.municipality).toBe("andrijevica");
    expect(bestByCrop([...rows].reverse()).sljiva.municipality).toBe("andrijevica");
  });

  it("respects a minimum area", () => {
    expect(bestByCrop([{ crop: "kruska", municipality: "tivat", good_area_ha: 3 }], 5)).toEqual({});
  });
});

describe("bestAreaTip", () => {
  it("names the municipality and says it is an estimate", () => {
    expect(bestAreaTip("jabuka", { crop: "jabuka", municipality: "berane", good_area_ha: 4717 }, "Berane")).toBe(
      "Za jabuku je najviše pogodne površine u Beranama, oko 4.700 ha (procjena).",
    );
    expect(bestAreaTip("vinova_loza", { crop: "vinova_loza", municipality: "podgorica", good_area_ha: 1 }, "Podgorica")).toContain("Za vinovu lozu");
  });
  it("says so honestly when nothing was found", () => {
    expect(bestAreaTip("breskva", undefined, undefined)).toContain("ne nalazi");
  });
});

const row = (crop: string, municipality: string, good: number, land: number, score: number | null): CropMuniRow => ({
  crop, municipality, good_area_ha: good, land_ha: land, good_mean_score: score,
});

describe("cropFacts", () => {
  const rows = [
    row("sljiva", "niksic", 27000, 200000, 80),
    row("sljiva", "pljevlja", 20000, 134000, 84),
    row("sljiva", "berane", 6000, 30000, 88),
    row("sljiva", "bijelo_polje", 9000, 92000, 82),
    row("sljiva", "kolasin", 300, 89000, 95), // too small to win a score or a share
    row("sljiva", "bar", 4000, 59000, 70),
  ];

  it("gives a different place for each kind of fact", () => {
    const f = cropFacts(rows, { sljiva: "north" }).sljiva;
    expect(f.map((x) => x.kind)).toEqual(["largest", "score", "share", "north"]);
    expect(f[0]).toEqual({ kind: "largest", municipality: "niksic", value: 27000 });
    expect(f[1]).toEqual({ kind: "score", municipality: "berane", value: 88 });
    expect(f[2].municipality).toBe("berane"); // 20% of its land
    expect(f[2].value).toBe(20);
    expect(f[3]).toEqual({ kind: "north", municipality: "pljevlja", value: 20000 });
  });

  it("uses the coast for southern crops and vine, and skips the regional fact when it repeats the largest", () => {
    const vine = [row("vinova_loza", "podgorica", 20000, 145000, 70), row("vinova_loza", "ulcinj", 4800, 25000, 72)];
    expect(cropFacts(vine, { vinova_loza: "all" }).vinova_loza.at(-1)).toEqual({ kind: "coast", municipality: "ulcinj", value: 4800 });
    const coastOnly = [row("breskva", "bar", 900, 59000, 70)];
    expect(cropFacts(coastOnly, { breskva: "south" }).breskva.map((x) => x.kind)).toEqual(["largest", "score", "share"]);
  });

  it("adds the runner-up by area when every other fact names the same place", () => {
    const olive = [row("maslina", "ulcinj", 17800, 25800, 91), row("maslina", "bar", 9000, 59000, 85), row("maslina", "budva", 3000, 12000, 80)];
    const f = cropFacts(olive, { maslina: "south" }).maslina;
    expect(f.map((x) => x.kind)).toEqual(["largest", "score", "share", "second"]);
    expect(f[3]).toEqual({ kind: "second", municipality: "bar", value: 9000 });
    expect(factTip("maslina", f[3], "Bar")).toBe("Za maslinu je druga po pogodnoj površini opština Bar, oko 9.000 ha (procjena).");
  });

  it("returns no facts when nothing is suitable", () => {
    expect(cropFacts([row("breskva", "zabljak", 0, 44000, null)]).breskva).toEqual([]);
  });

  it("writes each fact as an honest estimate", () => {
    const f = cropFacts(rows, { sljiva: "north" }).sljiva;
    const names: Record<string, string> = { niksic: "Nikšić", berane: "Berane", pljevlja: "Pljevlja" };
    const lines = f.map((x) => factTip("sljiva", x, names[x.municipality]));
    for (const l of lines) expect(l).toMatch(/^(Za|Na) .*\(procjena\)\.$/);
    expect(lines[2]).toBe("Za šljivu je u Beranama najveći udio pogodnog zemljišta, oko 20% opštine (procjena).");
    expect(lines[3]).toContain("Na sjeveru je za šljivu najviše pogodne površine u Pljevljima");
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("falls back to 'u opštini' for an unknown slug", () => {
    expect(whereIn("tuzi", "Tuzi")).toBe("u opštini Tuzi");
    expect(fmtHa(34919.56)).toBe("34.900");
    expect(fmtHa(519.2)).toBe("520");
  });
});

describe("shipped best.json", () => {
  it("has at least two different tips for every crop", () => {
    const dir = fileURLToPath(new URL("../../public/data/suitability/", import.meta.url));
    const best = JSON.parse(readFileSync(dir + "best.json", "utf-8")) as { facts: Record<string, (CropFact & { name: string })[]> };
    for (const [crop, list] of Object.entries(best.facts)) {
      expect(new Set(list.map((f) => f.municipality)).size, crop).toBeGreaterThanOrEqual(2);
      for (const f of list) expect(factTip(crop, f, f.name)).toContain("(procjena)");
    }
  });

  it("lists a municipality for every crop in the index, with a display name", () => {
    const dir = fileURLToPath(new URL("../../public/data/suitability/", import.meta.url));
    const index = JSON.parse(readFileSync(dir + "index.json", "utf-8")) as { crops: { id: string }[]; municipalities: { slug: string }[] };
    const best = JSON.parse(readFileSync(dir + "best.json", "utf-8")) as { best: Record<string, { municipality: string; name: string; good_area_ha: number }> };
    const slugs = new Set(index.municipalities.map((m) => m.slug));
    for (const c of index.crops) {
      const b = best.best[c.id];
      expect(b, c.id).toBeDefined();
      expect(slugs.has(b.municipality)).toBe(true);
      expect(b.name.length).toBeGreaterThan(0);
      expect(b.good_area_ha).toBeGreaterThan(0);
    }
  });
});

describe("whomAcc", () => {
  it("puts the -a municipality names in the accusative for 'Izaberi ...', the rest stay as they are", () => {
    expect(whomAcc("podgorica", "Podgorica")).toBe("Podgoricu");
    expect(whomAcc("andrijevica", "Andrijevica")).toBe("Andrijevicu");
    expect(whomAcc("zeta", "Zeta")).toBe("Zetu");
    expect(whomAcc("pljevlja", "Pljevlja")).toBe("Pljevlja");
    expect(whomAcc("bijelo_polje", "Bijelo Polje")).toBe("Bijelo Polje");
    expect(whomAcc("niksic", "Nikšić")).toBe("Nikšić");
  });
});

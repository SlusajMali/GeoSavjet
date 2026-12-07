import { describe, expect, it } from "vitest";
import {
  CANNOT_SEE,
  nearKm,
  scoreBand,
  confidenceText,
  frostCapText,
  frostZoneText,
  factorRows,
  formatArea,
  formatDay,
  LAND_COVER_NOTE,
  noScoreText,
  noZonesLine,
  summaryLine,
  zoneLabels,
} from "./templates";

describe("popup texts", () => {
  it("says only that public green is not planted, and keeps the general reason elsewhere", () => {
    expect(noScoreText(true)).toEqual({ title: "Javna površina, ovdje se ne sadi.", text: null });
    expect(noScoreText(false).title).toBe("Za ovu tačku nema procjene");
    expect(noScoreText(false).text).toContain("izgrađeno zemljište");
    expect(noScoreText(true, true)).toEqual({ title: "Zgrada ili izgrađeno zemljište, ovdje se ne sadi.", text: null });
  });

  it("turns factor means into labelled rows with a level, in a fixed order, skipping missing values", () => {
    const rows = factorRows({ slope: 0.3, elevation: 1, ndvi: null, cold: 0.6 });
    expect(rows.map((r) => r.key)).toEqual(["elevation", "slope", "cold"]);
    expect(rows[0]).toMatchObject({ label: "Nadmorska visina", level: "dobro" });
    expect(rows[1]).toMatchObject({ label: "Nagib terena", level: "slabo" });
    expect(rows[2]).toMatchObject({ label: "Zimske temperature", level: "uslovno" });
  });

  it("explains each confidence level in a sentence", () => {
    expect(confidenceText("visoka")).toMatch(/^Pouzdanost: visoka/);
    expect(confidenceText("srednja")).toMatch(/^Pouzdanost: srednja/);
    expect(confidenceText("niska")).toMatch(/^Pouzdanost: niska/);
  });

  it("formats the satellite image date from days since 1970", () => {
    expect(formatDay(20696)).toBe("31. 8. 2026.");
  });

  it("lists what the satellite cannot see", () => {
    expect(CANNOT_SEE.length).toBeGreaterThanOrEqual(4);
    expect(CANNOT_SEE.join(" ")).toMatch(/zemljišt/i);
  });
});

describe("land cover labels (owner decision 2026-11-10)", () => {
  it("no longer lists land cover as a factor, even in old data", () => {
    expect(factorRows({ elevation: 1, landcover: 0.35 }).map((r) => r.key)).toEqual(["elevation"]);
  });


  it("flags trees from 30 % of the zone and says the threshold and the share", () => {
    expect(zoneLabels({ tree_share: 0.29 })).toEqual([]);
    const [tree] = zoneLabels({ tree_share: 0.64 });
    expect(tree.kind).toBe("trees");
    expect(tree.title).toBe("Provjeri na terenu: satelit ovdje vidi drveće (šumu ili postojeći zasad).");
    expect(tree.text).toContain("30 %");
    expect(tree.text).toContain("64 %");
  });

  it("labels an existing OSM plantation without changing anything else", () => {
    const labels = zoneLabels({ tree_share: 0, osm_plantation_share: 0.02 });
    expect(labels.map((l) => l.kind)).toEqual(["osm"]);
    expect(labels[0].title).toBe("Postojeći zasad (OSM, stvarni podaci)");
  });

  it("has no labels for zones built before the flags existed", () => {
    expect(zoneLabels({})).toEqual([]);
  });

  it("says honestly why land cover no longer lowers the score", () => {
    expect(LAND_COVER_NOTE).toMatch(/najviše manje pogodno/);
    expect(LAND_COVER_NOTE).not.toMatch(/\u2014/);
  });
});

describe("formatArea", () => {
  it("uses whole hectares from 10 ha, one decimal below, and square metres below 1 ha", () => {
    expect(formatArea(120000)).toBe("12 ha");
    expect(formatArea(34000)).toBe("3,4 ha");
    expect(formatArea(2800)).toBe("2.800 m²");
  });
});

describe("summaryLine", () => {
  const base = { cropId: "vinova_loza", municipality: "Bar", bestAreaM2: 120000, bestScore: 84.2 };

  it("writes the line the user approved, for 3 zones", () => {
    expect(summaryLine({ ...base, count: 3 })).toBe(
      "3 područja pogodna za vinovu lozu u opštini Bar. Najbolje: 12 ha, vrlo pogodno",
    );
  });

  it("agrees number and adjective: 1, 5, 11, 21, 22", () => {
    expect(summaryLine({ ...base, cropId: "maslina", count: 1 })).toMatch(/^1 područje pogodno za maslinu u opštini Bar/);
    expect(summaryLine({ ...base, count: 5 })).toMatch(/^5 područja pogodnih za vinovu lozu/);
    expect(summaryLine({ ...base, count: 11 })).toMatch(/^11 područja pogodnih za/);
    expect(summaryLine({ ...base, count: 21 })).toMatch(/^21 područje pogodno za/);
    expect(summaryLine({ ...base, count: 22 })).toMatch(/^22 područja pogodna za/);
  });

  it("uses the right form of every crop after 'za'", () => {
    const forms: Record<string, string> = {
      vinova_loza: "vinovu lozu", maslina: "maslinu", jabuka: "jabuku", sljiva: "šljivu",
      kruska: "krušku", dunja: "dunju", breskva: "breskvu",
    };
    for (const [id, form] of Object.entries(forms)) {
      expect(summaryLine({ ...base, cropId: id, count: 2 })).toContain(`pogodna za ${form} u opštini`);
    }
  });
});

describe("noZonesLine", () => {
  it("says so honestly and names the nearest municipality that has zones", () => {
    expect(noZonesLine({ cropId: "maslina", municipality: "Andrijevica", nearest: "Berane" })).toBe(
      "U opštini Andrijevica nema područja pogodnih za maslinu. Najbliža opština sa pogodnim područjima: Berane.",
    );
  });

  it("gives the straight-line distance to the nearest zone once, when the data has it", () => {
    expect(noZonesLine({ cropId: "breskva", municipality: "Bijelo Polje", nearest: "Kolašin", nearestKm: 23.4 })).toBe(
      "U opštini Bijelo Polje nema područja pogodnih za breskvu. Najbliže pogodno područje je u opštini Kolašin, " +
        "oko 23 km vazdušnom linijom.",
    );
    expect(noZonesLine({ cropId: "maslina", municipality: "Cetinje", nearest: "Bar", nearestKm: 2.46 })).toContain(
      "oko 2,5 km vazdušnom linijom.",
    );
    expect(noZonesLine({ cropId: "maslina", municipality: "Cetinje", nearest: "Bar", nearestKm: 0.4 })).toContain(
      "manje od 1 km vazdušnom linijom.",
    );
  });

  it("says no municipality has zones when there is no nearest", () => {
    expect(noZonesLine({ cropId: "maslina", municipality: "Žabljak", nearest: null, noneAnywhere: true })).toBe(
      "U opštini Žabljak nema područja pogodnih za maslinu, a nijedna opština nema pogodnih područja za ovu kulturu.",
    );
  });

  it("does not claim that no opština has zones when the nearest one is only unknown", () => {
    expect(noZonesLine({ cropId: "maslina", municipality: "Žabljak", nearest: null })).toBe(
      "U opštini Žabljak nema područja pogodnih za maslinu. Najbližu opštinu sa pogodnim područjima nismo uspjeli odrediti.",
    );
  });
});

describe("late-frost cap texts", () => {
  it("says why a point scores 50 and how often late frost hits", () => {
    expect(frostCapText(62, 50, "late_frost_0401")).toBe(
      "Kasni mraz poslije 1. aprila pogađa ovo mjesto u 62 % godina (prosjek 1991. do 2020.), pa je ocjena ograničena na 50: u takvim godinama mraz može oštetiti cvijet.",
    );
    expect(frostZoneText(23.4, 0.5, 50, "late_frost_0401")).toBe(
      "Kasni mraz poslije 1. aprila: u oko 23 % godina. Gdje pogađa u 50 % godina ili više, ocjena je ograničena na 50.",
    );
    expect(frostCapText(55, 50, "late_frost_0415")).toContain("poslije 15. aprila pogađa ovo mjesto u 55 %");
    expect(frostZoneText(40, 0.5, 50, "late_frost_0415")).toContain("poslije 15. aprila: u oko 40 %");
    expect(frostZoneText(40, 0.3, 50, "late_frost_0315")).toContain("poslije 15. marta: u oko 40 %");
  });
});

describe("scoreBand", () => {
  it("maps scores to the FAO class bands at the edges (more cases in classes.test.ts)", () => {
    expect([100, 76, 75, 50, 49, 25, 24].map(scoreBand)).toEqual([
      "vrlo pogodno", "vrlo pogodno", "pogodno uz ograničenja", "pogodno uz ograničenja", "manje pogodno", "manje pogodno", "nepogodno"]);
  });
});

describe("noZonesLine with nearest_kind (model v2)", () => {
  const base = { cropId: "maslina", municipality: "Žabljak", nearest: "Nikšić", nearestKm: 12.3 };
  it("names the class of the nearest zone when the data has it", () => {
    expect(noZonesLine({ ...base, nearestKind: "S1" })).toBe(
      "U opštini Žabljak nema područja pogodnih za maslinu. Najbliže vrlo pogodno područje je u opštini Nikšić, oko 12 km vazdušnom linijom.");
    expect(noZonesLine({ ...base, nearestKind: "S2" })).toContain("Najbliže područje pogodno uz ograničenja je u opštini Nikšić, oko 12 km");
    expect(noZonesLine({ ...base, nearestKm: null, nearestKind: "S2" })).toBe(
      "U opštini Žabljak nema područja pogodnih za maslinu. Najbliže područje pogodno uz ograničenja je u opštini Nikšić.");
  });
  it("keeps the old line without nearest_kind", () => {
    expect(noZonesLine({ ...base, nearestKind: null })).toBe(noZonesLine(base));
  });
});

describe("summaryLine with the class of the best zone", () => {
  it("takes the band from the class when given", () => {
    expect(summaryLine({ cropId: "jabuka", municipality: "Berane", count: 2, bestAreaM2: 50000, bestScore: 90, bestClass: "S2" })).toBe(
      "2 područja pogodna za jabuku u opštini Berane. Najbolje: 5 ha, pogodno uz ograničenja");
  });
});

describe("nearKm (no-zone window)", () => {
  it("says the distance once, rounded like the panel line", () => {
    expect(nearKm(49.2)).toBe("49 km");
    expect(nearKm(2.46)).toBe("2,5 km");
    expect(nearKm(0.4)).toBe("manje od 1 km");
  });
});

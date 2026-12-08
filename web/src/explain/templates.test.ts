import { describe, expect, it } from "vitest";
import {
  CANNOT_SEE,
  nearKm,
  scoreBand,
  formatArea,
  NO_SCORE,
  noZonesLine,
  summaryLine,
  zoneLabels,
} from "./templates";

describe("popup texts", () => {
  it("says why a point has no score", () => {
    expect(NO_SCORE.title).toBe("Za ovu tačku nema procjene");
    expect(NO_SCORE.text).toContain("izgrađeno zemljište");
  });

  it("lists what the satellite cannot see", () => {
    expect(CANNOT_SEE.length).toBeGreaterThanOrEqual(4);
    expect(CANNOT_SEE.join(" ")).toMatch(/zemljišt/i);
  });
});

describe("land cover labels (owner decision 2026-11-10)", () => {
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

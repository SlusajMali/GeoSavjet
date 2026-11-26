import { describe, expect, it } from "vitest";
import { ensembleNote, et0Line, FORECAST_LABEL, frostNightLine, frostPct, gddLine, heatLine, lightLine, soilLine } from "./agroforecast";
import type { AgroDay } from "../map/api";

const night = { date: "2026-11-24", members: 51, below: 26, share: 26 / 51, soilFrost: false, sensitive: true };
const day = (o: Partial<AgroDay>): AgroDay => ({ date: "2026-07-01", minC: 10, maxC: 20, rainMm: 0, et0Mm: null, sunshineS: null, radiationMJ: null, past: false, ...o });

describe("explain agroforecast", () => {
  it("frost share shows in 5 % steps, rounded down so it never crosses a tag cut-off", () => {
    expect([0.05, 0.1, 0.19, 0.2, 23 / 51, 0.45, 0.49, 0.5, 0.55, 1].map(frostPct)).toEqual([5, 10, 15, 20, 45, 45, 45, 50, 55, 100]);
    expect(frostNightLine({ ...night, below: 23, share: 23 / 51 })).toBe("Utorak 24.11. hladna noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, oko 45 % varijanti");
  });
  it("frost line", () => {
    expect(frostNightLine(night)).toBe("Utorak 24.11. hladna noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, oko 50 % varijanti");
    expect(frostNightLine({ ...night, soilFrost: true })).toBe("Utorak 24.11. hladna noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, oko 50 % varijanti, površina tla ispod 0 °C");
    expect(frostNightLine({ ...night, below: 1, share: 0.04 })).toBeNull();
  });
  it("ensemble note", () => {
    expect(ensembleNote(51)).toBe("51 varijanta modela ECMWF, mreža oko 25 km, korigovano na visinu parcele");
    expect(ensembleNote(50)).toContain("50 varijanti");
  });
  it("plural and empty note", () => {
    for (const [n, w] of [[11, "varijanti"], [41, "varijanta"], [42, "varijante"], [49, "varijanti"], [51, "varijanta"]] as const) expect(ensembleNote(n)).toContain(`${n} ${w} modela`);
    expect(ensembleNote(0)).toBe("");
  });
  it("gdd line", () => {
    expect(gddLine({ base: 4.5, season: 812.3, next16: 90, inSeason: true, seasonYear: 2027 })).toBe("Toplotni dani (GDD, baza 4,5 °C): 812,3 od 1. aprila, još oko 90 u narednih 16 dana.");
    expect(gddLine({ base: 10, season: 1500, next16: 0, inSeason: false, seasonYear: 2026 })).toBe("Prošla sezona (2026., od 1. aprila do 31. oktobra): 1500 toplotnih dana (GDD, baza 10 °C).");
    expect(gddLine(null)).toBeNull();
  });
  it("heat, light, et0, soil", () => {
    expect(heatLine([])).toBeNull();
    expect(heatLine([{ date: "2026-07-01", maxC: 36.4, dryAir: true }, { date: "2026-07-02", maxC: 37, dryAir: false }])).toBe("Toplotni stres, 35 °C i više: 1.7., 2.7., do 37 °C. Vrlo suh vazduh.");
    expect(lightLine(day({}))).toBeNull();
    expect(lightLine(day({ radiationMJ: 5.79, sunshineS: 36000 }))).toBe("Korisna svjetlost oko 12,7 mol/m² dnevno, sunca 10 h.");
    expect(et0Line([day({ et0Mm: 3.2 }), day({ et0Mm: 4 }), day({ et0Mm: null })])).toBe("Isparavanje (ET0) danas 3,2 mm, u narednom danu ukupno 4 mm.");
    const many = (k: number) => [day({ et0Mm: 1 }), ...Array.from({ length: k }, () => day({ et0Mm: 1 }))];
    expect(et0Line(many(3))).toBe("Isparavanje (ET0) danas 1 mm, u naredna 3 dana ukupno 3 mm.");
    expect(et0Line(many(16))).toBe("Isparavanje (ET0) danas 1 mm, u narednih 16 dana ukupno 16 mm.");
    expect(et0Line([day({ et0Mm: 3.2 }), day({ et0Mm: null })])).toBe("Isparavanje (ET0) danas 3,2 mm.");
    expect(et0Line([day({})])).toBeNull();
    expect(soilLine({ date: "x", t0C: 4.2, t6C: null, moisture: 0.31 })).toBe("Tlo: površina 4,2 °C, vlaga 0,31 m³/m³.");
    expect(soilLine({ date: "x", t0C: null, t6C: null, moisture: null })).toBeNull();
  });
  it("no em dash", () => {
    expect(FORECAST_LABEL).toBe("model, ne mjerenje na parceli");
    for (const s of [frostNightLine(night), ensembleNote(51), FORECAST_LABEL]) expect(s).not.toContain("\u2014");
  });
});

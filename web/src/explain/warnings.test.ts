import { describe, expect, it } from "vitest";
import { ADVISOR_NOTE, DISABLED_LINE, IRRIGATION_LIMITS, NO_RULES, irrigationLine, warningLine } from "./warnings";
import { alertLine } from "./parcel";
import type { ParcelWarning, WarningKind, WarningLevel } from "../analysis/warnings";
import type { IrrigationStatus } from "../analysis/waterbalance";

const w = (p: Partial<ParcelWarning> & { kind: WarningKind }): ParcelWarning => ({ level: "umjereno", dates: [], source: "x", ...p });

describe("warningLine", () => {
  it("plamenjaca past and forecast", () => {
    expect(warningLine(w({ kind: "plamenjaca", dates: ["2027-05-14", "2027-05-15"] }), "vinova_loza")).toBe(
      "Procjena: uslovi za prvu zarazu plamenjačom bili su ispunjeni 14. i 15. maja, palo je 10 mm kiše ili više pri temperaturi 10 °C ili više. To je rizik po pravilu 3-10, ne nalaz bolesti.",
    );
    expect(warningLine(w({ kind: "plamenjaca", dates: ["2027-05-25"], forecast: true }), "vinova_loza")).toBe(
      "Procjena: prognoza kiše 25. maja ispunjava uslove za prvu zarazu plamenjačom, 10 mm kiše ili više pri temperaturi 10 °C ili više. To je rizik po pravilu 3-10, ne nalaz bolesti.",
    );
  });
  it("pepelnica adds the second sentence only at visoko", () => {
    expect(warningLine(w({ kind: "pepelnica", level: "visoko", index: 60 }), "vinova_loza")).toBe(
      "Procjena: indeks rizika od pepelnice je 60 od 100, visok. Pri ovakvom vremenu gljiva se može razmnožiti otprilike svakih pet dana.",
    );
    expect(warningLine(w({ kind: "pepelnica", level: "umjereno", index: 40 }), "vinova_loza")).toBe("Procjena: indeks rizika od pepelnice je 40 od 100, umjeren.");
  });
  it("krastavost past, forecast, several dates, no temperature", () => {
    expect(warningLine(w({ kind: "krastavost", level: "nisko", dates: ["2027-04-12"], wetHours: 14, meanC: 12 }), "jabuka")).toBe(
      "Procjena: lišće je bilo vlažno 12. aprila, oko 14 sati pri prosječnih 12 °C, što po Millsovoj tablici odgovara slaboj zarazi krastavosti.",
    );
    expect(warningLine(w({ kind: "krastavost", level: "nisko", dates: ["2027-04-25", "2027-04-27"], forecast: true, wetHours: 21, meanC: 9.6 }), "jabuka")).toBe(
      "Procjena, prognoza: lišće bi moglo biti vlažno 25. i 27. aprila, najduže oko 21 sat pri prosječnih 10 °C, što po Millsovoj tablici odgovara slaboj zarazi krastavosti.",
    );
    expect(warningLine(w({ kind: "krastavost", level: "nisko", dates: ["2027-04-12"], wetHours: 14 }), "jabuka")).toBe(
      "Procjena: lišće je bilo vlažno 12. aprila, oko 14 sati, što po Millsovoj tablici odgovara slaboj zarazi krastavosti.",
    );
  });
  it("frost and heat reuse alertLine", () => {
    const f = w({ kind: "frost", level: "visoko", dates: ["2027-04-12"], extremeC: -3 });
    expect(warningLine(f, "jabuka")).toBe(alertLine({ kind: "frost", dates: f.dates, extremeC: -3, sensitive: true }, "jabuka"));
    const h = w({ kind: "heat", level: "visoko", dates: ["2027-07-12"], extremeC: 36 });
    expect(warningLine(h, "jabuka")).toBe(alertLine({ kind: "heat", dates: h.dates, extremeC: 36, sensitive: true }, "jabuka"));
  });
});

describe("irrigationLine", () => {
  it.each<[IrrigationStatus, string]>([
    [{ kind: "soon", inDays: 3, amountMm: 25, skippedDays: 0, soilWaterShare: 0.5 }, "Procjena: zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru."],
    [{ kind: "soon", inDays: 1, amountMm: 22, skippedDays: 0, soilWaterShare: 0.5 }, "Procjena: zalijte sutra, oko 22 mm, to jest 22 litra po kvadratnom metru."],
    [{ kind: "soon", inDays: 6, amountMm: 12, skippedDays: 0, soilWaterShare: 0.5 }, "Procjena: zalijte u narednih 6 dana, oko 12 mm, to jest 12 litara po kvadratnom metru."],
    [{ kind: "now", amountMm: 30, skippedDays: 0, soilWaterShare: 0.5 }, "Procjena: zalijte sada, oko 30 mm, to jest 30 litara po kvadratnom metru."],
    [{ kind: "none", skippedDays: 0, soilWaterShare: 0.5 }, "Procjena: navodnjavanje nije potrebno u narednih 7 dana."],
    [{ kind: "unknown", skippedDays: 9 }, "Procjena: nema dovoljno podataka o kiši i isparavanju za račun navodnjavanja."],
    [{ kind: "offseason" }, "Van sezone navodnjavanja (april do septembar)."],
    [{ kind: "uskoro" }, "Savjet za navodnjavanje ove kulture: uskoro."],
  ])("%j", (s, line) => expect(irrigationLine(s)).toBe(line));

  it.each([[1, "litar"], [2, "litra"], [11, "litara"], [21, "litar"], [22, "litra"], [24, "litra"], [25, "litara"]])("%i mm -> %s", (mm, word) => {
    expect(irrigationLine({ kind: "now", amountMm: mm, skippedDays: 0, soilWaterShare: 0.5 })).toContain(`to jest ${mm} ${word} po`);
  });
});

describe("constants and forbidden words", () => {
  it("copy", () => {
    expect(NO_RULES).toBe("Za ovu kulturu još nemamo pravilo.");
    expect(DISABLED_LINE).toBe("Krastavost jabuke: pravilo uskoro, čekamo izvornu tablicu.");
    expect(ADVISOR_NOTE).toBe("O zaštiti odlučite sa savjetodavcem ili agronomom, mi ne preporučujemo sredstva ni doze.");
    expect(IRRIGATION_LIMITS).toBe(
      "Račun pretpostavlja ilovasto tlo, korijen do jednog metra i punu zemlju početkom marta. Ne zna vaše tlo, nagib, travu među redovima ni zalivanja koja niste upisali dugmetom Zalio sam, a prognoza važi za ćeliju od 1 do 11 km. Mnogi vinogradi i maslinjaci se namjerno ne zalijevaju, pa za njih ovo čitajte kao podatak o suši.",
    );
  });
  it("no line contains a forbidden word", () => {
    const lines = [NO_RULES, DISABLED_LINE, ADVISOR_NOTE, IRRIGATION_LIMITS];
    const kinds: WarningKind[] = ["frost", "heat", "plamenjaca", "pepelnica", "krastavost"];
    const levels: WarningLevel[] = ["nisko", "umjereno", "visoko"];
    for (const crop of ["jabuka", "vinova_loza", "maslina", "orah"]) for (const kind of kinds) for (const level of levels) {
      for (const forecast of [false, true]) lines.push(warningLine(w({ kind, level, dates: ["2027-05-14"], forecast, extremeC: -3, index: 60, wetHours: 14, meanC: 12 }), crop));
    }
    const st: IrrigationStatus[] = [{ kind: "now", amountMm: 5, skippedDays: 0, soilWaterShare: 0.5 }, { kind: "soon", inDays: 2, amountMm: 5, skippedDays: 0, soilWaterShare: 0.5 }, { kind: "none", skippedDays: 0, soilWaterShare: 0.5 }, { kind: "unknown", skippedDays: 9 }, { kind: "offseason" }, { kind: "uskoro" }];
    st.forEach((s) => lines.push(irrigationLine(s)));
    for (const l of lines.map((x) => x.toLowerCase())) {
      expect(l).not.toMatch(/fungicid|doza|\bml\b|kg\/ha|\u2014/);
    }
  });
});

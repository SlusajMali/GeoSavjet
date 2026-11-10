import { describe, expect, it } from "vitest";
import { lakeState, monthRange, type LakeSeries, type MonthRecord } from "../analysis/water";
import { DISCLAIMER, explainLake } from "./water";

function rec(m: string, over: Partial<MonthRecord> = {}): MonthRecord {
  return { m, ext: 8, wf: 0.8, ndci: 0.02, red: 0.03, scenes: 6, sceneExt: 4, sceneNdci: 4, px: 1000, why: {}, ...over };
}
const wob = (i: number) => ((i * 7) % 5) / 100 - 0.02;
function series(to: string, f: (m: string, i: number) => Partial<MonthRecord>, id = "pivsko"): LakeSeries {
  return { id, label: "Pivsko jezero", scale_m: 20, outer_km2: 20, months: monthRange("2019-01", to).map((m, i) => rec(m, f(m, i))) };
}
const usual = (_m: string, i: number) => ({ ndci: 0.02 + wob(i), red: 0.03 + wob(i) / 10, ext: 8 + wob(i) });

const all = (e: ReturnType<typeof explainLake>) => [e.headline, e.confidence, ...e.lines.map((l) => l.text), ...e.notes, ...e.cannotSee].join("\n");

describe("explainLake", () => {
  const high = explainLake(lakeState(series("2025-07", (m, i) => (m === "2025-07" ? { ndci: 0.25 } : usual(m, i)))), "akumulacija");

  it("states the deviation as a procjena in the headline", () => {
    expect(high.headline).toBe("Pivsko jezero: izraženo odstupanje od uobičajenog; vrijedi provjeriti na licu mjesta (procjena)");
  });

  it("labels satellite values as stvarni podaci and comparisons as procjena", () => {
    const value = high.lines.find((l) => l.metric === "ndci" && l.label === "stvarni podaci")!;
    expect(value.text).toContain("0,250");
    expect(value.text).toContain("u julu 2025. godine");
    expect(value.text).toContain("Satelitska vrijednost");
    const cmp = high.lines.find((l) => l.metric === "ndci" && l.text.includes("U odnosu na isto doba godine"))!;
    expect(cmp.label).toBe("procjena");
    expect(cmp.text).toContain("znatno viša od uobičajene");
    expect(cmp.text).toContain("ranijih mjesečnih vrijednosti: 18");
  });

  it("every line carries one of the two labels", () => {
    for (const l of high.lines) expect(["stvarni podaci", "procjena"]).toContain(l.label);
  });

  it("always carries the disclaimer and the list of what the satellite cannot see", () => {
    expect(high.disclaimer).toBe(DISCLAIMER);
    expect(DISCLAIMER).toContain("a ne laboratorijska mjerenja");
    expect(DISCLAIMER).toContain("Nije izjava o ispravnosti vode za piće ni za kupanje");
    const text = high.cannotSee.join(" ");
    for (const w of ["Bakterije", "Hranjive materije", "teške metale", "Dubinu", "oblacima, ledom", "pravnu"]) expect(text).toContain(w);
  });

  it("never calls water safe, clean or drinkable", () => {
    const text = all(high).toLowerCase();
    for (const bad of ["bezbjedn", "siguran", "sigurna", "čista", "čist ", "pitka", "zagađena", "zagađen "]) expect(text).not.toContain(bad);
  });

  it("uses ijekavian and Latin script only", () => {
    const text = all(high);
    expect(text).not.toMatch(/[Ѐ-ӿ]/);
    for (const ekavian of ["mesec", "lepo", "reka", "vreme", "dete", "posle "]) expect(text).not.toContain(ekavian);
  });

  it("uses a comma as decimal sign and the feminine form for extent", () => {
    const e = explainLake(lakeState(series("2025-08", (m, i) => (m === "2025-08" ? { ext: 3.5 } : usual(m, i)))));
    const ext = e.lines.find((l) => l.metric === "ext" && l.label === "stvarni podaci")!;
    expect(ext.text).toContain("3,50 km²");
    expect(e.lines.find((l) => l.metric === "ext" && l.text.includes("U odnosu"))!.text).toContain("znatno manja od uobičajene");
  });

  it("says plainly that there is no history to compare with", () => {
    const s = series("2025-07", usual);
    s.months = s.months.filter((r) => r.m >= "2024-06");
    const e = explainLake(lakeState(s));
    expect(e.headline).toContain("nema dovoljno istorije za poređenje");
    expect(e.lines.some((l) => l.text.startsWith("Nema dovoljno istorije za poređenje"))).toBe(true);
  });

  it("gives a reason, not a number, when the latest month is empty", () => {
    const e = explainLake(lakeState(series("2025-09", (m, i) => (m === "2025-09" ? { ndci: null, red: null, ext: null, sceneNdci: 0, sceneExt: 0, px: 0, why: { ext: "oblaci", ndci: "oblaci" } } : usual(m, i)))));
    expect(e.lines.some((l) => l.text.includes("oblaci, magla ili sjenke"))).toBe(true);
    expect(e.lines.some((l) => l.text.includes("u avgustu") || l.text.includes("u avgustu 2025. godine"))).toBe(true);
  });

  it("explains a lake without any usable value honestly", () => {
    const e = explainLake(lakeState(series("2025-09", () => ({ ndci: null, red: null, ext: null, scenes: 0, sceneExt: 0, sceneNdci: 0, px: 0, why: { ext: "nema_snimaka", ndci: "nema_snimaka" } }))));
    expect(e.headline).toBe("Pivsko jezero: nema upotrebljivih satelitskih podataka");
    expect(e.confidence).toContain("nema podataka");
    expect(e.cannotSee.length).toBeGreaterThan(5);
  });

  it("adds lake-specific limits and quality notes", () => {
    const skadar = explainLake(lakeState(series("2025-07", usual, "skadarsko")));
    expect(skadar.cannotSee.join(" ")).toContain("poplava");
    const reservoir = explainLake(lakeState(series("2025-07", usual, "slano")));
    expect(reservoir.cannotSee.join(" ")).toContain("upravljanje akumulacijom");
    const stale = explainLake(lakeState(series("2025-12", (m, i) => (m > "2025-07" ? { ndci: null, red: null, ext: null, sceneNdci: 0, sceneExt: 0, why: { ext: "led", ndci: "led" } } : usual(m, i)))));
    expect(stale.confidence).toContain("slaba");
    expect(stale.notes.join(" ")).toContain("starija od dva mjeseca");
  });

  it("mentions the trend only as an indicator", () => {
    const rising = explainLake(lakeState(series("2025-07", (m) => ({ ndci: (Number(m.slice(0, 4)) - 2019) * 0.01 }))));
    const t = rising.lines.find((l) => l.text.startsWith("Kretanje kroz godine"))!;
    expect(t.label).toBe("procjena");
    expect(t.text).toContain("raste");
    expect(t.text).toContain("pokazatelj smjera, a ne dokaz");
  });
});

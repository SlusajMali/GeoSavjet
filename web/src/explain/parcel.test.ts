import { describe, expect, it } from "vitest";
import { alertLine, calmLine, ndviLines } from "./parcel";

describe("parcel texts", () => {
  it("names the night before the frost morning", () => {
    // 2026-11-19 is a Thursday
    expect(alertLine({ kind: "frost", dates: ["2026-11-19"], extremeC: -3, sensitive: false }, "vinova_loza"))
      .toBe("Mraz moguć u noći sa srijede na četvrtak, −3 °C (vazduh na 2 m, model). Za vinovu lozu ovo nije osjetljiv period, pa je šteta malo vjerovatna.");
    expect(alertLine({ kind: "frost", dates: ["2027-04-14", "2027-04-15"], extremeC: -2.4, sensitive: true }, "jabuka"))
      .toMatch(/^Mraz moguć u noćima s utorka na srijedu i sa srijede na četvrtak, −2 °C \(vazduh na 2 m, model\)\. To je osjetljiv period/);
  });
  it("heat uses the accusative day names", () => {
    expect(alertLine({ kind: "heat", dates: ["2026-07-15", "2026-07-18"], extremeC: 37.4, sensitive: true }, "maslina"))
      .toBe("Vrućina do 37 °C u srijedu i subotu. Biljke tada trebaju više vode.");
  });
  it("calm week and NDVI summary", () => {
    expect(calmLine()).toContain("−2 °C");
    expect(ndviLines({ recent: [], before: [], recentMean: null, beforeMean: null })[0]).toMatch(/nema nijednog snimka/);
    const l = ndviLines({ recent: [{ date: "2026-11-06", ndvi: 0.72 }], before: [{ date: "2025-11-01", ndvi: 0.6 }], recentMean: 0.58, beforeMean: 0.61 });
    expect(l).toEqual(["Zadnji snimak bez oblaka: 6. 11. 2026., NDVI 0,72.", "Prosjek zadnjih 12 mjeseci 0,58, slično kao godinu ranije (0,61)."]);
  });
});

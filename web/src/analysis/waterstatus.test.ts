import { describe, expect, it } from "vitest";
import { directionOf, readingAt, runLength, statusAt, type BodySeries, type MonthRecordX } from "./waterstatus";
import { confidenceText, danaVedrih, mjeseci, runText, statusHeadline } from "../explain/waterbody";

const rec = (m: string, ndci: number | null, extra: Partial<MonthRecordX> = {}): MonthRecordX => ({
  m, ext: null, wf: null, ndci, red: ndci === null ? null : 0.02, scenes: 4, sceneExt: 3, sceneNdci: ndci === null ? 0 : 3, px: 100, why: ndci === null ? { ndci: "oblaci" } : {}, ...extra,
});

/** 2019 to 2025: a flat-ish seasonal history, then 2026 months set by the caller. */
function series(tail: Array<[string, number | null]>, type: BodySeries["type"] = "sea", cov?: number): BodySeries {
  const months: MonthRecordX[] = [];
  for (let y = 2019; y <= 2025; y++) for (let mo = 1; mo <= 12; mo++) months.push(rec(`${y}-${String(mo).padStart(2, "0")}`, -0.1 + ((y * 7 + mo) % 5) * 0.004, cov === undefined ? {} : { cov }));
  for (const [m, v] of tail) months.push(rec(m, v, cov === undefined ? {} : { cov }));
  return { id: "t", label: "More: Test", type, scale_m: 20, outer_km2: 90, months };
}

describe("statusAt", () => {
  it("says usual for a value inside the history", () => {
    const s = statusAt(series([["2026-06", -0.098]]), "2026-06", "ndci");
    expect(s.direction).toBe("uobicajeno");
    expect(s.run.months).toBe(0);
  });
  it("counts how long a deviation has lasted and skips gaps without counting them", () => {
    const s = series([["2026-04", 0.05], ["2026-05", null], ["2026-06", 0.06], ["2026-07", 0.07]]);
    const run = runLength(s, "2026-07", "ndci");
    expect(directionOf(readingAt(s, "2026-07", "ndci").standing)).toBe("gore");
    expect(run.months).toBe(3);
    expect(run.span).toBe(4);
    expect(runText(statusAt(s, "2026-07", "ndci"))).toContain("3 mjeseca zaredom");
  });
  it("breaks the run at an opposite or usual month", () => {
    const s = series([["2026-04", 0.05], ["2026-05", -0.1], ["2026-06", 0.06]]);
    expect(runLength(s, "2026-06", "ndci").months).toBe(1);
  });
  it("never fills a cloudy month and gives no confidence", () => {
    const s = statusAt(series([["2026-06", null]]), "2026-06", "ndci");
    expect(s.reading.value).toBeNull();
    expect(s.confidence).toBe("nema");
    expect(statusHeadline("mora", "ndci", s)).toContain("Rupu ne popunjavamo");
  });
  it("caps a river at limited confidence and adds the narrow-river reason", () => {
    const s = statusAt(series([["2026-06", 0.05]], "river", 0.9), "2026-06", "ndci");
    expect(s.confidence).toBe("ogranicena");
    expect(s.why).toContain("uski_tok");
    expect(confidenceText("river", s)).toContain("uzak");
  });
  it("is good only with several clear days, long history and coverage", () => {
    expect(statusAt(series([["2026-06", -0.1]], "sea", 0.8), "2026-06", "ndci").confidence).toBe("dobra");
    const weak = series([["2026-06", -0.1]], "sea", 0.1);
    weak.months[weak.months.length - 1].sceneNdci = 1;
    expect(statusAt(weak, "2026-06", "ndci").confidence).toBe("slaba");
  });
  it("has no comparison in the first year", () => {
    const s = statusAt(series([]), "2019-07", "ndci");
    expect(s.direction).toBe("nema");
  });
});

describe("bosnian text", () => {
  it("never says safe or unsafe", () => {
    const s = statusAt(series([["2026-06", 0.08]]), "2026-06", "ndci");
    const all = [statusHeadline("mora", "ndci", s), runText(s) ?? "", confidenceText("sea", s)].join(" ").toLowerCase();
    expect(all).not.toMatch(/bezbjedn|sigurn|opasn|ispravn|zagađen/);
  });
  it("inflects counts", () => {
    expect(mjeseci(1)).toBe("1 mjesec");
    expect(mjeseci(3)).toBe("3 mjeseca");
    expect(mjeseci(11)).toBe("11 mjeseci");
    expect(danaVedrih(0)).toBe("nijedan vedar dan");
    expect(danaVedrih(2)).toBe("2 vedra dana");
  });
});

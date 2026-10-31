import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  MIN_BASELINE,
  classify,
  minEffect,
  lakeState,
  mannKendall,
  median,
  monthRange,
  monthsBetween,
  percentileRank,
  quantile,
  robustZ,
  seasonalBaseline,
  seasonalTrend,
  theilSen,
  type LakeSeries,
  type MonthRecord,
} from "./water";

const dataDir = fileURLToPath(new URL("../../public/data/water/", import.meta.url));

function rec(m: string, over: Partial<MonthRecord> = {}): MonthRecord {
  return { m, ext: 5, wf: 0.8, ndci: 0, red: 0.02, scenes: 6, sceneExt: 4, sceneNdci: 4, px: 1000, why: {}, ...over };
}

/** A lake with a small yearly wobble in July-ish months, so the spread is not zero. */
function series(from: string, to: string, f: (m: string, i: number) => Partial<MonthRecord> = () => ({}), over: Partial<LakeSeries> = {}): LakeSeries {
  return { id: "test", label: "Probno jezero", scale_m: 20, outer_km2: 10, months: monthRange(from, to).map((m, i) => rec(m, f(m, i))), ...over };
}

const wobble = (i: number) => ((i * 7) % 5) / 100 - 0.02; // deterministic -0.02 .. +0.02

describe("small statistics", () => {
  it("median and quantile", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(quantile([0, 10], 0.5)).toBe(5);
    expect(quantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4);
  });
  it("robust z uses the median and MAD, so one outlier in the baseline does not hide a deviation", () => {
    const base = [1, 1.1, 0.9, 1, 1.05, 0.95, 50];
    expect(robustZ(2, base)).toBeGreaterThan(5);
  });
  it("robust z falls back to the standard deviation when MAD is 0 and gives null without spread", () => {
    expect(robustZ(3, [1, 1, 1, 1, 2])).not.toBeNull();
    expect(robustZ(3, [1, 1, 1])).toBeNull();
    expect(robustZ(3, [])).toBeNull();
  });
  it("percentile rank handles ties", () => {
    expect(percentileRank(2, [1, 2, 3])).toBeCloseTo(0.5);
    expect(percentileRank(10, [1, 2, 3])).toBe(1);
    expect(percentileRank(0, [1, 2, 3])).toBe(0);
  });
  it("Mann-Kendall sees a clear rise, not noise", () => {
    const up = mannKendall([1, 2, 3, 4, 5, 6])!;
    expect(up.tau).toBe(1);
    expect(up.p).toBeLessThan(0.05);
    const flat = mannKendall([3, 1, 4, 1, 5, 2])!;
    expect(flat.p).toBeGreaterThan(0.1);
    expect(mannKendall([1, 2])).toBeNull();
  });
  it("Theil-Sen slope is the median pairwise slope", () => {
    expect(theilSen([2019, 2020, 2021], [1, 3, 5])).toBe(2);
  });
});

describe("months", () => {
  it("counts and lists months across a year change", () => {
    expect(monthsBetween("2024-11", "2025-02")).toBe(3);
    expect(monthRange("2024-11", "2025-02")).toEqual(["2024-11", "2024-12", "2025-01", "2025-02"]);
  });
});

describe("classify", () => {
  it("maps z-scores to wording classes", () => {
    expect(classify(null)).toBe("nema_poredenja");
    expect(classify(0.4)).toBe("uobicajeno");
    expect(classify(1.2)).toBe("vise");
    expect(classify(2.5)).toBe("znatno_vise");
    expect(classify(-1.2)).toBe("nize");
    expect(classify(-2.5)).toBe("znatno_nize");
  });
});

describe("seasonalBaseline", () => {
  const s = series("2019-01", "2025-12", (m, i) => ({ ndci: Number(m.slice(5)) + i / 1000 }));
  it("takes the same month and its neighbours from earlier years only", () => {
    const base = seasonalBaseline(s.months, "2025-07", "ndci");
    expect(base).toHaveLength(6 * 3); // 2019..2024 x (June, July, August)
    expect(base.every((v) => v >= 6 && v < 9)).toBe(true);
  });
  it("treats December and January as neighbours", () => {
    const base = seasonalBaseline(s.months, "2025-01", "ndci");
    expect(base.some((v) => v >= 12)).toBe(true);
    // 2019 has no December before it, so January 2019 + February 2019 count, December 2019..2023 count too
    expect(base.length).toBeGreaterThan(14);
  });
  it("skips missing values", () => {
    const holes = series("2019-01", "2025-07", (m) => (m.startsWith("2021") ? { ndci: null, why: { ndci: "oblaci" } } : {}));
    expect(seasonalBaseline(holes.months, "2025-07", "ndci")).toHaveLength(5 * 3);
  });
});

describe("seasonalTrend", () => {
  it("says raste for a steady rise over the summers", () => {
    const s = series("2019-01", "2025-12", (m) => ({ ndci: (Number(m.slice(0, 4)) - 2019) * 0.01 }));
    const t = seasonalTrend(s.months, "ndci");
    expect(t.direction).toBe("raste");
    expect(t.years).toBe(7);
    expect(t.slopePerYear).toBeCloseTo(0.01);
  });
  it("says pada for a fall and bez_trenda for noise", () => {
    expect(seasonalTrend(series("2019-01", "2025-12", (m) => ({ red: 0.1 - (Number(m.slice(0, 4)) - 2019) * 0.005 })).months, "red").direction).toBe("pada");
    const noisy = [0.02, 0.05, 0.01, 0.06, 0.02, 0.05, 0.03];
    expect(seasonalTrend(series("2019-01", "2025-12", (m) => ({ ndci: noisy[Number(m.slice(0, 4)) - 2019] })).months, "ndci").direction).toBe("bez_trenda");
  });
  it("makes no estimate with fewer than four usable years", () => {
    const s = series("2023-01", "2025-12", (m) => ({ ndci: Number(m.slice(0, 4)) / 1000 }));
    expect(seasonalTrend(s.months, "ndci").direction).toBe("nema_procjene");
  });
  it("ignores a year with only one usable summer month", () => {
    const s = series("2019-01", "2023-12", (m) => (m.startsWith("2021") && m !== "2021-07" ? { ndci: null, why: { ndci: "oblaci" } } : { ndci: 0.01 * (Number(m.slice(0, 4)) - 2018) }));
    expect(seasonalTrend(s.months, "ndci").years).toBe(4);
  });
});

describe("lakeState", () => {
  const usual = (_m: string, i: number) => ({ ndci: 0.02 + wobble(i), red: 0.03 + wobble(i) / 10, ext: 8 + wobble(i) });

  it("calls a latest value far above the lake's own summers znatno viša", () => {
    const s = series("2019-01", "2025-07", (m, i) => (m === "2025-07" ? { ndci: 0.25, red: 0.03, ext: 8 } : usual(m, i)));
    const st = lakeState(s);
    expect(st.latestMonth).toBe("2025-07");
    expect(st.metrics.ndci.standing).toBe("znatno_vise");
    expect(st.metrics.ndci.z!).toBeGreaterThan(2);
    expect(st.metrics.ndci.percentile).toBe(1);
    expect(st.metrics.ndci.baseline!.n).toBe(6 * 3);
    expect(st.attention).toBe("izrazito_odstupanje");
  });

  it("calls an ordinary month uobičajeno and sets no attention", () => {
    const s = series("2019-01", "2025-07", (m, i) => (m === "2025-07" ? { ndci: 0.02, red: 0.03, ext: 8 } : usual(m, i)));
    const st = lakeState(s);
    expect(st.metrics.ndci.standing).toBe("uobicajeno");
    expect(st.attention).toBe("bez_odstupanja");
  });

  it("treats LESS water as the direction that matters for extent", () => {
    const s = series("2019-01", "2025-08", (m, i) => (m === "2025-08" ? { ndci: 0.02, red: 0.03, ext: 3 } : usual(m, i)));
    const st = lakeState(s);
    expect(st.metrics.ext.standing).toBe("znatno_nize");
    expect(st.attention).toBe("izrazito_odstupanje");
  });

  it("does not compare when the history is shorter than the minimum baseline", () => {
    const s = series("2024-01", "2025-07", (m, i) => (m === "2025-07" ? { ndci: 0.9 } : usual(m, i)));
    const st = lakeState(s);
    expect(st.metrics.ndci.baseline!.n).toBeLessThan(MIN_BASELINE);
    expect(st.metrics.ndci.standing).toBe("nema_poredenja");
    expect(st.metrics.ndci.z).toBeNull();
    expect(st.attention).toBe("nema_poredenja");
    expect(st.qualityNotes).toContain("kratka_istorija");
  });

  it("uses the last usable month when the latest month is empty, and keeps the reason", () => {
    const s = series("2019-01", "2025-09", (m, i) =>
      m === "2025-09" ? { ndci: null, red: null, ext: null, scenes: 3, sceneExt: 0, sceneNdci: 0, px: 0, why: { ext: "oblaci", ndci: "oblaci" } } : usual(m, i));
    const st = lakeState(s);
    expect(st.latestMonth).toBe("2025-08");
    expect(st.seriesEnd).toBe("2025-09");
    expect(st.monthsStale).toBe(1);
    expect(st.metrics.ndci.reason).toBe("oblaci");
    expect(st.metrics.ndci.month).toBe("2025-08");
  });

  it("returns value null with a reason and no comparison when the lake never has a value", () => {
    const s = series("2019-01", "2025-09", () => ({ ndci: null, red: null, ext: null, scenes: 0, sceneExt: 0, sceneNdci: 0, px: 0, why: { ext: "nema_snimaka", ndci: "nema_snimaka" } }));
    const st = lakeState(s);
    expect(st.latestMonth).toBeNull();
    expect(st.quality).toBe("nema");
    expect(st.metrics.ndci.value).toBeNull();
    expect(st.metrics.ndci.reason).toBe("nema_snimaka");
    expect(st.attention).toBe("nema_poredenja");
  });

  it("marks quality slaba when the value is old and rests on a single day", () => {
    const s = series("2019-01", "2025-12", (m, i) => (m > "2025-07" ? { ndci: null, red: null, ext: null, scenes: 2, sceneExt: 0, sceneNdci: 0, px: 0, why: { ext: "led", ndci: "led" } } : m === "2025-07" ? { ...usual(m, i), sceneNdci: 1 } : usual(m, i)));
    const st = lakeState(s);
    expect(st.monthsStale).toBe(5);
    expect(st.quality).toBe("slaba");
    expect(st.qualityNotes).toEqual(expect.arrayContaining(["stari_podaci", "malo_snimaka", "led"]));
  });

  it("ignores differences below the noise floor even when the history is very tight", () => {
    // 0.045 is about 1.3 robust sigmas above the usual 0.02 (wobble +-0.02) but only 0.025 higher: below the 0.03 floor
    const s = series("2019-01", "2025-07", (m, i) => (m === "2025-07" ? { ndci: 0.047, red: 0.03, ext: 8 } : usual(m, i)));
    const st = lakeState(s);
    expect(st.metrics.ndci.z!).toBeGreaterThan(1);
    expect(st.metrics.ndci.standing).toBe("uobicajeno");
    expect(st.attention).toBe("bez_odstupanja");
    expect(minEffect("ext", -200)).toBe(10);
  });

  it("does not let the extent of a very small lake raise the attention flag", () => {
    const s = series("2019-01", "2025-08", (m, i) => (m === "2025-08" ? { ndci: 0.02, red: 0.03, ext: 1 } : usual(m, i)), { outer_km2: 0.4 });
    const st = lakeState(s);
    expect(st.metrics.ext.standing).toBe("znatno_nize");
    expect(st.attention).toBe("bez_odstupanja");
  });

  it("flags a small lake", () => {
    const s = series("2019-01", "2025-07", usual, { outer_km2: 0.5 });
    expect(lakeState(s).qualityNotes).toContain("mala_povrsina");
  });

  it("good data on a normal lake is dobra", () => {
    const st = lakeState(series("2019-01", "2025-07", usual));
    expect(st.quality).toBe("dobra");
    expect(st.qualityNotes).toEqual([]);
  });

  it("carries a trend for every metric", () => {
    const st = lakeState(series("2019-01", "2025-07", (m) => ({ ndci: (Number(m.slice(0, 4)) - 2019) * 0.01 })));
    expect(st.metrics.ndci.trend.direction).toBe("raste");
    expect(st.metrics.red.trend.direction).toBe("bez_trenda");
  });
});

describe("real data files (if built)", () => {
  const have = existsSync(dataDir + "summary.json");
  it.skipIf(!have)("every series loads and gives a state without throwing; nulls always carry a reason", async () => {
    const summary = JSON.parse(await readFile(dataDir + "summary.json", "utf-8"));
    expect(summary.lakes.length).toBeGreaterThanOrEqual(8);
    for (const l of summary.lakes) {
      const s = JSON.parse(await readFile(`${dataDir}series/${l.id}.json`, "utf-8")) as LakeSeries;
      for (const r of s.months) {
        if (r.ndci === null) expect(r.why.ndci, `${l.id} ${r.m}`).toBeDefined();
        if (r.ext === null) expect(r.why.ext, `${l.id} ${r.m}`).toBeDefined();
        if (r.ndci !== null) expect(r.sceneNdci).toBeGreaterThan(0);
      }
      const st = lakeState(s);
      expect(st.id).toBe(l.id);
    }
  });
});

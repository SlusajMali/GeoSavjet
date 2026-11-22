import { describe, expect, it } from "vitest";
import type { Hour } from "../map/api";
import { POWDERY_UCD, SCAB_MILLS, WET_BREAK_JOIN_H } from "./agro-params";
import { appleScab, downyPrimary310, isWet, powderyIndex, wetEvents } from "./disease";

const pad = (n: number) => String(n).padStart(2, "0");
/** One day of hours; f(hour) overrides the defaults (15 C, rh 50, no rain). */
function day(date: string, f: (h: number) => Partial<Hour> = () => ({}), n = 24): Hour[] {
  return Array.from({ length: n }, (_, h) => ({
    time: `${date}T${pad(h)}:00`, tC: 15, rh: 50, rainMm: 0, vpdKpa: null, soil0C: null, soil6C: null, soilM0_1: null, soilM1_3: null,
    ...f(h),
  }));
}
const hour = (o: Partial<Hour>): Hour => day("2027-05-10", () => o, 1)[0];

describe("isWet and wetEvents", () => {
  it("rain or rh >= 90 is wet, rh 89 is dry", () => {
    expect(isWet(hour({ rh: 90 }))).toBe(true);
    expect(isWet(hour({ rh: 89 }))).toBe(false);
    expect(isWet(hour({ rh: 50, rainMm: 0.1 }))).toBe(true);
  });
  it("an hour with rain and rh both missing ends the event", () => {
    const seq = [{ rh: 95 }, { rh: null, rainMm: null }, { rh: 95 }];
    expect(wetEvents(day("2027-05-10", (h) => seq[h] ?? { rh: 50 }, 3))).toHaveLength(2);
  });
  const withBreak = (gap: number) => {
    const wet = (n: number) => Array.from({ length: n }, () => ({ rh: 95 }));
    const dry = Array.from({ length: gap }, () => ({ rh: 50 }));
    const seq = [...wet(4), ...dry, ...wet(2)];
    return day("2027-05-10", (h) => seq[h] ?? { rh: 50 }, seq.length);
  };
  it("an 8 h dry break joins, 9 h splits", () => {
    expect(WET_BREAK_JOIN_H).toBe(8);
    const joined = wetEvents(withBreak(8));
    expect(joined).toHaveLength(1);
    expect(joined[0].wetHours).toBe(6);
    expect(wetEvents(withBreak(9))).toHaveLength(2);
  });
});

describe("downyPrimary310", () => {
  const two = (rainD: number, t: number, d = "2027-05-10", p = "2027-05-09") => [
    ...day(p, () => ({ tC: t })),
    ...day(d, (h) => ({ tC: t, rainMm: h === 12 ? rainD : 0 })),
  ];
  it("10 mm meets, 9.9 mm does not", () => {
    expect(downyPrimary310(two(10, 12))).toEqual(["2027-05-10"]);
    expect(downyPrimary310(two(9.9, 12))).toEqual([]);
  });
  it("mean 10 C meets, 9.9 C does not", () => {
    expect(downyPrimary310(two(10, 10))).toEqual(["2027-05-10"]);
    expect(downyPrimary310(two(10, 9.9))).toEqual([]);
  });
  it("6 mm late on D-1 plus 4 mm early on D meets on D", () => {
    const hs = [...day("2027-05-09", (h) => ({ rainMm: h === 23 ? 6 : 0 })), ...day("2027-05-10", (h) => ({ rainMm: h === 0 ? 4 : 0 }))];
    expect(downyPrimary310(hs)).toContain("2027-05-10");
  });
  it("6 mm at D-1 08:00 plus 4 mm at D 12:00 does not meet (28 h apart)", () => {
    const hs = [...day("2027-05-09", (h) => ({ rainMm: h === 8 ? 6 : 0 })), ...day("2027-05-10", (h) => ({ rainMm: h === 12 ? 4 : 0 }))];
    expect(downyPrimary310(hs)).toEqual([]);
  });
  it("a window with missing rain is skipped unless the known rain already meets", () => {
    const hs = (mm: number) => [...day("2027-05-09"), ...day("2027-05-10", (h) => ({ rainMm: h === 12 ? mm : h === 11 ? null : 0 }))];
    expect(downyPrimary310(hs(9))).toEqual([]);
    expect(downyPrimary310(hs(10))).toEqual(["2027-05-10"]);
  });
  it("same weather in July gives []", () => {
    expect(downyPrimary310(two(10, 12, "2027-07-10", "2027-07-09"))).toEqual([]);
  });
});

describe("powderyIndex", () => {
  const q = (d: string, extra: (h: number) => Partial<Hour> = () => ({}), n = 24) =>
    day(d, (h) => ({ ...(h >= 10 && h < 16 ? { tC: 25 } : {}), ...extra(h) }), n);
  const nq = (d: string) => day(d);
  const run = (kinds: string, build = (k: string, d: string) => (k === "q" ? q(d) : nq(d))) =>
    powderyIndex([...kinds].flatMap((k, i) => build(k, `2027-06-${pad(i + 1)}`)));
  it("two qualifying days give [], three start at startIndex", () => {
    expect(run("qq")).toEqual([]);
    expect(run("qqq")).toEqual([{ date: "2027-06-03", index: POWDERY_UCD.startIndex }]);
  });
  it("+20 per qualifying day, -10 per other day", () => {
    expect(run("qqqq").map((d) => d.index)).toEqual([60, 80]);
    expect(run("qqqn").map((d) => d.index)).toEqual([60, 50]);
  });
  it("a day reaching 35 C nets +10", () => {
    const r = powderyIndex([...q("2027-06-01"), ...q("2027-06-02"), ...q("2027-06-03"), ...q("2027-06-04", (h) => (h === 20 ? { tC: 35 } : {}))]);
    expect(r.map((d) => d.index)).toEqual([60, 70]);
  });
  it("clamps at 100 and 0", () => {
    expect(run("qqqqqq").map((d) => d.index)).toEqual([60, 80, 100, 100]);
    expect(run("qqqnnnnnnnn").at(-1)?.index).toBe(0);
  });
  it("needs 6 continuous hours", () => {
    const five = (d: string) => day(d, (h) => (h >= 10 && h < 15 ? { tC: 25 } : {}));
    expect(powderyIndex(["01", "02", "03"].flatMap((x) => five(`2027-06-${x}`)))).toEqual([]);
  });
  it("upper window bound counts, just above does not", () => {
    const at = (t: number) => ["01", "02", "03"].flatMap((x) => day(`2027-06-${x}`, (h) => (h >= 10 && h < 16 ? { tC: t } : {})));
    expect(powderyIndex(at(POWDERY_UCD.highC))).toHaveLength(1);
    expect(powderyIndex(at(POWDERY_UCD.highC + 0.1))).toEqual([]);
  });
  it("a day without temperatures is skipped and does not reset the streak", () => {
    const r = powderyIndex([...q("2027-06-01"), ...q("2027-06-02"), ...day("2027-06-03", () => ({ tC: null })), ...q("2027-06-04")]);
    expect(r).toEqual([{ date: "2027-06-04", index: 60 }]);
  });
  it("an out-of-season gap resets the index and the start streak", () => {
    const r = powderyIndex([...q("2027-09-28"), ...q("2027-09-29"), ...q("2027-09-30"), ...q("2027-10-01"), ...q("2028-04-01"), ...q("2028-04-02"), ...q("2028-04-03")]);
    expect(r).toEqual([{ date: "2027-09-30", index: 60 }, { date: "2028-04-03", index: 60 }]);
    const s = powderyIndex([...q("2027-09-29"), ...q("2027-09-30"), ...q("2028-04-01")]);
    expect(s).toEqual([]);
  });
  it("a 23-hour DST day counts once", () => {
    const r = powderyIndex([...q("2027-06-01"), ...q("2027-06-02"), ...q("2027-06-03", () => ({}), 23)]);
    expect(r).toEqual([{ date: "2027-06-03", index: 60 }]);
  });
});

describe("appleScab", () => {
  const wetHours = (tC: number, n: number) => day("2027-04-10", () => ({ tC, rh: 95 }), n);
  it("Mills table: exact hours infect, one less does not, midpoint interpolates", () => {
    expect(SCAB_MILLS.enabled).toBe(true);
    const [a, b] = SCAB_MILLS.table.filter((r) => r.tC === 10 || r.tC === 11);
    const need = Math.ceil(a.light);
    expect(appleScab(wetHours(10, need))).toHaveLength(1);
    expect(appleScab(wetHours(10, need))[0].severity).toBe("slaba");
    expect(appleScab(wetHours(10, need - 1))).toEqual([]);
    const mid = Math.ceil((a.light + b.light) / 2);
    expect(appleScab(wetHours(10.5, mid))).toHaveLength(1);
    expect(appleScab(wetHours(10.5, mid - 1))).toEqual([]);
  });
  it("outside the table range there is no infection", () => {
    expect(appleScab(wetHours(3, 24))).toEqual([]);
    expect(appleScab(wetHours(27, 24))).toEqual([]);
  });
  it("an event without any temperature has meanC null and is not judged", () => {
    const hs = day("2027-04-10", () => ({ tC: null, rh: 95 }));
    expect(wetEvents(hs)[0].meanC).toBeNull();
    expect(appleScab(hs)).toEqual([]);
  });
  it("is empty when disabled", () => {
    const was = SCAB_MILLS.enabled;
    SCAB_MILLS.enabled = false;
    try {
      expect(appleScab(wetHours(10, 24))).toEqual([]);
    } finally {
      SCAB_MILLS.enabled = was;
    }
  });
});

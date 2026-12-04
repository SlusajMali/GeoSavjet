import { describe, expect, it } from "vitest";
import { frostLimitC, parcelAlerts } from "./frost";

const d = (date: string, minC: number, maxC: number) => ({ date, minC, maxC });

describe("parcelAlerts", () => {
  it("flags frost at -2 °C or lower and marks the crop's sensitive months", () => {
    const a = parcelAlerts([d("2027-04-14", 1, 15), d("2027-04-15", -2, 12), d("2027-04-16", -3.4, 10)], "vinova_loza");
    expect(a).toEqual([{ kind: "frost", dates: ["2027-04-15", "2027-04-16"], extremeC: -3.4, sensitive: true }]);
  });
  it("frost outside the sensitive months is still reported, but not sensitive", () => {
    expect(parcelAlerts([d("2026-11-20", -5, 4)], "vinova_loza")[0].sensitive).toBe(false);
    expect(parcelAlerts([d("2026-11-20", -5, 4)], "nepoznata")[0].sensitive).toBe(false);
  });
  it("flags heat at 35 °C or more", () => {
    expect(parcelAlerts([d("2026-07-10", 22, 34.9), d("2026-07-11", 24, 37.2)], "maslina")).toEqual([{ kind: "heat", dates: ["2026-07-11"], extremeC: 37.2, sensitive: true }]);
  });
  it("olive: -7 °C in the hardened winter, -2 °C in spring growth", () => {
    expect([frostLimitC("maslina", "2026-12-10"), frostLimitC("maslina", "2027-04-10"), frostLimitC("jabuka", "2026-12-10")]).toEqual([-7, -2, -2]);
    expect(parcelAlerts([d("2026-12-10", -5, 4)], "maslina")).toEqual([]);
    expect(parcelAlerts([d("2026-12-10", -9, 1)], "maslina")).toEqual([{ kind: "frost", dates: ["2026-12-10"], extremeC: -9, sensitive: true }]);
    expect(parcelAlerts([d("2027-04-10", -2, 12)], "maslina")[0].sensitive).toBe(true);
  });
  it("gives nothing on a calm week", () => {
    expect(parcelAlerts([d("2026-05-01", 8, 22)], "jabuka")).toEqual([]);
  });
});

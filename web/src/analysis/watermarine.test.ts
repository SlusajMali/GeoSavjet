import { describe, expect, it } from "vitest";
import { marineNow, nearestBeach } from "./watermarine";

const H = {
  time: ["2026-11-18T09:00", "2026-11-18T10:00", "2026-11-18T11:00", "2026-11-19T00:00"],
  sea_surface_temperature: [17.1, 17.2, 17.4, 17.0],
  wave_height: [0.3, 0.5, 0.4, 0.9],
};

describe("marineNow", () => {
  it("takes the newest hour not after now and the highest wave of that day", () => {
    expect(marineNow(H, "2026-11-18T10:40")).toEqual({ sst: 17.2, wave: 0.5, waveDayMax: 0.5, at: "2026-11-18T10:00" });
    expect(marineNow(H, "2026-11-18T23:00")?.waveDayMax).toBe(0.5);
  });
  it("returns null before the first hour and when the model has no numbers", () => {
    expect(marineNow(H, "2026-11-18T08:00")).toBeNull();
    expect(marineNow({ time: ["2026-11-18T09:00"], sea_surface_temperature: [null], wave_height: [null] }, "2026-11-18T09:30")).toBeNull();
  });
});

describe("nearestBeach", () => {
  const beaches = [{ id: 1, c: [18.84, 42.28] as [number, number] }, { id: 2, c: [19.12, 41.88] as [number, number] }, { id: 3, c: null }];
  it("finds the closest beach with coordinates and its distance", () => {
    const r = nearestBeach(beaches, 19.1, 41.9)!;
    expect(r.beach.id).toBe(2);
    expect(r.km).toBeGreaterThan(1);
    expect(r.km).toBeLessThan(4);
  });
  it("is null for an empty list", () => expect(nearestBeach([], 19, 42)).toBeNull());
});

import { describe, expect, it } from "vitest";
import type { LatestScene, ParcelStatus } from "../map/cropstatus-feed";
import * as text from "../explain/cropstatus";
import { stateText, ZONE_LEGEND, ZONE_RAMP, zoneState, zoneView } from "./mp-zones";

const bbox: [number, number, number, number] = [0, 0, 1, 1];
const outline: [number, number][] = [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]];
const scene = (z: { cls: Uint8Array; uniform: boolean; tooSmall: boolean } | null, w = 4, h = 4): LatestScene =>
  ({ date: "2026-05-14", width: w, height: h, bbox, zones: { ndvi: z, ndre: null, ndmi: null } });
const status = (latest: LatestScene | null): ParcelStatus => ({ checked: 3, failed: 0, series: [], latest, drought: null });
const cls16 = (f: (i: number) => number) => Uint8Array.from({ length: 16 }, (_, i) => f(i));

describe("zoneState", () => {
  it("point for a parcel without outline, noScene without a clear scene", () => {
    expect(zoneState(status(scene({ cls: cls16(() => 2), uniform: false, tooSmall: false })), false)).toBe("point");
    expect(zoneState(status(null))).toBe("noScene");
    expect(zoneState(status(scene(null)))).toBe("noScene");
  });
  it("tooSmall under 12 pixels, uniform, zones", () => {
    expect(zoneState(status(scene({ cls: cls16(() => 0), uniform: false, tooSmall: true })))).toBe("tooSmall");
    expect(zoneState(status(scene({ cls: cls16(() => 2), uniform: true, tooSmall: false })))).toBe("uniform");
    expect(zoneState(status(scene({ cls: cls16((i) => (i % 3) + 1), uniform: false, tooSmall: false })))).toBe("zones");
  });
});

describe("zoneView draws only squares fully inside the outline", () => {
  it("a 4x4 grid over a square outline drops the border ring", () => {
    const v = zoneView(status(scene({ cls: cls16((i) => (i % 2 ? 1 : 3)), uniform: false, tooSmall: false })), outline);
    // the inner 2x2 is fully inside, the ring is not: 4 squares is under 12, so the parcel reads as too small
    expect(v.state).toBe("tooSmall");
  });
  it("keeps the inside and reports the weak side", () => {
    const w = 8, h = 8, big = Uint8Array.from({ length: w * h }, (_, i) => ((i % w) >= 5 ? 1 : (i % w) <= 1 ? 3 : 2));
    const v = zoneView(status(scene({ cls: big, uniform: false, tooSmall: false }, w, h)), [[-0.01, -0.01], [1.01, -0.01], [1.01, 1.01], [-0.01, 1.01]]);
    expect(v.state).toBe("zones");
    expect(v.weak).toBe("e");
    expect(v.strong).toBe("w");
    expect(Array.from(v.cls!).filter(Boolean).length).toBe(64);
    const tight = zoneView(status(scene({ cls: big, uniform: false, tooSmall: false }, w, h)), [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]);
    expect(Array.from(tight.cls ?? []).filter(Boolean).length).toBeLessThan(64);
  });
});

describe("ramp and text", () => {
  it("three ramp steps and the legend words", () => {
    expect(ZONE_RAMP).toHaveLength(3);
    expect(new Set(ZONE_RAMP).size).toBe(3);
    expect(ZONE_LEGEND.join(" / ")).toBe("slabije od prosjeka parcele / kao prosjek / jače od prosjeka parcele");
  });
  it("no state text has an em dash, undefined or NaN", () => {
    const all = [
      ...Object.values(text.ZONE_STATES).flatMap((s) => [s.title, s.body]),
      ...Object.values(text.tooSmallState(0.3)), ...Object.values(text.tooSmallState(0.7)),
      text.zoneHeadline("e", "w"), text.zoneHeadline("e", null), text.zoneHeadline(null, "sw"), text.zoneHeadline(null, null), text.zoneBody("e"), text.zoneBody(null),
      text.zoneCaption("2026-05-14", "e", "w"), text.seasonHeadline({ now: 0.62, before: 0.58 }), text.seasonHeadline({ now: 0.5, before: null }), text.seasonHeadline({ now: 0.5, before: 0.5 }),
      text.lastSceneLine("2026-11-06", "2026-11-26"), text.lastSceneLine("2026-11-26", "2026-11-26"), text.SEASON_NONE,
      stateText({ kind: "error", code: "search" }, null, undefined)!.body,
    ].join(" ");
    expect(all).not.toMatch(/—|undefined|NaN/);
    expect(text.zoneHeadline("e", "w")).toBe("Istočni dio parcele je slabiji od prosjeka, zapadni je jači.");
    expect(text.tooSmallState(0.3).body).toBe("Za zone treba bar 0,5 ha, a ova ima 0,3 ha. Dodajte uglove ili pogledajte prosjek.");
    expect(text.lastSceneLine("2026-11-06", "2026-11-26")).toBe("Zadnji snimak bez oblaka: 6. 11. 2026. (prije 20 dana).");
  });
  it("each status error gets its own honest state text", () => {
    expect(stateText({ kind: "error", code: "search" }, null, undefined)!.title).not.toBe(stateText({ kind: "error", code: "all-failed" }, null, undefined)!.title);
  });
});

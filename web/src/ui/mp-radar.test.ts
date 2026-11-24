import { describe, expect, it } from "vitest";
import { frameClock, playButton } from "./mp-radar";

describe("mp-radar", () => {
  it("frameClock gives the local window of the frames", () => {
    const f = { generated: 0, host: "https://tilecache.rainviewer.com", frames: [
      { time: Date.parse("2026-05-19T10:20:00Z") / 1000, path: "/a" },
      { time: Date.parse("2026-05-19T12:10:00Z") / 1000, path: "/b" },
    ] };
    expect(frameClock(f)).toEqual({ from: "12:20", to: "14:10", label: "12:20 do 14:10 · sada 14:10" });
  });

  it("frameClock uses winter time in January", () => {
    const f = { generated: 0, host: "h", frames: [{ time: Date.parse("2026-01-10T23:50:00Z") / 1000, path: "/a" }] };
    expect(frameClock(f)).toEqual({ from: "00:50", to: "00:50", label: "00:50 do 00:50 · sada 00:50" });
  });

  it("playButton: toggle normally, a next-frame button under reduced motion", () => {
    expect(playButton(false, false)).toEqual({ label: "Pusti", pressed: "false" });
    expect(playButton(false, true)).toEqual({ label: "Zaustavi", pressed: "true" });
    expect(playButton(true, false)).toEqual({ label: "Sljedeći snimak", pressed: null });
  });
});

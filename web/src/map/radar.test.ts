import { describe, it, expect, vi } from "vitest";
import fixture from "../analysis/__fixtures__/rainviewer-maps.json";
import { parseRadar, radarTileUrl, radarPoller, RADAR_MIN_REFRESH_MS, type RadarFrames } from "./radar";

describe("parseRadar", () => {
  it("keeps past frames only, ascending", () => {
    const r = parseRadar(fixture)!;
    expect(r.frames.length).toBe(fixture.radar.past.length);
    expect(r.frames.length).toBe(13);
    for (let i = 1; i < r.frames.length; i++) expect(r.frames[i].time).toBeGreaterThan(r.frames[i - 1].time);
    expect(r.host).toBe(fixture.host);
    expect(r.generated).toBe(fixture.generated);
  });
  it("empty past gives no frames, junk gives null", () => {
    expect(parseRadar({ radar: { past: [] }, host: "h", generated: 1 })).toEqual({ generated: 1, host: "h", frames: [] });
    expect(parseRadar({})).toBeNull();
    expect(parseRadar(null)).toBeNull();
  });
});

describe("radarTileUrl", () => {
  it("builds the template", () => {
    expect(radarTileUrl("https://tilecache.rainviewer.com", { time: 1, path: "/v2/radar/abc" }))
      .toBe("https://tilecache.rainviewer.com/v2/radar/abc/256/{z}/{x}/{y}/2/1_1.png");
  });
});

describe("radarPoller", () => {
  const mk = (generated: number): RadarFrames => ({ generated, host: "h", frames: [] });
  function setup(results: (RadarFrames | null)[], visible = () => true) {
    const timers: { fn: () => void; ms: number; id: number }[] = [];
    let id = 0;
    const fetch = vi.fn(async () => results.shift() ?? null);
    const onFrames = vi.fn();
    const p = radarPoller({
      fetch, onFrames, isVisible: visible,
      setTimer: (fn, ms) => { timers.push({ fn, ms, id: ++id }); return id; },
      clearTimer: (h) => { const i = timers.findIndex((t) => t.id === h); if (i >= 0) timers.splice(i, 1); },
    });
    return { p, timers, fetch, onFrames };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it("calls onFrames only when generated changes", async () => {
    const s = setup([mk(1), mk(1), mk(2)]);
    s.p.start(); await flush();
    s.timers[0].fn(); await flush();
    s.timers[0].fn(); await flush();
    expect(s.onFrames).toHaveBeenCalledTimes(2);
  });
  it("timer never below 5 min", async () => {
    const s = setup([mk(1)]);
    s.p.start(); await flush();
    expect(s.timers[0].ms).toBeGreaterThanOrEqual(RADAR_MIN_REFRESH_MS);
    expect(RADAR_MIN_REFRESH_MS).toBe(300_000);
  });
  it("no fetch while hidden", async () => {
    const s = setup([mk(1)], () => false);
    s.p.start(); await flush();
    expect(s.fetch).not.toHaveBeenCalled();
    expect(s.timers.length).toBe(1);
  });
  it("null fetch keeps last frames, no callback", async () => {
    const s = setup([mk(1), null]);
    s.p.start(); await flush();
    s.timers[0].fn(); await flush();
    expect(s.onFrames).toHaveBeenCalledTimes(1);
  });
  it("stop cancels the timer", async () => {
    const s = setup([mk(1)]);
    s.p.start(); await flush();
    s.p.stop();
    expect(s.timers.length).toBe(0);
  });
});

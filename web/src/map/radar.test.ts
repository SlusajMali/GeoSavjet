import { describe, it, expect, vi } from "vitest";
import fixture from "../analysis/__fixtures__/rainviewer-maps.json";
import { parseRadar, radarTileUrl, radarPoller, fetchRadarFrames, RADAR_MIN_REFRESH_MS, type RadarFrames } from "./radar";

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

describe("radarPoller robustness", () => {
  const mk = (generated: number): RadarFrames => ({ generated, host: "h", frames: [] });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  function rig(fetchFn: () => Promise<RadarFrames | null>, onFrames: (f: RadarFrames) => void) {
    const timers: { fn: () => void; id: number }[] = [];
    let id = 0;
    const p = radarPoller({
      fetch: fetchFn, onFrames, isVisible: () => true,
      setTimer: (fn) => { timers.push({ fn, id: ++id }); return id; },
      clearTimer: (h) => { const i = timers.findIndex((t) => t.id === h); if (i >= 0) timers.splice(i, 1); },
    });
    return { p, timers };
  }

  it("rejecting fetch still reschedules", async () => {
    const r = rig(async () => { throw new Error("x"); }, () => {});
    r.p.start(); await flush();
    expect(r.timers.length).toBe(1);
  });
  it("throwing onFrames still reschedules", async () => {
    const r = rig(async () => mk(1), () => { throw new Error("x"); });
    r.p.start(); await flush();
    expect(r.timers.length).toBe(1);
  });
  it("stop then start during in-flight fetch leaves one chain", async () => {
    let resolve!: (v: RadarFrames | null) => void;
    let calls = 0;
    const r = rig(() => (++calls === 1 ? new Promise((res) => { resolve = res; }) : Promise.resolve(mk(2))), () => {});
    r.p.start();
    r.p.stop();
    r.p.start(); await flush();
    resolve(mk(1)); await flush();
    expect(r.timers.length).toBe(1);
  });
});

describe("fetchRadarFrames", () => {
  it("parses ok response", async () => {
    const f = (async () => ({ ok: true, json: async () => fixture })) as unknown as typeof fetch;
    expect((await fetchRadarFrames(f))?.frames.length).toBe(13);
  });
  it("passes an abort signal for the timeout", async () => {
    let signal: unknown;
    await fetchRadarFrames((async (_u: string, init?: RequestInit) => ((signal = init?.signal), { ok: false })) as unknown as typeof fetch);
    expect(signal).toBeInstanceOf(AbortSignal);
  });
  it("null on not-ok and on throw", async () => {
    expect(await fetchRadarFrames((async () => ({ ok: false })) as unknown as typeof fetch)).toBeNull();
    expect(await fetchRadarFrames((async () => { throw new Error("x"); }) as unknown as typeof fetch)).toBeNull();
  });
});

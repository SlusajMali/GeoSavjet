import { describe, expect, it, vi } from "vitest";
import type { AgroDay, AgroForecast, Hour, SeasonDay } from "./api";
import { loadSpotWeek } from "./spotweek";

const TODAY = "2026-05-19";
const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
function fc(): AgroForecast {
  const days: AgroDay[] = [];
  const hours: Hour[] = [];
  for (let i = -7; i < 16; i++) {
    const date = add(TODAY, i);
    days.push({ date, minC: 12, maxC: 22, rainMm: 0, et0Mm: 3, sunshineS: 36000, radiationMJ: 20, past: i < 0 });
    for (let h = 0; h < 24; h++) hours.push({ time: `${date}T${String(h).padStart(2, "0")}:00`, tC: 15, rh: 50, rainMm: 0, vpdKpa: 1, soil0C: 10, soil6C: 9, soilM0_1: 0.3, soilM1_3: null });
  }
  return { source: "Open-Meteo", elevationM: null, today: TODAY, hours, days };
}
const season: SeasonDay[] = Array.from({ length: 80 }, (_, i) => ({ date: add("2026-03-01", i), minC: 8, maxC: 18, rainMm: 0, et0Mm: 3 })).filter((d) => d.date < TODAY);
const base = { elevation: async () => 100, ensemble: async () => null, season: async () => season, now: () => new Date(`${TODAY}T10:00:00Z`) };

// each test uses its own spot: the cache is keyed by rounded coordinates
describe("loadSpotWeek", () => {
  it("returns null when the forecast request rejects", async () => {
    const out = await loadSpotWeek(19.1, 42.1, "maslina", { ...base, forecast: vi.fn().mockRejectedValue(new Error("x")) });
    expect(out).toBeNull();
  });

  it("sets irrigation for a sourced crop", async () => {
    const out = await loadSpotWeek(19.2, 42.2, "maslina", { ...base, forecast: async () => fc() });
    expect(out?.irrigation).toBeTruthy();
    expect(out?.cropId).toBe("maslina");
  });

  it("reuses one request for two calls on the same spot", async () => {
    const forecast = vi.fn(async () => fc());
    await Promise.all([loadSpotWeek(19.3, 42.3, "maslina", { ...base, forecast }), loadSpotWeek(19.3001, 42.3001, "vinova_loza", { ...base, forecast })]);
    expect(forecast).toHaveBeenCalledTimes(1);
  });

  it("gives up on a hanging forecast after 15 s and does not cache it", async () => {
    vi.useFakeTimers();
    try {
      const forecast = vi.fn(() => new Promise<AgroForecast | null>(() => {}));
      const p = loadSpotWeek(19.5, 42.5, "maslina", { ...base, forecast });
      await vi.advanceTimersByTimeAsync(15_001);
      expect(await p).toBeNull();
      const ok = vi.fn(async () => fc());
      expect(await loadSpotWeek(19.5, 42.5, "maslina", { ...base, forecast: ok })).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks again after a failure", async () => {
    const forecast = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(fc());
    expect(await loadSpotWeek(19.4, 42.4, "maslina", { ...base, forecast })).toBeNull();
    expect(await loadSpotWeek(19.4, 42.4, "maslina", { ...base, forecast })).not.toBeNull();
  });
});

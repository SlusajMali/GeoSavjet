import { describe, expect, it } from "vitest";
import { fetchAgroForecast, fetchOutlook, parseAgroForecast, parseElevation, parseEnsemble, parseOutlook, parsePlaces, parseSeasonDaily, searchPlaces } from "./api";
import omForecast from "../analysis/__fixtures__/om-forecast.json";
import omEnsemble from "../analysis/__fixtures__/om-ensemble.json";
import omArchive from "../analysis/__fixtures__/om-archive.json";
import omElevation from "../analysis/__fixtures__/om-elevation.json";

const om = {
  elevation: 42.4,
  current: { temperature_2m: 11.2 },
  hourly: { soil_temperature_6cm: [9.5], soil_moisture_3_9cm: [0.31] },
  daily: {
    time: ["2026-11-02", "2026-11-03", "2026-11-04"],
    temperature_2m_min: [4, -1.5, 0],
    temperature_2m_max: [15, 12, 10],
    precipitation_sum: [0, 3.2, null],
  },
};

describe("Open-Meteo outlook", () => {
  it("shapes the answer and counts frost days (minimum 0 or lower)", () => {
    const o = parseOutlook(om)!;
    expect(o.days).toHaveLength(3);
    expect(o.frostDays).toBe(2);
    expect(o.elevationM).toBe(42);
    expect(o.soilC).toBe(9.5);
    expect(o.days[2].rainMm).toBe(0);
  });
  it("returns null for an empty or broken answer", () => {
    expect(parseOutlook(null)).toBeNull();
    expect(parseOutlook({ daily: { time: [] } })).toBeNull();
  });
  it("falls back to null when the service is down, and does not throw", async () => {
    const down = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    expect(await fetchOutlook(19.26, 42.44, down)).toBeNull();
  });
  it("asks once per place (cache)", async () => {
    let calls = 0;
    const f = (async () => {
      calls++;
      return new Response(JSON.stringify(om));
    }) as unknown as typeof fetch;
    await fetchOutlook(19.111, 42.111, f);
    await fetchOutlook(19.111, 42.111, f);
    expect(calls).toBe(1);
  });
});

describe("Photon places", () => {
  const photon = {
    features: [
      { geometry: { coordinates: [19.26, 42.44] }, properties: { name: "Podgorica", state: "Podgorica" } },
      { geometry: { coordinates: [19.1, 42.3] }, properties: { name: "Golubovci", district: "Zeta", city: "Podgorica" } },
      { geometry: { coordinates: [1, 2] }, properties: {} },
    ],
  };
  it("keeps named places with coordinates", () => {
    const p = parsePlaces(photon);
    expect(p).toHaveLength(2);
    expect(p[1].detail).toBe("Zeta, Podgorica");
  });
  it("short text asks nothing; failure gives null", async () => {
    expect(await searchPlaces("a", [18, 41, 20, 43])).toEqual([]);
    const down = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    expect(await searchPlaces("Golubovci", [18, 41, 20, 43], down)).toBeNull();
  });
});

describe("Open-Meteo agro fixtures", () => {
  it("parses elevation, null on empty", () => {
    expect(Number.isFinite(parseElevation(omElevation))).toBe(true);
    expect(parseElevation({})).toBeNull();
  });

  it("parses the agro forecast with past flags and null holes", () => {
    const f = parseAgroForecast(omForecast, omForecast.daily.time[7])!;
    expect(f.days).toHaveLength(22);
    expect(f.days.filter((d) => d.past)).toHaveLength(7);
    expect(f.hours).toHaveLength(f.days.length * 24);
    const last = f.hours[f.hours.length - 1];
    expect(last.soilM1_3).toBeNull();
    expect(f.hours.some((h) => Object.values(h).some((v) => Number.isNaN(v)))).toBe(false);
  });

  it("drops days without min or max and rejects empty input", () => {
    const j = structuredClone(omForecast) as unknown as { daily: { temperature_2m_min: (number | null)[] } };
    j.daily.temperature_2m_min[0] = null;
    expect(parseAgroForecast(j, "2026-11-22")!.days).toHaveLength(21);
    expect(parseAgroForecast({}, "2026-11-22")).toBeNull();
  });

  it("parses the ensemble: 51 members, 50 without member50", () => {
    const e = parseEnsemble(omEnsemble)!;
    expect(e.members).toHaveLength(51);
    expect(e.members.every((m) => m.length === e.times.length)).toBe(true);
    const j = structuredClone(omEnsemble) as { hourly: Record<string, unknown> };
    delete j.hourly.temperature_2m_member50;
    expect(parseEnsemble(j)!.members).toHaveLength(50);
  });

  it("parses season daily", () => {
    expect(parseSeasonDaily(omArchive)![0].date).toBe("2026-03-01");
  });

  it("fetchAgroForecast builds the URL and never throws", async () => {
    let url = "";
    const ok = (async (u: string) => ((url = u), { ok: true, json: async () => omForecast })) as unknown as typeof fetch;
    expect(await fetchAgroForecast(19.2636, 42.4411, 49, ok)).not.toBeNull();
    expect(url).toContain("past_days=7");
    expect(url).toContain("forecast_days=16");
    expect(url).toContain("elevation=49");
    const bad = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await fetchAgroForecast(18.1, 43.2, 12, bad)).toBeNull();
  });
});

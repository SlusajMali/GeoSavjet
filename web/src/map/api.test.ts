import { describe, expect, it } from "vitest";
import { fetchOutlook, parseOutlook, parsePlaces, searchPlaces } from "./api";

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

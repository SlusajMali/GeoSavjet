import { describe, expect, it, vi } from "vitest";
import { loadParcelFeed, todayInPodgorica } from "./parcel-feed";

const P = { lon: 19.26, lat: 42.44 };
const NOW = () => new Date("2026-05-19T10:00:00Z");

describe("todayInPodgorica", () => {
  it("uses the local date, not UTC", () => {
    expect(todayInPodgorica(new Date("2026-11-24T23:30:00Z"))).toBe("2026-11-25");
    expect(todayInPodgorica(new Date("2026-05-19T22:30:00Z"))).toBe("2026-05-20");
    expect(todayInPodgorica(new Date("2026-05-19T21:30:00Z"))).toBe("2026-05-19");
  });
});

describe("loadParcelFeed", () => {
  it("passes elevation on and asks the archive from 1 March to yesterday", async () => {
    const forecast = vi.fn().mockResolvedValue({ days: [] });
    const ensemble = vi.fn().mockResolvedValue({ members: [] });
    const season = vi.fn().mockResolvedValue([]);
    const feed = await loadParcelFeed(P, { elevation: vi.fn().mockResolvedValue(41), forecast, ensemble, season, now: NOW });
    expect(forecast).toHaveBeenCalledWith(P.lon, P.lat, 41);
    expect(ensemble).toHaveBeenCalledWith(P.lon, P.lat, 41);
    expect(season).toHaveBeenCalledWith(P.lon, P.lat, "2026-03-01", "2026-05-18");
    expect(feed).toMatchObject({ today: "2026-05-19", elevationM: 41 });
  });

  it("resolves with nulls when every fetcher fails or throws", async () => {
    const boom = vi.fn().mockRejectedValue(new Error("x"));
    const feed = await loadParcelFeed(P, { elevation: boom, forecast: boom, ensemble: vi.fn().mockResolvedValue(null), season: boom, now: NOW });
    expect(feed).toEqual({ today: "2026-05-19", elevationM: null, forecast: null, ensemble: null, season: null });
  });

  it("skips the archive on 1 March (no past day in the season yet)", async () => {
    const season = vi.fn();
    const feed = await loadParcelFeed(P, { elevation: vi.fn().mockResolvedValue(null), forecast: vi.fn().mockResolvedValue(null), ensemble: vi.fn().mockResolvedValue(null), season, now: () => new Date("2026-03-01T10:00:00Z") });
    expect(season).not.toHaveBeenCalled();
    expect(feed.season).toEqual([]);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { pvgisCalc, pvgisRetry } from "./api";

const answer = {
  inputs: { meteo_data: { radiation_db: "PVGIS-SARAH3", year_min: 2005, year_max: 2023 }, location: { elevation: 50 } },
  outputs: { totals: { fixed: { E_y: 1450.4, "H(i)_y": 1900 } }, monthly: { fixed: Array.from({ length: 12 }, (_, i) => ({ E_m: 60 + i })) } },
};
const ok = () => new Response(JSON.stringify(answer), { status: 200 });

afterEach(() => {
  vi.unstubAllGlobals();
  pvgisRetry();
});

describe("PVGIS calls", () => {
  it("after a failure it waits, and pvgisRetry makes the next call really ask PVGIS again", async () => {
    const f = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", f);
    const p = { angle: 30, aspect: 0, loss: 14 };
    await expect(pvgisCalc(42.11, 19.11, p)).rejects.toBeTruthy();
    const calls = f.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    await expect(pvgisCalc(42.11, 19.11, p)).rejects.toBeTruthy();
    expect(f.mock.calls.length).toBe(calls); // blocked, no new request
    f.mockImplementation(async () => ok());
    pvgisRetry();
    const r = await pvgisCalc(42.11, 19.11, p);
    expect(r.yearKwh).toBe(1450);
    expect(r.monthly).toHaveLength(12);
    expect(r.db).toBe("PVGIS-SARAH3");
  });
});

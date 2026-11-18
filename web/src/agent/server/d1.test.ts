import { beforeEach, describe, expect, it } from "vitest";
import { d1Shim } from "./__fixtures__/d1-shim";
import { d1Counter, limitConfig, resetBurst, takeQuota } from "./limits";

describe("D1 quota counters", () => {
  beforeEach(() => resetBurst());
  const T0 = Date.UTC(2026, 10, 9, 12);

  it("counts atomically, and an expired row starts again at 1", async () => {
    const db = d1Shim();
    let now = T0;
    const c = d1Counter(db, () => now);
    expect(await Promise.all([c.add("k", 100), c.add("k", 100), c.add("k", 100)])).toEqual([1, 2, 3]);
    expect(await c.get("k")).toBe(3);
    now += 101_000;
    expect(await c.get("k")).toBe(0);
    expect(await c.add("k", 100)).toBe(1);
  });

  it("enforces the visitor and the daily caps", async () => {
    const c = d1Counter(d1Shim(), () => T0);
    const cfg = { perIpPerHour: 2, dailyCap: 3, perMinute: 99 };
    expect(await takeQuota(c, "a", T0, cfg)).toBe("ok");
    expect(await takeQuota(c, "a", T0, cfg)).toBe("ok");
    expect(await takeQuota(c, "a", T0, cfg)).toBe("limit");
    expect(await takeQuota(c, "b", T0, cfg)).toBe("ok");
    expect(await takeQuota(c, "c", T0, cfg)).toBe("daily");
  });

  it("a D1 outage falls back to memory counting, it never lifts the caps", async () => {
    const db = d1Shim();
    db.fail = true;
    const c = d1Counter(db, () => T0);
    const cfg = { ...limitConfig({}), perIpPerHour: 2, perMinute: 99 };
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await takeQuota(c, "outage-visitor", T0, cfg));
    expect(r).toEqual(["ok", "ok", "limit", "limit"]);
  });
});

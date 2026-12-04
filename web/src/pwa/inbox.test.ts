import { describe, expect, it } from "vitest";
import type { KeyValue } from "../agent/history";
import { HEAVY_RAIN_MM, type DangerDay } from "../mail/danger";
import { buildInbox, INBOX_KEY, readInbox, refreshInbox } from "./inbox";

const mem = () => {
  const m = new Map<string, string>();
  const s: KeyValue = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  return { m, s };
};
const day = (date: string, o: Partial<DangerDay> = {}): DangerDay => ({ date, minC: 5, maxC: 15, rainMm: 0, gustKmh: 20, ...o });
const NOW = new Date("2026-04-10T10:00:00Z"); // April: frost month for the vine
const vine = { id: "a", cropId: "vinova_loza", lon: 19.26, lat: 42.44 };
const apple = { id: "b", cropId: "jabuka", lon: 19.1, lat: 42.9 };
const COLD = [day("2026-04-11", { minC: -3 }), day("2026-04-12")];
const CALM = [day("2026-04-11"), day("2026-04-12")];

describe("buildInbox", () => {
  it("builds the same alerts the danger mail would, one item per parcel", () => {
    const items = buildInbox([vine, apple], [COLD, CALM], NOW);
    expect(items.map((i) => i.parcelId)).toEqual(["a", "b"]);
    expect(items[0].checkedAt).toBe(NOW.toISOString());
    expect(items[0].alerts).toHaveLength(1);
    expect(items[0].alerts[0]).toMatchObject({ kind: "frost", dates: ["2026-04-11"], extreme: -3 });
    expect(items[0].alerts[0].lines.join(" ")).toContain("Mraz moguć u noći s petka na subotu");
    expect(items[1].alerts).toEqual([]);
  });

  it("reports heavy rain for any crop and keeps the order of the rules", () => {
    const wet = [day("2026-04-12", { rainMm: HEAVY_RAIN_MM })];
    expect(buildInbox([apple], [wet], NOW)[0].alerts.map((a) => a.kind)).toEqual(["rain"]);
  });

  it("gives an empty list for a missing forecast", () => {
    expect(buildInbox([vine], [], NOW)[0].alerts).toEqual([]);
  });
});

describe("refreshInbox and readInbox", () => {
  it("stores the alerts with their dates and reads them back", async () => {
    const { s } = mem();
    const out = await refreshInbox([vine, apple], s, { now: () => NOW, danger: async () => [COLD, CALM] });
    expect(out).toHaveLength(2);
    const back = readInbox(s, [vine, apple], NOW);
    expect(back).toEqual(out);
    expect(back[0].alerts[0].dates).toEqual(["2026-04-11"]);
  });

  it("keeps the previous item when the forecast does not arrive", async () => {
    const { s } = mem();
    await refreshInbox([vine], s, { now: () => NOW, danger: async () => [COLD] });
    const later = new Date("2026-04-10T12:00:00Z");
    const out = await refreshInbox([vine], s, { now: () => later, danger: async () => null });
    expect(out[0].checkedAt).toBe(NOW.toISOString());
    expect(out[0].alerts).toHaveLength(1);
  });

  it("drops alerts whose days are all past and parcels that were removed", async () => {
    const { s } = mem();
    await refreshInbox([vine, apple], s, { now: () => NOW, danger: async () => [COLD, CALM] });
    const week = new Date("2026-04-20T10:00:00Z");
    expect(readInbox(s, [vine, apple], week)[0].alerts).toEqual([]);
    expect(readInbox(s, [apple], NOW).map((i) => i.parcelId)).toEqual(["b"]);
  });

  it("splits a long list into requests of 50 points", async () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ id: `p${i}`, cropId: "jabuka", lon: 19, lat: 42.5 }));
    const sizes: number[] = [];
    const out = await refreshInbox(many, mem().s, { now: () => NOW, danger: async (pts) => { sizes.push(pts.length); return pts.map(() => CALM); } });
    expect(sizes).toEqual([50, 50, 20]);
    expect(out).toHaveLength(120);
  });

  it("survives broken, foreign or blocked storage", async () => {
    const { m, s } = mem();
    m.set(INBOX_KEY, "{not json");
    expect(readInbox(s, [vine], NOW)).toEqual([]);
    m.set(INBOX_KEY, JSON.stringify({ schema: 2, items: [] }));
    expect(readInbox(s, [vine], NOW)).toEqual([]);
    m.set(INBOX_KEY, JSON.stringify({ schema: 1, items: [null, { parcelId: "a", checkedAt: "x", alerts: [] }, { parcelId: "a", checkedAt: NOW.toISOString(), alerts: [{ kind: "bogus", dates: ["2026-04-11"], extreme: 1, lines: [] }, { kind: "rain", dates: ["2026-04-11"], extreme: 60, lines: ["x"] }] }] }));
    expect(readInbox(s, [vine], NOW)[0].alerts.map((a) => a.kind)).toEqual(["rain"]);
    const blocked: KeyValue = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} };
    expect(readInbox(blocked, [vine], NOW)).toEqual([]);
    expect(await refreshInbox([vine], blocked, { now: () => NOW, danger: async () => [COLD] })).toHaveLength(1);
    expect(readInbox(null, [vine], NOW)).toEqual([]);
  });
});

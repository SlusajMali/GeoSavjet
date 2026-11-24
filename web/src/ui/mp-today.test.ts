import { describe, expect, it } from "vitest";
import { zalioReduce, type ZalioState } from "./mp-today";

describe("zalioReduce", () => {
  it("zalioReduce: steps, bounds, one done state per tap, undo", () => {
    let s: ZalioState = { mm: 25, phase: "idle", lastMm: null };
    s = zalioReduce(s, { type: "inc" });
    expect(s.mm).toBe(30);
    s = zalioReduce({ ...s, mm: 100 }, { type: "inc" });
    expect(s.mm).toBe(100);
    s = zalioReduce({ ...s, mm: 5 }, { type: "dec" });
    expect(s.mm).toBe(5);
    s = zalioReduce({ ...s, mm: 25 }, { type: "tapped", ok: true });
    expect(s).toEqual({ mm: 25, phase: "done", lastMm: 25 });
    expect(zalioReduce(s, { type: "undo" })).toEqual({ mm: 25, phase: "idle", lastMm: null });
    expect(zalioReduce({ mm: 25, phase: "idle", lastMm: null }, { type: "tapped", ok: false }).phase).toBe("idle");
  });

  it("a second tap while done changes nothing, expire returns to idle", () => {
    const done: ZalioState = { mm: 25, phase: "done", lastMm: 25 };
    expect(zalioReduce(done, { type: "tapped", ok: true })).toBe(done);
    expect(zalioReduce(done, { type: "inc" })).toBe(done);
    expect(zalioReduce(done, { type: "expire" })).toEqual({ mm: 25, phase: "idle", lastMm: null });
  });
});

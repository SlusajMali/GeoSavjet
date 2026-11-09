import { describe, expect, it } from "vitest";
import { PLACEHOLDER, SECTION_COPY, STATUS_TEXT, canType, initialState, reduce } from "./geo-chat-model";

describe("GEO panel states", () => {
  it("opens, switches views and closes back to the chat view", () => {
    let s = reduce(initialState(), { type: "open" });
    expect(s.open).toBe(true);
    s = reduce(s, { type: "view", view: "list" });
    expect(s.view).toBe("list");
    s = reduce(s, { type: "close" });
    expect(s).toMatchObject({ open: false, view: "chat" });
  });

  it("one question at a time: send makes it busy, a reply frees it, a second send while busy changes nothing", () => {
    let s = reduce(reduce(initialState(), { type: "health", status: "ready" }), { type: "send" });
    expect(s.busy).toBe(true);
    expect(canType(s)).toBe(false);
    expect(reduce(s, { type: "send" })).toBe(s);
    s = reduce(s, { type: "reply", kind: "answer" });
    expect(s).toMatchObject({ busy: false, status: "ready" });
    expect(canType(s)).toBe(true);
  });

  it("server states block typing and show a reason; fixed replies keep the status", () => {
    for (const st of ["nokey", "region", "down", "daily"] as const) {
      const s = reduce(initialState(), { type: "health", status: st });
      expect(canType(s)).toBe(false);
      expect(STATUS_TEXT[st].length).toBeGreaterThan(20);
      expect(PLACEHOLDER[st]).not.toBe(PLACEHOLDER.ready);
    }
    expect(STATUS_TEXT.daily).toContain("GEO je za danas iskoristio dnevni limit, pokušajte sutra.");
    let s = reduce(reduce(initialState(), { type: "health", status: "ready" }), { type: "send" });
    s = reduce(s, { type: "reply", kind: "daily" });
    expect(s.status).toBe("daily");
    s = reduce(reduce(reduce(initialState(), { type: "health", status: "ready" }), { type: "send" }), { type: "reply", kind: "limit" });
    expect(s.status).toBe("ready");
    s = reduce(reduce(reduce(initialState(), { type: "health", status: "nokey" }), { type: "send" }), { type: "reply", kind: "local" });
    expect(s.status).toBe("nokey");
  });

  it("every page has a lede and two to four starter questions", () => {
    for (const c of Object.values(SECTION_COPY)) {
      expect(c.lede.length).toBeGreaterThan(40);
      expect(c.starters.length).toBeGreaterThanOrEqual(2);
      expect(c.starters.length).toBeLessThanOrEqual(4);
    }
  });
});

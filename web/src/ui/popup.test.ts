import { describe, expect, it } from "vitest";
import { STALE } from "./latest";
import { popupOrder, spotWeekLines } from "./popup";

describe("popupOrder", () => {
  it("zone card order", () => {
    expect(popupOrder({ inZone: true })).toEqual(["verdict", "limit", "risk", "week", "save", "why", "varieties", "kako"]);
  });
  it("point outside every zone", () => {
    expect(popupOrder({ inZone: false })).toEqual(["verdict", "why", "kako"]);
  });
});

describe("spotWeekLines", () => {
  it("the second click wins even when the first answer arrives last", async () => {
    const slow = () => new Promise<null>((ok) => setTimeout(() => ok(null), 30));
    const a = spotWeekLines(19, 42, "vinova_loza", slow);
    const b = spotWeekLines(19.1, 42.1, "vinova_loza", async () => null);
    expect(await b).toBeNull();
    expect(await a).toBe(STALE);
  });
  it("a failed forecast is null, never a throw", async () => {
    expect(await spotWeekLines(19, 42, "maslina", () => Promise.reject(new Error("down")))).toBeNull();
  });
});

describe("ratingBar (zone card factor bars)", () => {
  it("never shows a number past an edge the colour has not crossed", async () => {
    const { ratingBar } = await import("./popup");
    expect(ratingBar(84.6)).toEqual({ label: "84 od 100", color: "#3FA9DA" });
    expect(ratingBar(94.9)).toEqual({ label: "94 od 100", color: "#FC8A63" });
    expect(ratingBar(95)).toEqual({ label: "95 od 100", color: "#C25E00" });
  });
  it("gives nepogodno a neutral colour, not the manje pogodno blue", async () => {
    const { ratingBar } = await import("./popup");
    expect(ratingBar(39.9).color).toBe("var(--muted)");
    expect(ratingBar(40).color).toBe("#2A5DA8");
  });
});

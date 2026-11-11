import { describe, expect, it } from "vitest";
import { pickSegment } from "./racun-seg";

const segs = ["poljoprivreda", "poslovna", "solarni", "voda", "ekoloska"];

describe("racun.html segment choice", () => {
  it("takes ?s= when it names a segment", () => {
    expect(pickSegment("?s=voda", null, segs)).toBe("voda");
    expect(pickSegment("?s=voda", "solarni", segs)).toBe("voda");
  });
  it("falls back to the section of the #anchor, then to agriculture", () => {
    expect(pickSegment("?s=nesto", "solarni", segs)).toBe("solarni");
    expect(pickSegment("", null, segs)).toBe("poljoprivreda");
  });
});

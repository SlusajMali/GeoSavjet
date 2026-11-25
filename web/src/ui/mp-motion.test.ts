import { describe, expect, it } from "vitest";
import { revealNext } from "./mp-motion";

describe("revealNext", () => {
  it("revealNext: hysteresis between 10 and 15 percent", () => {
    expect(revealNext("out", 0.12, false)).toBe("out");
    expect(revealNext("out", 0.15, false)).toBe("in");
    expect(revealNext("in", 0.12, false)).toBe("in");
    expect(revealNext("in", 0.09, false)).toBe("out");
  });
  it("revealNext: reduced motion never hides text again", () => {
    expect(revealNext("in", 0, true)).toBe("in");
    expect(revealNext("out", 0.2, true)).toBe("in");
  });
});

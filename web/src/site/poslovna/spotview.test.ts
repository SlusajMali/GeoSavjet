import { afterEach, describe, expect, it, vi } from "vitest";
import { chip } from "./spotview";

afterEach(() => vi.unstubAllGlobals());

describe("chip", () => {
  it("renders nothing for stvarni podaci and procjena", () => {
    expect(chip("stvarni podaci")).toBeNull();
    expect(chip("procjena")).toBeNull();
  });
  it("renders the marker only for demo", () => {
    vi.stubGlobal("document", { createElement: () => ({ className: "", textContent: "" }) });
    const m = chip("demo");
    expect(m).toMatchObject({ className: "chip demo", textContent: "demo" });
  });
});

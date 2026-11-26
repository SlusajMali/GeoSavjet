import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNpy } from "./npy";

const fixture = () => {
  const b = readFileSync(new URL("./__fixtures__/s2-bbox-7x11x17.npy", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe("parseNpy", () => {
  it("reads the recorded Planetary Computer bbox answer", () => {
    const { shape, data } = parseNpy(fixture());
    expect(shape).toEqual([7, 11, 17]);
    expect(data.length).toBe(7 * 11 * 17);
    expect(data[0]).toBe(0x0833); // first byte pair after the header, 33 08 little endian
  });
  it("rejects NPY major versions other than 1 to 3", () => {
    const b = new Uint8Array(fixture());
    b[6] = 4;
    expect(() => parseNpy(b.buffer)).toThrow(/version/);
  });
  it("rejects something that is not NPY or a short body", () => {
    expect(() => parseNpy(new TextEncoder().encode("Internal Server Error").buffer as ArrayBuffer)).toThrow();
    expect(() => parseNpy(fixture().slice(0, 500))).toThrow();
  });
});

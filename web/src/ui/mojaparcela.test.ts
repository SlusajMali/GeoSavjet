import { describe, expect, it } from "vitest";
import { latestOnly, STALE } from "./mojaparcela";

describe("latestOnly", () => {
  it("latestOnly drops an older response that resolves last", async () => {
    const only = latestOnly<string>();
    let a!: (v: string) => void;
    const first = only(new Promise<string>((r) => { a = r; }));
    const second = only(Promise.resolve("B"));
    a("A");
    expect(await second).toBe("B");
    expect(await first).toBe(STALE);
  });
});

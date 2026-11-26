import { describe, expect, it } from "vitest";
import { latestOnly, STALE } from "./latest";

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
  it("cancel makes a call still on its way resolve to STALE", async () => {
    const only = latestOnly<string>();
    const p = only(Promise.resolve("A"));
    only.cancel();
    expect(await p).toBe(STALE);
  });
});

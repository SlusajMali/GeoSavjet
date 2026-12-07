import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Owner, 2026-12-07: a distance is said once, "49 km vazdušnom linijom", never with "ne po putu" after it.
// Only GEO's starter question may ask about it.
describe("distance copy", () => {
  it("never says 'ne po putu' outside the GEO starter question", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    const hits: string[] = [];
    for (const f of readdirSync(root, { recursive: true }) as string[]) {
      if (!/\.ts$/.test(f) || f.includes(".omc") || f.endsWith("distance-copy.test.ts")) continue;
      readFileSync(join(root, f), "utf8").split("\n").forEach((line, i) => {
        if (/ne po putu|vazdušna udaljenost/i.test(line) && !line.includes("Zašto je udaljenost vazdušna, a ne po putu?")) hits.push(`${f}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });
});

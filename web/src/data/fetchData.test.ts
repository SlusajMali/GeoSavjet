import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { DATA_VERSION, dataUrl } from "./fetchData";

describe("dataUrl", () => {
  it("appends the version", () => {
    expect(dataUrl("/data/a.json")).toBe(`/data/a.json?v=${DATA_VERSION}`);
  });
  it("keeps an existing query string and hash", () => {
    expect(dataUrl("/data/a.json?x=1")).toBe(`/data/a.json?x=1&v=${DATA_VERSION}`);
    expect(dataUrl("/data/a.json#h")).toBe(`/data/a.json?v=${DATA_VERSION}#h`);
  });
  it("has a real build-time version", () => {
    expect(DATA_VERSION).toMatch(/^[0-9a-f]{10}$/);
  });
});

describe("no page fetches /data/ without the helper", () => {
  const src = fileURLToPath(new URL("..", import.meta.url));
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(".ts") && !p.endsWith(".test.ts")) files.push(p);
    }
  };
  walk(src);
  it("every fetch( of a data URL goes through fetchData", () => {
    const bad = files.filter((f) => {
      if (f.endsWith("fetchData.ts")) return false;
      const t = readFileSync(f, "utf8");
      return /fetch\(\s*[^)]*data\//.test(t) || /fetch\(\s*(dataUrl|url|waterUrl)\(/.test(t) || /\bdata: waterUrl\(/.test(t) || /url: waterUrl\(/.test(t);
    });
    expect(bad).toEqual([]);
  });
});

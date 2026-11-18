// A D1 look-alike on node:sqlite, so tests run the real SQL of limits.ts and answers.ts (D1 is SQLite underneath).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { D1Like } from "../limits";

export function d1Shim(): D1Like & { raw: DatabaseSync; fail: boolean } {
  const raw = new DatabaseSync(":memory:");
  raw.exec(readFileSync(resolve(import.meta.dirname, "../../../../functions/geo/schema.sql"), "utf8"));
  const shim = {
    raw,
    fail: false,
    prepare(sql: string) {
      const st = raw.prepare(sql);
      return {
        bind: (...v: unknown[]) => {
          const check = () => { if (shim.fail) throw new Error("D1 down"); };
          return {
            first: async <T>() => { check(); return ((st.get(...(v as never[])) as T | undefined) ?? null); },
            all: async <T>() => { check(); return { results: st.all(...(v as never[])) as T[] }; },
            run: async () => { check(); const r = st.run(...(v as never[])); return { meta: { changes: Number(r.changes) } }; },
          };
        },
      };
    },
  };
  return shim as D1Like & { raw: DatabaseSync; fail: boolean };
}

// Build-time version of everything under public/data: a short hash of every file's relative path and bytes, in sorted order,
// so it is deterministic and changes whenever any data file changes (the browser then fetches ?v=<new> instead of its cached copy).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** full = hash the bytes (vite build, deterministic); otherwise a fast stamp of paths, sizes and mtimes (dev server, tests). */
export function dataVersion(root: string, full = true): string {
  const h = createHash("sha1");
  for (const f of walk(root).sort()) {
    h.update(relative(root, f).replaceAll("\\", "/") + "\0");
    if (full) h.update(readFileSync(f));
    else {
      const s = statSync(f);
      h.update(`${s.size}:${s.mtimeMs}`);
    }
  }
  return h.digest("hex").slice(0, 10);
}

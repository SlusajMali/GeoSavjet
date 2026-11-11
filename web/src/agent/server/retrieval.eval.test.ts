// Retrieval eval of the static index against backend/evals/retrieval_set.jsonl (56 labelled questions).
// Off by default. Run:  GEO_EVAL=1 npx vitest run src/agent/server/retrieval.eval.test.ts
// The dense rows need Ollama with bge-m3 on 127.0.0.1:11434 (same model as vectors.bin); without it they are skipped.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { GeoIndex } from "./retrieval";

const ROOT = resolve(import.meta.dirname, "../../../..");
const on = !!process.env.GEO_EVAL;

interface Item { id: string; cat: string; q: string; docs: string[] }

const buf = (p: string) => {
  const b = readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

async function embed(texts: string[]): Promise<number[][] | null> {
  try {
    // nosemgrep: react-insecure-request -- local Ollama on 127.0.0.1 in an opt-in eval test, never shipped
    const r = await fetch("http://127.0.0.1:11434/api/embed", { method: "POST", body: JSON.stringify({ model: "bge-m3", input: texts }) });
    const j = (await r.json()) as { embeddings: number[][] };
    return j.embeddings.map((v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); });
  } catch {
    return null;
  }
}

describe.skipIf(!on)("GEO retrieval eval", () => {
  it("reports recall and no-answer separation", { timeout: 600_000 }, async () => {
    const dir = process.env.GEO_EVAL_DIR ?? resolve(ROOT, "web/public/geo");
    const idx = new GeoIndex(buf(resolve(dir, "index.bin")), buf(resolve(dir, "vectors.bin")));
    const items = readFileSync(resolve(ROOT, "backend/evals/retrieval_set.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Item);
    const vecs = await embed(items.map((i) => i.q));
    const rows: string[] = [];
    for (const mode of vecs ? ["bm25", "hybrid"] : ["bm25"]) {
      let ans = 0, hit5 = 0, mrr = 0, tp = 0, fn = 0, unans = 0, ms = 0;
      const misses: string[] = [];
      // warm-up pass, so the timing below is the steady state of a warm Worker isolate
      items.forEach((it, i) => idx.search(it.q, { k: 5, queryVector: mode === "hybrid" ? vecs![i] : null }));
      items.forEach((it, i) => {
        const t0 = performance.now();
        const r = idx.search(it.q, { k: 5, queryVector: mode === "hybrid" ? vecs![i] : null });
        ms += performance.now() - t0;
        const answerable = it.docs.length > 0;
        if (process.env.GEO_EVAL === "2") console.log(`${mode} ${it.id} ${answerable ? "A" : "U"} bm25=${r.bestBm25.toFixed(1)} cov=${Math.max(0, ...r.hits.map((h) => h.coverage)).toFixed(2)} dense=${r.bestDense?.toFixed(3)}`);
        if (answerable) {
          ans++;
          const rank = r.hits.findIndex((h) => it.docs.includes(h.doc));
          if (rank >= 0) { hit5++; mrr += 1 / (rank + 1); } else misses.push(it.id);
          if (!r.evidence) fn++;
        } else {
          unans++;
          if (!r.evidence) tp++;
        }
      });
      rows.push(`${mode}: doc recall@5 ${(hit5 / ans).toFixed(3)}, MRR@5 ${(mrr / ans).toFixed(3)}, no-evidence on unanswerable ${tp}/${unans}, false no-evidence on answerable ${fn}/${ans}, ${(ms / items.length).toFixed(1)} ms per question, misses ${misses.join(" ")}`);
    }
    console.log(rows.join("\n"));
  });
});

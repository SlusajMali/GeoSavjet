// Suggests the similarity threshold for the semantic answer cache (answers.ts SEMANTIC_THRESHOLD, log-only for now).
// Off by default. Run:  GEO_EVAL=1 npx vitest run src/agent/server/semantic.eval.test.ts
// Needs Ollama with bge-m3 on 127.0.0.1:11434 (the model Workers AI serves as @cf/baai/bge-m3); skipped without GEO_EVAL.
// Pairs: hand-written paraphrases (should hit), hand-written near misses (must not hit), and every pair of different questions in
// backend/evals (different questions must not hit). The vectors go through the same projection as in production (GeoIndex.project).
// The threshold it prints is a starting point to be checked against the real `semantic_log` table in D1 after some traffic.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cosine, entitiesOf, quantise } from "./answers";
import { GeoIndex } from "./retrieval";

const ROOT = resolve(import.meta.dirname, "../../../..");
const on = !!process.env.GEO_EVAL;
const buf = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const lines = (f: string) => readFileSync(resolve(ROOT, "backend/evals", f), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, string>);

const PARAPHRASES: [string, string][] = [
  ["Koliko je maslina osjetljiva na mraz?", "Koliko mraza podnosi maslina?"],
  ["Kako zaštititi voćnjak od proljećnog mraza?", "Kako se voćnjak može zaštititi od proljećnog mraza?"],
  ["Koje sorte masline se najviše uzgajaju u Crnoj Gori?", "Koje su glavne sorte masline u Crnoj Gori?"],
  ["Kada se bere sljiva i kruska?", "Kad je berba šljive i kruške?"],
  ["Kako se sadi vinova loza?", "Kako da posadim vinovu lozu?"],
  ["Koliko je solarni potencijal u Nikšiću?", "Kakav je solarni potencijal u Nikšiću?"],
  ["Kako računate pogodnost za jabuku?", "Na koji način se računa pogodnost za jabuku?"],
  ["Šta znači ocjena kvaliteta vode na plaži?", "Šta označava ocjena kvaliteta vode za kupanje?"],
  ["Koja je najbolja kultura za sjever Crne Gore?", "Šta je najbolje saditi na sjeveru Crne Gore?"],
  ["Kako se bori maslinina muha?", "Kako suzbiti maslininu muhu?"],
];
const NEAR_MISSES: [string, string][] = [
  ["Koliko je maslina osjetljiva na mraz?", "Koliko je jabuka osjetljiva na mraz?"],
  ["Kada se bere jabuka?", "Kada se bere kruška?"],
  ["Koliko je solarni potencijal u Nikšiću?", "Koliko je solarni potencijal u Baru?"],
  ["Na kojem razmaku se sade masline, 5 m?", "Na kojem razmaku se sade masline, 50 m?"],
  ["Kako se sadi vinova loza?", "Kako se orezuje vinova loza?"],
  ["Koliko je maslina osjetljiva na mraz?", "Koliko je maslina osjetljiva na sušu?"],
  ["Kako računate pogodnost za jabuku?", "Kako računate pogodnost za breskvu?"],
  ["Koliko košta sadnica masline?", "Koliko košta sadnica vinove loze?"],
  ["Kolika je doza bakra za vinovu lozu, 2 kg?", "Kolika je doza bakra za vinovu lozu, 20 kg?"],
  ["Kvalitet vode u Budvi", "Kvalitet vode u Ulcinju"],
];

async function embed(texts: string[]): Promise<number[][] | null> {
  try {
    // nosemgrep: react-insecure-request -- local Ollama on 127.0.0.1 in an opt-in eval test, never shipped
    const r = await fetch("http://127.0.0.1:11434/api/embed", { method: "POST", body: JSON.stringify({ model: "bge-m3", input: texts }) });
    const j = (await r.json()) as { embeddings?: number[][] };
    return j.embeddings ?? null;
  } catch { return null; }
}

describe.skipIf(!on)("semantic cache threshold", () => {
  it("prints paraphrase vs near-miss similarity and a suggested threshold", { timeout: 300_000 }, async () => {
    const idx = new GeoIndex(buf(resolve(ROOT, "web/public/geo/index.bin")), buf(resolve(ROOT, "web/public/geo/vectors.bin")));
    const evalQs = [...new Set([...lines("questions.jsonl").map((x) => x.question), ...lines("retrieval_set.jsonl").map((x) => x.q)])];
    const texts = [...new Set([...PARAPHRASES.flat(), ...NEAR_MISSES.flat(), ...evalQs])];
    const raw = await embed(texts);
    if (!raw) { console.log("bge-m3 on Ollama is not available (ollama pull bge-m3): nothing measured"); return; }
    const vec = new Map(texts.map((t, i) => [t, quantise(idx.project(raw[i])!)]));
    const sim = ([a, b]: [string, string]) => cosine(vec.get(a)!, vec.get(b)!);
    const para = PARAPHRASES.map(sim).sort((a, b) => a - b);
    const miss = NEAR_MISSES.map((p) => ({ p, s: sim(p), guarded: entitiesOf(p[0]) !== entitiesOf(p[1]) })).sort((a, b) => b.s - a.s);
    // every pair of different eval questions that the entity guard would let through is a possible wrong hit
    const open: number[] = [];
    const openPairs: [number, string, string][] = [];
    for (let i = 0; i < evalQs.length; i++) for (let j = i + 1; j < evalQs.length; j++)
      if (entitiesOf(evalQs[i]) === entitiesOf(evalQs[j])) { const v = sim([evalQs[i], evalQs[j]]); open.push(v); openPairs.push([v, evalQs[i], evalQs[j]]); }
    open.sort((a, b) => b - a);
    // the eval questions include real paraphrases (0.99 pairs), so they are listed for a human to judge, not counted as errors
    const worstOpen = Math.max(0, ...miss.filter((m) => !m.guarded).map((m) => m.s));
    const suggested = Math.min(0.99, Math.max(0.9, Math.ceil((worstOpen + 0.005) * 100) / 100)); // never below 0.90, a safety margin
    const hits = para.filter((s) => s >= suggested).length;
    console.log(
      [
        `paraphrase similarity: min ${para[0].toFixed(3)}, median ${para[Math.floor(para.length / 2)].toFixed(3)}, max ${para.at(-1)!.toFixed(3)}`,
        ...miss.map((m) => `near miss ${m.s.toFixed(3)} ${m.guarded ? "(blocked by entity guard)" : "(NOT blocked by guard)"}: ${m.p[0]} | ${m.p[1]}`),
        `closest different eval questions that pass the entity guard: ${open.slice(0, 3).map((x) => x.toFixed(3)).join(", ") || "none"} (${open.length} pairs)`,
        ...openPairs.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([v, a, b]) => `closest different eval pair, judge by eye ${v.toFixed(3)}: ${a} | ${b}`),
        `suggested threshold: ${suggested.toFixed(2)} (just above the worst unguarded near miss, at least 0.90); it would serve ${hits}/${para.length} paraphrases`,
      ].join("\n"),
    );
    expect(suggested).toBeGreaterThan(0);
  });
});

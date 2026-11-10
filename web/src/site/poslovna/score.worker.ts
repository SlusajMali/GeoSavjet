// Scores a municipality off the main thread, so the page never freezes while the Huff or coverage maths runs.
// The maths is analysis/location.ts, unchanged. Only the newest request is worked on.
import type { FeatureSet, LocationConfig, ScoredCell, TopResult } from "../../analysis/location";
import { scoreAll } from "./runscore";

export interface LoadMsg { kind: "load"; key: string; fs: FeatureSet }
export interface ScoreMsg { kind: "score"; id: number; key: string; typeKey: string; cfg: LocationConfig; muni: number; benchmark: number }
export type InMsg = LoadMsg | ScoreMsg;
export type OutMsg =
  | { kind: "progress"; id: number; done: number; total: number }
  | { kind: "done"; id: number; scored: ScoredCell[]; top: TopResult | null }
  | { kind: "error"; id: number; message: string };

const ctx = self as unknown as { postMessage(m: OutMsg): void; onmessage: ((e: MessageEvent<InMsg>) => void) | null };
const sets = new Map<string, FeatureSet>();
let latest: ScoreMsg | null = null;
let queued = false;

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.kind === "load") {
    sets.set(m.key, m.fs);
    while (sets.size > 4) sets.delete(sets.keys().next().value as string);
    return;
  }
  latest = m;
  if (!queued) {
    queued = true;
    setTimeout(drain, 0);
  }
};

function drain() {
  queued = false;
  const m = latest;
  latest = null;
  if (!m) return;
  try {
    const fs = sets.get(m.key);
    if (!fs) throw new Error("Podaci nisu stigli u radnu nit.");
    const r = scoreAll(fs, m.cfg, m.typeKey, m.muni, m.benchmark, (done, total) => ctx.postMessage({ kind: "progress", id: m.id, done, total }));
    ctx.postMessage({ kind: "done", id: m.id, ...r });
  } catch (err) {
    ctx.postMessage({ kind: "error", id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
}

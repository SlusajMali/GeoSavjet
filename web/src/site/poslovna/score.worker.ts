// Scores a municipality off the main thread, so dragging a weight slider never freezes the page.
// The maths is analysis/location.ts, unchanged. Only the newest request is worked on.
import { scoreMunicipality, topPlaces, type FeatureSet, type LocationConfig, type Place, type ScoredCell } from "../../analysis/location";

export interface LoadMsg { kind: "load"; key: string; fs: FeatureSet }
export interface ScoreMsg { kind: "score"; id: number; key: string; typeKey: string; cfg: LocationConfig; muni: number }
export type InMsg = LoadMsg | ScoreMsg;
export type OutMsg =
  | { kind: "progress"; id: number; done: number; total: number }
  | { kind: "done"; id: number; scored: ScoredCell[]; places: Place[] }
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
    let scored: ScoredCell[] = [];
    if (m.muni >= 0) scored = scoreMunicipality(fs, m.cfg, m.typeKey, m.muni);
    else {
      const n = fs.municipalities.length;
      for (let i = 0; i < n; i++) {
        scored.push(...scoreMunicipality(fs, m.cfg, m.typeKey, i));
        ctx.postMessage({ kind: "progress", id: m.id, done: i + 1, total: n });
      }
    }
    const signal = scored.length > 0 && Math.max(...scored.map((s) => s.score)) > 0;
    const places = m.muni >= 0 && signal ? topPlaces(scored, fs, m.cfg, m.typeKey, 3) : [];
    ctx.postMessage({ kind: "done", id: m.id, scored, places });
  } catch (err) {
    ctx.postMessage({ kind: "error", id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
}

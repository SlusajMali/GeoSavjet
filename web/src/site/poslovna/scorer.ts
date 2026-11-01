// Main-thread side of the scoring worker. Falls back to scoring in the page when workers are not available.
import { scoreMunicipality, topPlaces, type FeatureSet, type LocationConfig, type Place, type ScoredCell } from "../../analysis/location";
import type { InMsg, OutMsg } from "./score.worker";

export interface ScoreResult {
  scored: ScoredCell[];
  places: Place[];
}

export class Scorer {
  private worker: Worker | null = null;
  /** Mirrors the worker's cache: oldest key leaves first, four at most. */
  private loaded: string[] = [];
  private nextId = 0;
  private waiting = new Map<number, { res: (r: ScoreResult | null) => void; rej: (e: Error) => void; progress?: (done: number, total: number) => void }>();

  constructor() {
    try {
      this.worker = new Worker(new URL("./score.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<OutMsg>) => this.onMessage(e.data);
      this.worker.onerror = () => { this.worker = null; };
    } catch {
      this.worker = null;
    }
  }

  private onMessage(m: OutMsg) {
    const w = this.waiting.get(m.id);
    if (!w) return;
    if (m.kind === "progress") return w.progress?.(m.done, m.total);
    this.waiting.delete(m.id);
    // an older request that was overtaken inside the worker never answers, so settle it as stale
    for (const [id, o] of this.waiting) if (id < m.id) { o.res(null); this.waiting.delete(id); }
    if (m.kind === "done") w.res({ scored: m.scored, places: m.places });
    else w.rej(new Error(m.message));
  }

  /** Resolves with null when a newer request replaced this one. */
  async score(key: string, fs: FeatureSet, typeKey: string, cfg: LocationConfig, muni: number, progress?: (done: number, total: number) => void): Promise<ScoreResult | null> {
    const id = ++this.nextId;
    if (!this.worker) {
      await new Promise((r) => setTimeout(r, 0));
      if (id !== this.nextId) return null;
      const scored = muni >= 0 ? scoreMunicipality(fs, cfg, typeKey, muni) : fs.municipalities.flatMap((_, i) => scoreMunicipality(fs, cfg, typeKey, i));
      const signal = scored.length > 0 && Math.max(...scored.map((s) => s.score)) > 0;
      return { scored, places: muni >= 0 && signal ? topPlaces(scored, fs, cfg, typeKey, 3) : [] };
    }
    if (!this.loaded.includes(key)) {
      this.worker.postMessage({ kind: "load", key, fs } satisfies InMsg);
      this.loaded.push(key);
      while (this.loaded.length > 4) this.loaded.shift();
    }
    return new Promise((res, rej) => {
      this.waiting.set(id, { res, rej, progress });
      this.worker!.postMessage({ kind: "score", id, key, typeKey, cfg, muni } satisfies InMsg);
    });
  }
}

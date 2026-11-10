// Shared by the scoring worker and its in-page fallback.
import { scoreMunicipality, topPlaces, type FeatureSet, type LocationConfig, type ScoredCell, type TopResult } from "../../analysis/location";

/** Score one opština (with its top places) or every opština in turn (no top places: each needs its own opština). */
export function scoreAll(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, benchmark: number, progress?: (d: number, n: number) => void): { scored: ScoredCell[]; top: TopResult | null } {
  if (muni >= 0) {
    const scored = scoreMunicipality(fs, cfg, typeKey, muni, benchmark);
    return { scored, top: topPlaces(scored, fs, cfg, typeKey, benchmark, 3) };
  }
  const scored: ScoredCell[] = [];
  const n = fs.municipalities.length;
  for (let i = 0; i < n; i++) {
    scored.push(...scoreMunicipality(fs, cfg, typeKey, i, benchmark));
    progress?.(i + 1, n);
  }
  return { scored, top: null };
}

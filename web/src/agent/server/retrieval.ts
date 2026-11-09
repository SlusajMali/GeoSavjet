// GEO retrieval on the static index (web/public/geo/index.bin + vectors.bin, built by backend/scripts/export_web_index.py).
// BM25 over stemmed text, query expansion with the synonym groups, optional dense channel (bge-m3 vectors, int8) and
// Reciprocal Rank Fusion, the same idea as backend/geo/retrieval.py without the cross-encoder. No DOM, no fetch: the
// caller hands in the bytes, so it runs in the Pages Function, in vitest and in a browser alike.
// Built to stay inside a free Worker's CPU budget: the files are read through typed-array views (no JSON of the
// chunks, no copies) and terms are found by binary search on raw ASCII bytes.
import { Lexical, type LexicalRules } from "./lexical";

interface Header {
  version: number;
  chunks: number;
  terms: number;
  postings: number;
  avgdl: number;
  docs: [doc: string, title: string, url: string][];
  ids: number[];
  synonyms: { s: string[]; p: string[]; a: string[] }[];
  lexical: LexicalRules;
  sections: Record<string, [number, number]>;
  built: string;
  vectors?: { model: string; dims: number; srcDims?: number; sha?: string };
}

export interface Chunk {
  /** position in the index (0-based) */
  ix: number;
  /** chunk id in backend/data/index_v2.sqlite */
  id: number;
  doc: string;
  title: string;
  url: string;
  text: string;
}

export interface Hit extends Chunk {
  score: number;
  bm25?: number;
  dense?: number;
  /** share of the question's own stems found in this chunk, 0..1 */
  coverage: number;
}

export interface SearchResult {
  hits: Hit[];
  /** stems of the question itself, and after synonym expansion */
  terms: string[];
  expanded: string[];
  bestBm25: number;
  bestDense: number | null;
  /** is there anything worth sending to the model? */
  evidence: boolean;
}

export interface SearchOptions {
  /** unit-length query vector of the same model as vectors.bin */
  queryVector?: Float32Array | number[] | null;
  /** how many chunks to return */
  k?: number;
  /** candidates per channel before fusion */
  candidates?: number;
  lexicalWeight?: number;
  denseWeight?: number;
  /** method questions ("koliko precizno...", "kako računate..."): put the site's own documents first */
  own?: OwnBoost | null;
}

export interface OwnBoost {
  /** which documents are the site's own; default: the backend/data/own_docs Markdown files (isOwnDoc) */
  isOwn?: (doc: string) => boolean;
  /** RRF weight of the own-documents ranking (default 3: above the lexical and dense channels together) */
  weight?: number;
  /** the method document of the tool the question is about (for example "metod_solarni.md"); added even when the
   *  question shares few words with it ("zašto je ovo mjesto najbolje?") */
  prefer?: string | null;
}

/** Own documents are the Markdown files of backend/data/own_docs; every outside source is a PDF, HTML or JSON. */
export const isOwnDoc = (doc: string): boolean => doc.endsWith(".md");

/** The method document of each tool in backend/data/own_docs. */
export const METHOD_DOC: Record<string, string> = {
  poljoprivreda: "metod_poljoprivreda.md",
  poslovna: "metod_poslovna.md",
  solarni: "metod_solarni.md",
  voda: "metod_voda.md",
};

const K1 = 1.2;
const B = 0.75;
const RRF_K = 60;
/** Provisional evidence floors (see the report in backend/README.md, "GEO on Cloudflare"). */
export const EVIDENCE = { minCoverage: 0.5, minBm25: 4, minDense: 0.44 };

const dec = new TextDecoder();
const enc = new TextEncoder();

export class GeoIndex {
  readonly header: Header;
  readonly lex: Lexical;
  private termOff: Uint32Array;
  private postOff: Uint32Array;
  private textOff: Uint32Array;
  private docLen: Uint16Array;
  private chunkDoc: Uint8Array;
  private postChunk: Uint16Array;
  private postTf: Uint8Array;
  private terms: Uint8Array;
  private texts: Uint8Array;
  private vecScale: Float32Array | null = null;
  private vecQ: Int8Array | null = null;
  private dims = 0;
  /** PCA: the model's vectors (srcDims long) are centred with `mean` and projected with `proj` (srcDims x dims) */
  private srcDims = 0;
  private mean: Float32Array | null = null;
  private proj: Float32Array | null = null;

  constructor(index: ArrayBuffer, vectors?: ArrayBuffer | null) {
    const head = new Uint8Array(index, 0, 12);
    if (dec.decode(head.subarray(0, 4)) !== "GEOI") throw new Error("not a GEO index");
    const dv = new DataView(index);
    const hlen = dv.getUint32(8, true);
    this.header = JSON.parse(dec.decode(new Uint8Array(index, 12, hlen))) as Header;
    const base = Math.ceil((12 + hlen) / 4) * 4;
    const sec = (name: string) => this.header.sections[name];
    const u32 = (n: string) => new Uint32Array(index, base + sec(n)[0], sec(n)[1] / 4);
    const u16 = (n: string) => new Uint16Array(index, base + sec(n)[0], sec(n)[1] / 2);
    const u8 = (n: string) => new Uint8Array(index, base + sec(n)[0], sec(n)[1]);
    this.termOff = u32("term_off");
    this.postOff = u32("post_off");
    this.textOff = u32("text_off");
    this.docLen = u16("doc_len");
    this.chunkDoc = u8("chunk_doc");
    this.postChunk = u16("post_chunk");
    this.postTf = u8("post_tf");
    this.terms = u8("terms");
    this.texts = u8("texts");
    this.lex = new Lexical(this.header.lexical);
    if (vectors && this.header.vectors) {
      const vdv = new DataView(vectors);
      if (dec.decode(new Uint8Array(vectors, 0, 4)) !== "GEOV") throw new Error("not a GEO vector file");
      const n = vdv.getUint32(4, true);
      const dims = vdv.getUint32(8, true);
      const src = vdv.getUint32(12, true);
      if (n !== this.header.chunks || dims !== this.header.vectors.dims) throw new Error("vector file does not match the index");
      let off = 16;
      if (src > 0) {
        this.mean = new Float32Array(vectors, off, src);
        off += 4 * src;
        this.proj = new Float32Array(vectors, off, src * dims);
        off += 4 * src * dims;
      }
      this.dims = dims;
      this.srcDims = src || dims;
      this.vecScale = new Float32Array(vectors, off, n);
      this.vecQ = new Int8Array(vectors, off + 4 * n, n * dims);
    }
  }

  /** length of the query vector the embedding model must deliver (before any projection) */
  get queryDims(): number {
    return this.srcDims;
  }

  /** unit query vector of the model -> unit vector in the stored space (identity without PCA) */
  project(query: ArrayLike<number>): Float32Array | null {
    if (query.length !== this.srcDims) return null;
    const unit = (v: Float32Array) => {
      let n = 0;
      for (let i = 0; i < v.length; i++) n += v[i] * v[i];
      n = Math.sqrt(n) || 1;
      for (let i = 0; i < v.length; i++) v[i] /= n;
      return v;
    };
    const q = unit(Float32Array.from(query));
    if (!this.proj || !this.mean) return q;
    const out = new Float32Array(this.dims);
    for (let i = 0; i < this.srcDims; i++) {
      const c = q[i] - this.mean[i];
      if (c === 0) continue;
      const row = i * this.dims;
      for (let j = 0; j < this.dims; j++) out[j] += c * this.proj[row + j];
    }
    return unit(out);
  }

  get size(): number {
    return this.header.chunks;
  }

  get hasVectors(): boolean {
    return this.vecQ !== null;
  }

  chunk(ix: number): Chunk {
    const [doc, title, url] = this.header.docs[this.chunkDoc[ix]];
    return { ix, id: this.header.ids[ix], doc, title, url, text: dec.decode(this.texts.subarray(this.textOff[ix], this.textOff[ix + 1])) };
  }

  /** document name of a chunk */
  docOf(ix: number): string {
    return this.header.docs[this.chunkDoc[ix]][0];
  }

  /** positions of every chunk of one document, in reading order (empty when the document is not in the index) */
  chunksOf(doc: string): number[] {
    const d = this.header.docs.findIndex((x) => x[0] === doc);
    if (d < 0) return [];
    const out: number[] = [];
    for (let i = 0; i < this.chunkDoc.length; i++) if (this.chunkDoc[i] === d) out.push(i);
    return out;
  }

  /** binary search on the sorted ASCII term blob; -1 when the term is not in the index */
  termIndex(term: string): number {
    const t = enc.encode(term);
    let lo = 0, hi = this.header.terms - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const c = this.cmp(mid, t);
      if (c === 0) return mid;
      if (c < 0) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }

  private cmp(i: number, t: Uint8Array): number {
    const a = this.termOff[i], b = this.termOff[i + 1];
    const n = Math.min(b - a, t.length);
    for (let j = 0; j < n; j++) {
      const d = this.terms[a + j] - t[j];
      if (d) return d;
    }
    return b - a - t.length;
  }

  docFreq(term: string): number {
    const i = this.termIndex(term);
    return i < 0 ? 0 : this.postOff[i + 1] - this.postOff[i];
  }

  /** question stems plus synonym-group stems (backend/geo/rewrite.py SynonymIndex.expand, without typo repair) */
  rewrite(question: string): { base: string[]; terms: string[] } {
    const base = [...new Set(this.lex.stemmed(question))];
    const toks = this.lex.tokens(question, true);
    const qStems = new Set(toks.filter((t) => !this.lex.isStop(t)).map((t) => this.lex.stemToken(t)));
    const folded = " " + toks.join(" ") + " ";
    const extra: string[] = [];
    for (const g of this.header.synonyms) {
      const hit = g.s.some((s) => qStems.has(s)) || g.p.some((p) => folded.includes(" " + p + " "));
      if (hit) for (const s of g.a) if (!qStems.has(s)) extra.push(s);
    }
    return { base, terms: [...new Set([...base, ...extra])] };
  }

  /** BM25 over the given stems; returns chunk index -> score and how many base stems each chunk holds */
  bm25(terms: string[], base: Set<string>): { scores: Map<number, number>; matched: Map<number, number> } {
    const n = this.header.chunks, avgdl = this.header.avgdl;
    const scores = new Map<number, number>();
    const matched = new Map<number, number>();
    for (const term of terms) {
      const ti = this.termIndex(term);
      if (ti < 0) continue;
      const a = this.postOff[ti], b = this.postOff[ti + 1];
      const df = b - a;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const isBase = base.has(term);
      for (let p = a; p < b; p++) {
        const c = this.postChunk[p], tf = this.postTf[p];
        const s = (idf * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * this.docLen[c]) / avgdl));
        scores.set(c, (scores.get(c) ?? 0) + s);
        if (isBase) matched.set(c, (matched.get(c) ?? 0) + 1);
      }
    }
    return { scores, matched };
  }

  /** cosine of every chunk with the model's query vector; best `n` (chunks x dims multiply-adds, about 1.3 M at 256 dims) */
  dense(query: ArrayLike<number>, n: number, keep?: (ix: number) => boolean): [number, number][] {
    if (!this.vecQ || !this.vecScale) return [];
    const q = this.project(query);
    if (!q) return [];
    const dims = this.dims, qv = this.vecQ, sc = this.vecScale;
    const idx = new Int32Array(n).fill(-1);
    const val = new Float32Array(n).fill(-Infinity);
    let min = 0; // slot holding the smallest kept score
    for (let i = 0, off = 0; i < sc.length; i++, off += dims) {
      const s0 = sc[i];
      if (s0 === 0 || (keep && !keep(i))) continue;
      let d0 = 0, d1 = 0, d2 = 0, d3 = 0, j = 0;
      for (; j + 3 < dims; j += 4) {
        d0 += qv[off + j] * q[j];
        d1 += qv[off + j + 1] * q[j + 1];
        d2 += qv[off + j + 2] * q[j + 2];
        d3 += qv[off + j + 3] * q[j + 3];
      }
      for (; j < dims; j++) d0 += qv[off + j] * q[j];
      const s = (d0 + d1 + d2 + d3) * s0;
      if (s > val[min]) {
        val[min] = s;
        idx[min] = i;
        for (let m = 0; m < n; m++) if (val[m] < val[min]) min = m;
      }
    }
    const out: [number, number][] = [];
    for (let m = 0; m < n; m++) if (idx[m] >= 0) out.push([idx[m], val[m]]);
    return out.sort((x, y) => y[1] - x[1]);
  }

  search(question: string, opts: SearchOptions = {}): SearchResult {
    const k = opts.k ?? 4, cand = opts.candidates ?? 40;
    const { base, terms } = this.rewrite(question);
    const baseSet = new Set(base);
    const { scores, matched } = this.bm25(terms, baseSet);
    const lexRanked = [...scores.entries()].sort((x, y) => y[1] - x[1]).slice(0, cand);
    const denseRanked = opts.queryVector ? this.dense(opts.queryVector, cand) : [];
    const lw = denseRanked.length ? (opts.lexicalWeight ?? 0.5) : 1;
    const dw = opts.denseWeight ?? 1;

    const fused = new Map<number, number>();
    lexRanked.forEach(([c], r) => fused.set(c, (fused.get(c) ?? 0) + lw / (RRF_K + r + 1)));
    denseRanked.forEach(([c], r) => fused.set(c, (fused.get(c) ?? 0) + dw / (RRF_K + r + 1)));
    const denseOf = new Map(denseRanked);

    // method questions: a third ranking over the site's own documents only (their BM25 score plus their cosine, so a
    // chunk wins on either), and a fourth over the preferred tool's method document in reading order when the question
    // shares few words with it. Both are fused with a weight above the two open channels, so own documents come first.
    let ownFound = false;
    if (opts.own) {
      const isOwn = opts.own.isOwn ?? isOwnDoc;
      const ow = opts.own.weight ?? 3;
      const own = new Map<number, number>();
      const ownDense = opts.queryVector ? this.dense(opts.queryVector, cand, (c) => isOwn(this.docOf(c))) : [];
      const bestLex = Math.max(1e-9, ...[...scores.entries()].filter(([c]) => isOwn(this.docOf(c))).map(([, s]) => s));
      for (const [c, s] of scores) if (isOwn(this.docOf(c))) own.set(c, s / bestLex);
      for (const [c, s] of ownDense) own.set(c, (own.get(c) ?? 0) + Math.max(0, s));
      const ownRanked = [...own.entries()].sort((x, y) => y[1] - x[1]).slice(0, cand);
      ownRanked.forEach(([c], r) => fused.set(c, (fused.get(c) ?? 0) + ow / (RRF_K + r + 1)));
      const prefer = opts.own.prefer;
      if (prefer) {
        const mine = this.chunksOf(prefer).sort((a, b) => (own.get(b) ?? 0) - (own.get(a) ?? 0) || a - b);
        mine.forEach((c, r) => fused.set(c, (fused.get(c) ?? 0) + 1 / (RRF_K + r + 1)));
      }
      ownFound = ownRanked.length > 0 || (!!prefer && this.chunksOf(prefer).length > 0);
    }

    const order = [...fused.entries()].sort((x, y) => y[1] - x[1]).slice(0, k);
    const hits: Hit[] = order.map(([c, s]) => ({
      ...this.chunk(c),
      score: s,
      bm25: scores.get(c),
      dense: denseOf.get(c),
      coverage: base.length ? (matched.get(c) ?? 0) / base.length : 0,
    }));
    const bestBm25 = lexRanked.length ? lexRanked[0][1] : 0;
    const bestDense = denseRanked.length ? denseRanked[0][1] : null;
    const bestCoverage = hits.reduce((m, h) => Math.max(m, h.coverage), 0);
    const lexicalOk = bestBm25 >= EVIDENCE.minBm25 && bestCoverage >= EVIDENCE.minCoverage;
    const denseOk = bestDense !== null && bestDense >= EVIDENCE.minDense;
    // a method question that reached our own documents has evidence: they describe the very tool asked about
    const ownOk = ownFound && hits.some((h) => (opts.own?.isOwn ?? isOwnDoc)(h.doc));
    return { hits, terms: base, expanded: terms, bestBm25, bestDense, evidence: (base.length > 0 && (lexicalOk || denseOk)) || ownOk };
  }
}

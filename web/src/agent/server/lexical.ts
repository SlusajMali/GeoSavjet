// Query-side tokenizer for GEO retrieval. A line-by-line port of backend/geo/lexical.py; the word lists (stop words,
// suffixes) and the two lengths come from the index header, so documents (stemmed in Python) and questions (stemmed
// here) always meet. Parity is checked against __fixtures__/lexical-parity.json, written by the export script.

export interface LexicalRules {
  stop: string[];
  suffixes: string[];
  stemLen: number;
  minStem: number;
  ekavian: boolean;
}

/** Lower-case, đ -> dj, strip diacritics, collapse spaces (backend/geo/guard.py normalise). */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const IJE = /ije|(?<=[bcdfghklmnprstvz])je/g;

export class Lexical {
  private stop: Set<string>;
  private suffixes: string[];
  constructor(private rules: LexicalRules) {
    this.stop = new Set(rules.stop);
    this.suffixes = [...rules.suffixes].sort((a, b) => b.length - a.length);
  }

  isStop(w: string): boolean {
    return this.stop.has(w);
  }

  stemToken(w: string): string {
    if (w.length <= this.rules.minStem || /^\d+$/.test(w)) return w;
    for (const suf of this.suffixes) {
      if (w.endsWith(suf) && w.length - suf.length >= this.rules.minStem) {
        w = w.slice(0, -suf.length);
        break;
      }
    }
    return w.slice(0, this.rules.stemLen);
  }

  /** Folded word list without stemming; stop words and one-letter words dropped unless keepStop. */
  tokens(text: string, keepStop = false): string[] {
    let ws: string[] = fold(text).match(/[a-z0-9]+/g) ?? [];
    if (!keepStop) ws = ws.filter((w) => !this.stop.has(w) && w.length > 1);
    return this.rules.ekavian ? ws.map((w) => w.replace(IJE, "e")) : ws;
  }

  stemmed(text: string): string[] {
    return this.tokens(text).map((w) => this.stemToken(w));
  }
}

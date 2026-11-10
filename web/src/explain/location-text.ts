// Small Bosnian number and word helpers shared by the Poslovna lokacija texts (no DOM, no data).

/** Number with Bosnian decimal comma and dot thousands, at most `dec` decimals. */
export function numText(n: number, dec = 1): string {
  if (!Number.isFinite(n)) return "nema podatka";
  const s = n.toFixed(dec).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1");
  const [i, d] = s.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (d ? "," + d : "");
}

/** Bosnian plural by the last digits: 1 one, 2 to 4 few, everything else (and 11 to 14) many. */
export function plural(n: number, one: string, few: string, many: string): string {
  const k = Math.abs(Math.round(n));
  const m100 = k % 100;
  const m10 = k % 10;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
}

/**
 * A place against the Montenegrin median, readable at any size: below 200 % as "N % medijane", from 200 % as
 * "oko X puta više od medijane" (one decimal from 2 to 9,9, whole numbers from 10 up).
 */
export function medianText(ratio: number): string {
  const pct = Math.round(ratio * 100);
  if (pct < 200) return `${numText(pct, 0)} % medijane`;
  const x = ratio < 9.95 ? Math.round(ratio * 10) / 10 : Math.round(ratio);
  return `oko ${numText(x, 1)} ${Number.isInteger(x) ? plural(x, "put", "puta", "puta") : "puta"} više od medijane`;
}

/** Big numbers to the nearest ten, small ones as they are. */
export const round10 = (n: number): number => (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));

export function distText(m: number | null): string {
  if (m === null || !Number.isFinite(m) || m >= 99000) return "nema u blizini";
  return m >= 1000 ? `${numText(m / 1000, 1)} km` : `${numText(Math.round(m / 10) * 10, 0)} m`;
}

export function kmText(m: number): string {
  return m >= 1000 ? `${numText(m / 1000, 1)} km` : `${numText(m, 0)} m`;
}

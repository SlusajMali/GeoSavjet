// The ONE way to load files from /data/. Every URL gets ?v=<DATA_VERSION> (a hash of public/data made at build time), because
// public/_headers serves /data/* as immutable for a year: a changed file must get a new URL, or visitors would keep the old copy.
declare const __DATA_VERSION__: string;

export const DATA_VERSION: string = typeof __DATA_VERSION__ === "string" ? __DATA_VERSION__ : "dev";

/** Appends v=<DATA_VERSION> to a data URL, keeping an existing query string and any #hash. */
export function dataUrl(url: string): string {
  const hashAt = url.indexOf("#");
  const base = hashAt < 0 ? url : url.slice(0, hashAt);
  const hash = hashAt < 0 ? "" : url.slice(hashAt);
  return `${base}${base.includes("?") ? "&" : "?"}v=${DATA_VERSION}${hash}`;
}

export const fetchData = (url: string, init?: RequestInit): Promise<Response> => fetch(dataUrl(url), init);

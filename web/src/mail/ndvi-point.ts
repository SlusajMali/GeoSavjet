// The newest clear Sentinel-2 value at the parcel for the report: one search and at most two point reads, because a free Worker
// may make few requests. The full history (analysis/ndvi) stays in the browser.
import { PC_POINT_URL, PC_STAC_URL, parseScenes, pickScenes, readPoint, type YearSplit } from "../analysis/ndvi";

const DAYS_BACK = 45;
const MAX_READS = 2;
const MAX_CLOUD = 60; // same scene limit as analysis/ndvi

/** null = not read, or no clear pixel among the scenes asked; the report then says it does not see it. */
export async function fetchNdviPoint(lon: number, lat: number, now: Date, doFetch: typeof fetch = (...a) => fetch(...a)): Promise<YearSplit | null> {
  const get = async (url: string, init: RequestInit = {}): Promise<unknown> => {
    const r = await doFetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    return r.ok ? r.json() : null;
  };
  try {
    const from = new Date(now.getTime() - DAYS_BACK * 864e5).toISOString();
    const found = await get(PC_STAC_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        collections: ["sentinel-2-l2a"],
        intersects: { type: "Point", coordinates: [lon, lat] },
        datetime: `${from}/${now.toISOString()}`,
        query: { "eo:cloud_cover": { lte: MAX_CLOUD } },
        limit: 40,
        fields: { include: ["id", "properties.datetime", "properties.eo:cloud_cover", "properties.s2:processing_baseline"], exclude: ["assets", "links", "geometry", "bbox"] },
      }),
    });
    for (const s of pickScenes(parseScenes(found)).reverse().slice(0, MAX_READS)) {
      const q = new URLSearchParams([["collection", "sentinel-2-l2a"], ["item", s.id], ["assets", "B04"], ["assets", "B08"], ["assets", "SCL"]]);
      const ndvi = readPoint(await get(`${PC_POINT_URL}/${lon.toFixed(6)},${lat.toFixed(6)}?${q}`), s.baseline);
      if (ndvi !== null) return { recent: [{ date: s.date, ndvi }], before: [], recentMean: null, beforeMean: null };
    }
  } catch {
    /* the report is sent without it */
  }
  return null;
}

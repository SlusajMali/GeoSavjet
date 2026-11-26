// Week for one clicked spot (zone popup): the same feed and day maths as Moja parcela, shared per spot for an hour.
import { parcelDay, type ParcelDay } from "../analysis/parcelday";
import { loadParcelFeed, type FeedDeps, type ParcelFeed } from "./parcel-feed";

const TTL_MS = 3_600_000;
const feeds = new Map<string, { at: number; feed: Promise<ParcelFeed> }>();

/** null when the forecast is missing. Two calls on the same spot (rounded to ~1 km) within 1 h share one request. */
export async function loadSpotWeek(lon: number, lat: number, cropId: string, deps: Partial<FeedDeps> = {}): Promise<ParcelDay | null> {
  const key = `${lon.toFixed(2)},${lat.toFixed(2)}`;
  const now = Date.now();
  let hit = feeds.get(key);
  if (!hit || now - hit.at > TTL_MS) {
    hit = { at: now, feed: loadParcelFeed({ lon, lat }, deps) };
    feeds.set(key, hit);
  }
  const feed = await hit.feed;
  if (!feed.forecast) {
    if (feeds.get(key) === hit) feeds.delete(key); // do not cache a failure
    return null;
  }
  return parcelDay(feed, cropId, []);
}

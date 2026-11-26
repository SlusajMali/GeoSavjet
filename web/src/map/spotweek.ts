// Week for one clicked spot (zone popup): the same feed and day maths as Moja parcela, shared per spot for an hour.
import { parcelDay, type ParcelDay } from "../analysis/parcelday";
import { loadParcelFeed, todayInPodgorica, type FeedDeps, type ParcelFeed } from "./parcel-feed";

const FULL_TTL_MS = 3_600_000;
const PARTIAL_TTL_MS = 600_000; // a feed with a missing part (ensemble, season) is retried sooner
const FEED_TIMEOUT_MS = 15_000; // the default fetchers have no timeout of their own, so a hang must not poison the cache
const MAX_SPOTS = 50;
const feeds = new Map<string, { at: number; ttl: number; feed: Promise<ParcelFeed> }>();

/** null when the forecast is missing. Two calls on the same spot (rounded to ~1 km) within the ttl share one request. */
export async function loadSpotWeek(lon: number, lat: number, cropId: string, deps: Partial<FeedDeps> = {}): Promise<ParcelDay | null> {
  const key = `${lon.toFixed(2)},${lat.toFixed(2)}`;
  const now = (deps.now ?? (() => new Date()))().getTime();
  let hit = feeds.get(key);
  if (!hit || now - hit.at > hit.ttl) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<ParcelFeed>((res) => {
      timer = setTimeout(() => res({ today: todayInPodgorica(new Date(now)), elevationM: null, forecast: null, ensemble: null, season: null }), FEED_TIMEOUT_MS);
    });
    const feed = Promise.race([loadParcelFeed({ lon, lat }, deps), timeout]).finally(() => clearTimeout(timer));
    hit = { at: now, ttl: FULL_TTL_MS, feed };
    feeds.set(key, hit);
    if (feeds.size > MAX_SPOTS) feeds.delete(feeds.keys().next().value as string);
    const mine = hit;
    void feed.then((f) => { if (!f.ensemble || !f.season) mine.ttl = PARTIAL_TTL_MS; });
  }
  const feed = await hit.feed;
  if (!feed.forecast) {
    if (feeds.get(key) === hit) feeds.delete(key); // do not cache a failure
    return null;
  }
  return parcelDay(feed, cropId, []);
}

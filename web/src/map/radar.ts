type Fetch = typeof fetch;

export const RAINVIEWER_URL = "https://api.rainviewer.com/public/weather-maps.json";
export const RADAR_MAX_ZOOM = 7;
export const RADAR_MIN_REFRESH_MS = 5 * 60_000;
export const RADAR_CREDIT = { text: "Weather data by RainViewer", href: "https://www.rainviewer.com/" };

export interface RadarFrame { time: number; path: string }
export interface RadarFrames { generated: number; host: string; frames: RadarFrame[] }

export function parseRadar(json: unknown): RadarFrames | null {
  const j = json as { generated?: unknown; host?: unknown; radar?: { past?: unknown } } | null;
  if (!j || typeof j.generated !== "number" || typeof j.host !== "string" || !Array.isArray(j.radar?.past)) return null;
  const frames = (j.radar!.past as RadarFrame[])
    .filter((f) => f && typeof f.time === "number" && typeof f.path === "string")
    .map((f) => ({ time: f.time, path: f.path }))
    .sort((a, b) => a.time - b.time);
  return { generated: j.generated, host: j.host, frames };
}

export function radarTileUrl(host: string, frame: RadarFrame): string {
  return `${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
}

export async function fetchRadarFrames(doFetch: Fetch = fetch): Promise<RadarFrames | null> {
  const ctl = new AbortController(); // not AbortSignal.timeout: older Safari lacks it
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await doFetch(RAINVIEWER_URL, { signal: ctl.signal });
    if (!res.ok) return null;
    return parseRadar(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export function radarPoller(opts: {
  fetch: () => Promise<RadarFrames | null>;
  onFrames: (f: RadarFrames) => void;
  isVisible?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
}) {
  const isVisible = opts.isVisible ?? (() => typeof document === "undefined" || !document.hidden);
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let handle: unknown = null;
  let gen = 0;
  let running = false;
  let last: number | null = null;

  async function tick(g: number) {
    try {
      if (isVisible()) {
        const f = await opts.fetch();
        if (g === gen && f && f.generated !== last) {
          last = f.generated;
          opts.onFrames(f);
        }
      }
    } catch {
      // a failing fetch or callback must not stop the poll
    } finally {
      if (g === gen) handle = setTimer(() => void tick(g), RADAR_MIN_REFRESH_MS);
    }
  }

  return {
    start() { if (running) return; running = true; void tick(++gen); },
    stop() { running = false; gen++; if (handle !== null) clearTimer(handle); handle = null; },
  };
}

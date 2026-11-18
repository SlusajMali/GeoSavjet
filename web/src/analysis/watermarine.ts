// Small pure helpers for the beach question of the Voda page: sea state from the Open-Meteo Marine model and the nearest beach.
// Sea temperature and waves are a MODEL on a grid of about 5 km (procjena), never a measurement at the beach.

export interface MarineHourly { time: string[]; sea_surface_temperature?: (number | null)[]; wave_height?: (number | null)[] }
export interface MarineNow {
  /** sea surface temperature, deg C, of the newest hour that is not after `nowLocalIso` */
  sst: number | null;
  /** wave height now, m */
  wave: number | null;
  /** highest hourly wave of the same local day, m */
  waveDayMax: number | null;
  /** the model hour the numbers belong to, local "YYYY-MM-DDTHH:00" */
  at: string;
}

/** Pick "now" out of hourly model data. `nowLocalIso` is local time in the same zone as `h.time` ("YYYY-MM-DDTHH:MM"). */
export function marineNow(h: MarineHourly, nowLocalIso: string): MarineNow | null {
  let i = -1;
  for (let k = 0; k < h.time.length; k++) if (h.time[k] <= nowLocalIso) i = k;
  if (i < 0) return null;
  const sst = h.sea_surface_temperature?.[i] ?? null;
  const wave = h.wave_height?.[i] ?? null;
  const day = h.time[i].slice(0, 10);
  const waves = (h.wave_height ?? []).filter((v, k): v is number => typeof v === "number" && h.time[k]?.startsWith(day));
  const waveDayMax = waves.length ? Math.max(...waves) : null;
  if (sst === null && wave === null && waveDayMax === null) return null;
  return { sst, wave, waveDayMax, at: h.time[i] };
}

const rad = (d: number) => (d * Math.PI) / 180;
/** Great-circle distance in km (straight line, not by road). */
export function distKm(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

/** The beach with coordinates that is closest to a point, or null when there is none. */
export function nearestBeach<T extends { id: number; c: [number, number] | null }>(beaches: T[], lon: number, lat: number): { beach: T; km: number } | null {
  let best: { beach: T; km: number } | null = null;
  for (const b of beaches) {
    if (!b.c) continue;
    const km = distKm([lon, lat], b.c);
    if (!best || km < best.km) best = { beach: b, km };
  }
  return best;
}

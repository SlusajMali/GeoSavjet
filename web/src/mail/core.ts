// Pure rules of the parcel mails: input checks, tokens, expiry, interval maths, escaping. No network and no database.
import { MAX_NAME } from "../data/parcels";
import { todayInPodgorica } from "../map/parcel-feed";
import { CROPS, MUNICIPALITIES } from "./catalog";

export const DEFAULT_INTERVAL = 3;
export const MAX_INTERVAL = 90;
export const PENDING_TTL_S = 48 * 3600;
// the same box as data/parcels.ts: Montenegro with a margin
const LON = [18.4, 20.4], LAT = [41.8, 43.6];
// deliberately narrow: one @, no spaces, quotes, angle brackets or control characters, a dotted domain
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export interface Sub {
  id: string; email: string; crop_id: string; slug: string; lon: number; lat: number; name: string | null;
  interval_days: number; danger: number; created: number; confirmed: number | null; last_report: number | null;
  last_try: number | null; danger_try: number | null;
}
export interface NewSub { email: string; cropId: string; slug: string; lon: number; lat: number; name: string | null; intervalDays: number; danger: boolean }
export type BadField = "email" | "consent" | "parcel" | "interval" | "danger";

export const isInterval = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_INTERVAL;
const own = (table: Record<string, string>, key: unknown): key is string => typeof key === "string" && Object.hasOwn(table, key);
const inRange = (x: unknown, [a, b]: number[]): x is number => typeof x === "number" && x >= a && x <= b;
/** One line without control characters, tags or link starts, so a name can never act as a link in a mail. Repeated until
 *  nothing is left to remove: "ww<w." must not become "www.". */
function cleanName(x: unknown): string | null {
  if (typeof x !== "string") return null;
  let s = x.slice(0, 500).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ");
  for (let prev = ""; prev !== s; ) {
    prev = s;
    s = s.replace(/[<>]|:\/\/|www\./gi, "");
  }
  return s.trim().slice(0, MAX_NAME).trim() || null;
}

/** The checked subscription, or the first field that is wrong. */
export function parseSubscription(x: unknown): NewSub | BadField {
  const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email) || /^\.|\.\.|\.@/.test(email)) return "email";
  if (r.consent !== true) return "consent";
  if (!own(CROPS, r.cropId) || !own(MUNICIPALITIES, r.slug) || !inRange(r.lon, LON) || !inRange(r.lat, LAT)) return "parcel";
  const intervalDays = r.intervalDays ?? DEFAULT_INTERVAL;
  if (!isInterval(intervalDays)) return "interval";
  if (typeof r.danger !== "boolean") return "danger";
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  return { email, cropId: r.cropId, slug: r.slug, lon: round(r.lon), lat: round(r.lat), name: cleanName(r.name), intervalDays, danger: r.danger };
}

/** The address as the per-address cap counts it (never stored or mailed): tags are dropped, and Gmail ignores dots. */
export function inboxOf(email: string): string {
  const [local, domain] = email.split("@");
  const base = local.replace(/\+.*$/, "");
  return domain === "gmail.com" || domain === "googlemail.com" ? `${base.replaceAll(".", "")}@gmail.com` : `${base}@${domain}`;
}

/** The visitor as the caps count it: one IPv6 customer owns a whole /64, so only its first four groups count. */
export function ipKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().split("%")[0].split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const groups = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

export const pendingExpired = (createdS: number, nowMs: number) => Math.floor(nowMs / 1000) - createdS >= PENDING_TTL_S;

/** Calendar days in Montenegro, so a run that comes some minutes early or late never shifts the report by a day. */
export function reportDue(s: Pick<Sub, "confirmed" | "last_report" | "interval_days">, nowMs: number): boolean {
  if (s.confirmed === null) return false;
  if (s.last_report === null) return true;
  const day = (ms: number) => Date.parse(`${todayInPodgorica(new Date(ms))}T00:00:00Z`) / 864e5;
  return day(nowMs) - day(s.last_report * 1000) >= s.interval_days;
}

/** "svaki dan", "na svaka 3 dana", "na svakih 14 dana" */
export function everyDays(n: number): string {
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return n === 1 ? "svaki dan" : n % 10 === 1 && n % 100 !== 11 ? `na svaki ${n}. dan` : `na ${few ? "svaka" : "svakih"} ${n} dana`;
}

// ---- tokens: 64 hex characters; the database holds only their hash
export const TOKEN = /^[0-9a-f]{64}$/;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const bytes = (s: string) => new TextEncoder().encode(s);
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const tokenHash = async (token: string) => hex(await crypto.subtle.digest("SHA-256", bytes(token)));
export async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, bytes(text)));
}
/** Every mail needs this token but only its hash is stored, so it is derived from the secret again each time. */
export const manageToken = (secret: string, id: string) => hmacHex(secret, `manage|${id}`);

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const isLocalHost = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

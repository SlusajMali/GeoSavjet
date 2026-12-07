import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { d1Shim } from "../agent/server/__fixtures__/d1-shim";
import { parseAgroForecast } from "../map/api";
import { CROPS, MUNICIPALITIES } from "./catalog";
import { everyDays, inboxOf, ipKey, manageToken, parseSubscription, reportDue, tokenHash, type Sub } from "./core";
import { HEAVY_RAIN_MM, STORM_GUST_KMH, fetchDanger, hazards, parseDanger, type DangerDay } from "./danger";
import { MAX_BODY, MAX_PER_ADDRESS, ONE_CLICK_PER_IP_PER_HOUR, PER_ADDRESS_PER_DAY, PER_IP_PER_HOUR, SENT, SOON, handleMail } from "./handler";
import { runScheduled, type RunDeps } from "./schedule";
import { MailError, brevoSender, ready, type Mail, type MailEnv } from "./sender";
import { confirmMail, dangerLines, dangerMail, plain, reportMail } from "./text";
import { parcelReport } from "../explain/report";
import { irrigationLine, warningLine } from "../explain/warnings";
import type { ParcelWarning } from "../analysis/warnings";

const json = (f: string) => JSON.parse(readFileSync(resolve(import.meta.dirname, f), "utf8")) as unknown;
const schema = readFileSync(resolve(import.meta.dirname, "../../functions/mail/schema.sql"), "utf8");
const ORIGIN = "http://127.0.0.1:8788";
const SECRET = "test-secret";
const T0 = Date.UTC(2026, 11, 2, 9); // Wednesday 2 December 2026, 10:00 in Podgorica
const HOUR = 3_600_000;

const good = { email: "Ana@Primjer.me", consent: true, cropId: "jabuka", slug: "pljevlja", lon: 19.35811, lat: 43.35669, danger: true };

/** Production host with a fake Brevo: the real caps apply, and what would be sent is collected. */
function live(over: Partial<MailEnv> = {}) {
  const LIVE = "https://geosavjet.pages.dev";
  const s = setup({ MAIL_MODE: "brevo", BREVO_API_KEY: "k", MAIL_FROM: "a@b.me", MAIL_BASE_URL: LIVE, ...over });
  const sent: Mail[] = [];
  const call = (path: string, init?: RequestInit) => handleMail(new Request(`${LIVE}${path}`, init), s.env, { now: () => T0, sender: { kind: "brevo", send: async (m) => void sent.push(m) } });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => call(path, { method: "POST", headers: { origin: LIVE, ...headers }, body: JSON.stringify(body) });
  return { ...s, sent, call, post };
}

function setup(over: Partial<MailEnv> = {}) {
  const db = d1Shim();
  db.raw.exec(schema);
  const env: MailEnv = { MAIL_DB: db, MAIL_SECRET: SECRET, MAIL_MODE: "outbox", MAIL_BASE_URL: ORIGIN, ...over };
  const clock = { t: T0 };
  const deps = { now: () => clock.t };
  const call = (path: string, init?: RequestInit) => handleMail(new Request(`${ORIGIN}${path}`, init), env, deps);
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    call(path, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const rows = <T = Sub>(sql = "SELECT * FROM subs") => db.raw.prepare(sql).all() as T[];
  const mails = () => rows<{ mail: string }>("SELECT mail FROM outbox ORDER BY id").map((x) => JSON.parse(x.mail) as Mail);
  const confirmToken = () => /confirm\?t=([0-9a-f]{64})/.exec(mails().at(-1)!.text)![1];
  const signUp = async (x: object = {}, ip = "1.1.1.1") => {
    const res = await post("/mail/subscribe", { ...good, ...x }, { "cf-connecting-ip": ip });
    expect(res.status).toBe(202);
    const t = confirmToken();
    expect((await post("/mail/confirm", `t=${t}`)).status).toBe(200);
    return t;
  };
  return { db, env, clock, call, post, rows, mails, confirmToken, signUp };
}

const day = (date: string, x: Partial<DangerDay> = {}): DangerDay => ({ date, minC: 3, maxC: 12, rainMm: 0, gustKmh: 10, ...x });
const CALM = [day("2026-12-02"), day("2026-12-03"), day("2026-12-04")];
const forecast = parseAgroForecast(json("../analysis/__fixtures__/om-forecast.json"), "2026-11-22")!;
const feed: RunDeps["feed"] = async () => ({ today: "2026-11-22", elevationM: 49, forecast, ensemble: null, season: [] });
const run = (env: MailEnv, t: number, over: Partial<RunDeps> = {}) =>
  runScheduled(env, { now: () => t, danger: async (p) => p.map(() => CALM), feed, ndvi: async () => null, ...over });

describe("input", () => {
  it("accepts a good subscription, with the default interval, rounded coordinates and a clean name", () => {
    expect(parseSubscription({ ...good, name: "  Stari\r\nvinograd‮ " })).toEqual({ email: "ana@primjer.me", cropId: "jabuka", slug: "pljevlja", lon: 19.3581, lat: 43.3567, name: "Stari vinograd", intervalDays: 3, danger: true });
  });
  it("names the first wrong field", () => {
    const bad = (x: object) => parseSubscription({ ...good, ...x });
    for (const email of ["", "a", "a@b", "a b@c.me", "a@b.me\r\nBcc: x@y.me", "<a@b.me>", "a@b..me", ".a@b.me", "a@b.me,c@d.me", `${"a".repeat(65)}@b.me`, 7]) expect(bad({ email })).toBe("email");
    for (const consent of [false, undefined, "true", 1]) expect(bad({ consent })).toBe("consent");
    for (const x of [{ cropId: "__proto__" }, { cropId: "<b>" }, { slug: "zagreb" }, { lon: 0 }, { lat: Number.NaN }, { lat: "43" }]) expect(bad(x)).toBe("parcel");
    for (const intervalDays of [0, 91, 1.5, "3", -1]) expect(bad({ intervalDays })).toBe("interval");
    expect(parseSubscription(null)).toBe("email");
  });
  it("needs a real boolean for the danger switch", () => {
    for (const danger of [undefined, null, 0, 1, "false", "true"]) expect(parseSubscription({ ...good, danger })).toBe("danger");
    expect(parseSubscription({ ...good, danger: false })).toMatchObject({ danger: false });
  });
  it("leaves no link or tag in a parcel name, however it is nested", () => {
    const name = (n: string) => (parseSubscription({ ...good, name: n }) as { name: string | null }).name;
    expect(name("https://evil.me <b>x</b>")).toBe("httpsevil.me bx/b");
    for (const n of ["ww<w.evil.me", "WWW.www.evil", "http:<//evil", ":/:///evil", "wwwww..evil"]) expect(name(n)).not.toMatch(/www\.|:\/\/|[<>]/i);
    expect(name("<>")).toBeNull();
  });
  it("counts tags everywhere and dots on Gmail as the same inbox", () => {
    expect(inboxOf("ana+x@b.me")).toBe("ana@b.me");
    expect(inboxOf("a.n.a@b.me")).toBe("a.n.a@b.me");
    expect(inboxOf("a.n.a+q@gmail.com")).toBe("ana@gmail.com");
    expect(inboxOf("a.na@googlemail.com")).toBe("ana@gmail.com");
  });
  it("counts an IPv6 visitor by the /64", () => {
    const same = ["2001:db8:0:1::1", "2001:DB8:0:1:ffff:ffff:ffff:ffff", "2001:0db8:0000:0001:1:2:3:4"].map(ipKey);
    expect(new Set(same)).toEqual(new Set(["2001:db8:0:1"]));
    expect(ipKey("2001:db8:0:2::1")).not.toBe(same[0]);
    expect(ipKey("2001:db8::1")).toBe("2001:db8:0:0");
    expect(ipKey("::1")).toBe("0:0:0:0");
    expect(ipKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(ipKey("1.2.3.4")).toBe("1.2.3.4");
  });
  it("has the shipped crops and municipalities", () => {
    type Index = { crops: { id: string; label: string }[]; municipalities: { slug: string; name: string }[] };
    // B10 renames suitability-v2 to suitability: then both paths are the same folder and the v1 check can go
    const index = json("../../public/data/suitability-v2/index.json") as Index;
    expect(CROPS).toEqual(Object.fromEntries(index.crops.map((c) => [c.id, c.label])));
    expect(MUNICIPALITIES).toEqual(Object.fromEntries(index.municipalities.map((m) => [m.slug, m.name])));
    const v1 = json("../../public/data/suitability/index.json") as Index;
    expect(CROPS).toMatchObject(Object.fromEntries(v1.crops.map((c) => [c.id, c.label])));
  });
});

describe("interval maths", () => {
  const due = (last: number | null, days: number, now: number, confirmed: number | null = 1) => reportDue({ confirmed, last_report: last === null ? null : last / 1000, interval_days: days }, now);
  it("never before consent, at once after it, then after N local days whatever the hour", () => {
    expect(due(null, 3, T0, null)).toBe(false);
    expect(due(null, 3, T0)).toBe(true);
    const last = Date.UTC(2026, 11, 2, 15);
    expect(due(last, 3, Date.UTC(2026, 11, 4, 21))).toBe(false);
    expect(due(last, 3, Date.UTC(2026, 11, 5, 3))).toBe(true); // 60 hours later, but the third day
    expect(due(last, 1, Date.UTC(2026, 11, 2, 21))).toBe(false);
    expect(due(last, 90, Date.UTC(2027, 2, 1, 3))).toBe(false);
    expect(due(last, 90, Date.UTC(2027, 2, 2, 3))).toBe(true);
  });
  it("uses the Montenegrin date and survives the clock change", () => {
    expect(due(Date.UTC(2026, 11, 2, 22, 30), 1, Date.UTC(2026, 11, 2, 23, 30))).toBe(true); // 23:30 and 00:30 local
    expect(due(Date.UTC(2026, 2, 28, 3), 1, Date.UTC(2026, 2, 29, 2))).toBe(true); // 29 March 2026 has 23 hours
  });
  it("declines the number of days", () => expect([1, 2, 3, 7, 12, 21, 22, 90].map(everyDays)).toEqual(["svaki dan", "na svaka 2 dana", "na svaka 3 dana", "na svakih 7 dana", "na svakih 12 dana", "na svaki 21. dan", "na svaka 22 dana", "na svakih 90 dana"]));
});

describe("token flow", () => {
  it("subscribes, confirms by POST only, and stores no readable token", async () => {
    const s = setup();
    const res = await s.post("/mail/subscribe", good);
    expect(await res.json()).toEqual({ kind: "sent", message: SENT });
    const t = s.confirmToken();
    expect(s.rows()[0]).toMatchObject({ email: "ana@primjer.me", confirmed: null, interval_days: 3, danger: 1 });
    expect(JSON.stringify(s.rows())).not.toContain(t);

    const before = JSON.stringify([s.rows(), s.rows("SELECT * FROM counters")]);
    for (const path of [`/mail/confirm?t=${t}`, `/mail/unsubscribe?t=${t}`]) for (const method of ["GET", "HEAD"]) {
      const page = await s.call(path, { method });
      expect(page.status).toBe(200);
      expect(page.headers.get("referrer-policy")).toBe("same-origin");
    }
    expect(await (await s.call(`/mail/confirm?t=${t}`)).text()).toContain("<button>Potvrdi</button>");
    expect(JSON.stringify([s.rows(), s.rows("SELECT * FROM counters")])).toBe(before); // a GET changes nothing

    expect((await s.post("/mail/confirm", `t=${t}`)).status).toBe(200);
    expect(s.rows()[0].confirmed).toBe(T0 / 1000);
    const second = await s.post("/mail/confirm", `t=${t}`); // the token is used up and gives no controls again
    expect(second.status).toBe(404);
    expect(await second.text()).not.toMatch(/mail\/interval|mail\/unsubscribe|name="t"/);
    expect(s.rows()).toHaveLength(1);
    expect(s.rows()[0].confirmed).toBe(T0 / 1000);
  });

  it("lets only one of two simultaneous confirmations through", async () => {
    const s = setup();
    await s.post("/mail/subscribe", good);
    const t = s.confirmToken();
    const all = await Promise.all([1, 2, 3].map(() => s.post("/mail/confirm", `t=${t}`)));
    expect(all.map((r) => r.status).sort()).toEqual([200, 404, 404]);
  });

  it("links the privacy page from the confirm page and from every mail", async () => {
    const s = setup();
    await s.signUp();
    await run(s.env, T0, { danger: async (p) => p.map(() => [day("2026-12-03", { gustKmh: 90 })]) });
    expect(s.mails()).toHaveLength(3);
    for (const m of s.mails()) {
      expect(m.text).toContain(`${ORIGIN}/privatnost.html`);
      expect(m.html).toContain(`href="${ORIGIN}/privatnost.html"`);
    }
    expect(await (await s.call(`/mail/confirm?t=${"a".repeat(64)}`)).text()).toContain('href="/privatnost.html"');
  });

  it("refuses a wrong, missing or malformed token", async () => {
    const s = setup();
    await s.signUp();
    for (const t of ["", "x", "f".repeat(64), '"><script>']) {
      expect((await s.post("/mail/confirm", new URLSearchParams({ t }).toString())).status).toBe(404);
      expect((await s.post("/mail/interval", new URLSearchParams({ t, intervalDays: "5" }).toString())).status).toBe(404);
    }
    const page = await s.call(`/mail/unsubscribe?t=${encodeURIComponent('"><script>')}`);
    expect(page.status).toBe(404);
    expect(await page.text()).not.toContain("<script>");
    expect(s.rows()).toHaveLength(1);
  });

  it("expires an unconfirmed row after 48 hours, on confirm and in the scheduled run", async () => {
    const s = setup();
    await s.post("/mail/subscribe", good);
    s.clock.t = T0 + 48 * HOUR - 1000;
    await run(s.env, s.clock.t);
    expect(s.rows()).toHaveLength(1);
    s.clock.t = T0 + 48 * HOUR;
    expect((await s.post("/mail/confirm", `t=${s.confirmToken()}`)).status).toBe(404);
    expect(s.rows()).toHaveLength(0);

    await s.post("/mail/subscribe", good);
    await run({ ...s.env, MAIL_MODE: "brevo" }, s.clock.t + 49 * HOUR); // also when sending is off
    expect(s.rows()).toHaveLength(0);
  });

  it("gives the same answer for a known address, and confirming replaces the older row of that parcel", async () => {
    const s = setup();
    await s.signUp();
    const again = await s.post("/mail/subscribe", { ...good, intervalDays: 14, danger: false });
    expect([again.status, await again.json()]).toEqual([202, { kind: "sent", message: SENT }]);
    expect(s.rows().filter((x) => x.confirmed !== null)[0].interval_days).toBe(3); // unchanged until the new one is confirmed
    await s.post("/mail/confirm", `t=${s.confirmToken()}`);
    expect(s.rows()).toHaveLength(1);
    expect(s.rows()[0]).toMatchObject({ interval_days: 14, danger: 0 });
  });

  it("changes the interval and the danger switch only with the manage token", async () => {
    const s = setup();
    await s.signUp();
    const t = await manageToken(SECRET, s.rows()[0].id);
    const set = (x: Record<string, string>) => s.post("/mail/interval", new URLSearchParams({ t, ...x }).toString());
    expect((await set({ intervalDays: "14", danger: "0" })).status).toBe(200);
    expect(s.rows()[0]).toMatchObject({ interval_days: 14, danger: 0 });
    expect((await set({ intervalDays: "7", danger: "" })).status).toBe(200);
    expect(s.rows()[0]).toMatchObject({ interval_days: 7, danger: 0 });
    for (const intervalDays of ["0", "91", "", "1e1x", "2.5"]) expect((await set({ intervalDays })).status).toBe(400);
    expect(s.rows()[0].interval_days).toBe(7);
  });

  it("unsubscribe deletes the row, from the page and as RFC 8058 one-click without an Origin", async () => {
    const s = setup();
    await s.signUp();
    s.db.raw.exec(`INSERT INTO danger_log VALUES ('${s.rows()[0].id}', 'frost', '2026-12-03')`);
    const t = await manageToken(SECRET, s.rows()[0].id);
    expect((await s.post("/mail/unsubscribe", `t=${t}`)).status).toBe(200);
    expect(s.rows()).toHaveLength(0);
    expect(s.rows("SELECT * FROM danger_log")).toHaveLength(0);

    await s.signUp();
    const u = await manageToken(SECRET, s.rows()[0].id);
    const bare = await s.call(`/mail/unsubscribe?t=${u}`, { method: "POST", body: "" });
    expect(bare.status).toBe(403);
    const one = await s.call(`/mail/unsubscribe?t=${u}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
    expect(one.status).toBe(200);
    expect(s.rows()).toHaveLength(0);
  });

  it("unsubscribe also deletes the pending sign-ups of that address, and nothing else", async () => {
    const s = setup();
    await s.signUp();
    await s.signUp({ cropId: "orah" });
    await s.post("/mail/subscribe", { ...good, cropId: "kruska" });
    await s.post("/mail/subscribe", { ...good, email: "druga@b.me" });
    const t = await manageToken(SECRET, s.rows().find((x) => x.crop_id === "jabuka" && x.confirmed !== null)!.id);
    const page = await s.post("/mail/unsubscribe", `t=${t}`);
    expect(await page.text()).toContain("za ovu parcelu");
    expect(s.rows().map((x) => [x.email, x.crop_id]).sort()).toEqual([["ana@primjer.me", "orah"], ["druga@b.me", "jabuka"]]);
    expect((await s.post("/mail/unsubscribe", `t=${t}`)).status).toBe(200); // again: deletes nothing more
    expect(s.rows()).toHaveLength(2);
  });

  it("deletes even when sending is not set up", async () => {
    const s = setup();
    await s.signUp();
    const t = await manageToken(SECRET, s.rows()[0].id);
    s.env.MAIL_MODE = "brevo";
    expect((await s.post("/mail/unsubscribe", `t=${t}`)).status).toBe(200);
    expect(s.rows()).toHaveLength(0);
  });
});

describe("abuse", () => {
  it("needs our own origin, the right method and a small body", async () => {
    const s = setup();
    expect((await s.call("/mail/subscribe", { method: "POST", body: JSON.stringify(good) })).status).toBe(403);
    expect((await s.post("/mail/subscribe", good, { origin: "https://evil.example" })).status).toBe(403);
    expect((await s.post("/mail/subscribe", good, { origin: "null" })).status).toBe(403);
    expect((await s.post("/mail/subscribe", { ...good, name: "x".repeat(MAX_BODY) })).status).toBe(413);
    const stream = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1024)); } }); // endless, no content-length
    expect((await s.call("/mail/subscribe", { method: "POST", headers: { origin: ORIGIN }, body: stream, duplex: "half" } as RequestInit)).status).toBe(413);
    expect((await s.call("/mail/subscribe", { method: "PUT" })).status).toBe(405);
    expect((await s.call("/mail/nesto")).status).toBe(404);
    expect((await s.post("/mail/subscribe", "{")).status).toBe(400);
    expect((await s.post("/mail/subscribe", { ...good, consent: false })).status).toBe(400);
    expect(s.mails()).toHaveLength(0);
  });

  it("caps one visitor per hour, counts only valid sign-ups, and keeps no IP", async () => {
    const s = live();
    for (let i = 0; i < 20; i++) expect((await s.post("/mail/subscribe", { ...good, email: "greska" }, { "cf-connecting-ip": "9.8.7.6" })).status).toBe(400);
    for (let i = 0; i < PER_IP_PER_HOUR; i++) expect((await s.post("/mail/subscribe", { ...good, email: `a${i}@b.me` }, { "cf-connecting-ip": "9.8.7.6" })).status).toBe(202);
    expect((await s.post("/mail/subscribe", { ...good, email: "z@b.me" }, { "cf-connecting-ip": "9.8.7.6" })).status).toBe(429);
    expect((await s.post("/mail/subscribe", { ...good, email: "z@b.me" }, { "cf-connecting-ip": "9.8.7.7" })).status).toBe(202);
    expect(JSON.stringify(s.rows("SELECT key FROM counters"))).not.toMatch(/9\.8\.7|@/);
  });

  it("caps IPv6 visitors by network", async () => {
    const s = live();
    const statuses = [];
    for (let i = 0; i <= PER_IP_PER_HOUR; i++) statuses.push((await s.post("/mail/subscribe", { ...good, email: `a${i}@b.me` }, { "cf-connecting-ip": `2001:db8:0:1::${i}` })).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it("caps one-click too, well above the form cap", async () => {
    const s = live();
    const one = () => s.call(`/mail/unsubscribe?t=${"a".repeat(64)}`, { method: "POST", body: "List-Unsubscribe=One-Click" });
    s.db.raw.exec("UPDATE counters SET n = 0");
    expect((await one()).status).toBe(200);
    s.db.raw.exec(`UPDATE counters SET n = ${ONE_CLICK_PER_IP_PER_HOUR}`);
    expect((await one()).status).toBe(429);
  });

  it("never locks a local rehearsal", async () => {
    const s = setup({ MAIL_DAILY_CAP: "1" });
    for (let i = 0; i < 40; i++) expect((await s.post("/mail/subscribe", good)).status).toBe(202);
    expect(s.mails()).toHaveLength(40);
  }, 20_000);

  it("answers a person on a form route with a page, whatever goes wrong", async () => {
    const s = setup();
    const isPage = (r: Response, status: number) => expect([r.status, r.headers.get("content-type")]).toEqual([status, "text/html; charset=utf-8"]);
    for (const route of ["confirm", "unsubscribe", "interval"]) {
      isPage(await s.post(`/mail/${route}`, "x".repeat(MAX_BODY + 1)), 413);
      isPage(await s.post(`/mail/${route}`, `t=${"a".repeat(64)}`, { origin: "https://evil.example" }), 403);
      s.db.fail = true;
      isPage(await s.post(`/mail/${route}`, `t=${"a".repeat(64)}&intervalDays=3`), 500);
      s.db.fail = false;
    }
  });

  it("allows ten sign-ups of one inbox a day, the number of parcels it may have", () => expect(PER_ADDRESS_PER_DAY).toBe(MAX_PER_ADDRESS));

  it("caps one inbox per day with the unchanged answer, tags included", async () => {
    const s = live();
    for (let i = 0; i < PER_ADDRESS_PER_DAY + 2; i++) {
      const res = await s.post("/mail/subscribe", { ...good, email: `ana+${i}@b.me` }, { "cf-connecting-ip": `1.1.1.${i}` });
      expect([res.status, await res.json()]).toEqual([202, { kind: "sent", message: SENT }]);
    }
    expect(s.sent).toHaveLength(PER_ADDRESS_PER_DAY);
    expect(s.rows()).toHaveLength(PER_ADDRESS_PER_DAY);
  });

  it("caps the whole site per day", async () => {
    const s = live({ MAIL_DAILY_CAP: "1" });
    expect((await s.post("/mail/subscribe", good)).status).toBe(202);
    expect((await s.post("/mail/subscribe", { ...good, email: "b@c.me" })).status).toBe(429);
  });

  it("keeps no row and says so when the mail could not be sent, and leaks nothing when the database is down", async () => {
    const s = setup();
    const req = () => new Request(`${ORIGIN}/mail/subscribe`, { method: "POST", headers: { origin: ORIGIN }, body: JSON.stringify(good) });
    const res = await handleMail(req(), s.env, { now: () => T0, sender: { kind: "brevo", send: async () => { throw new MailError("x", false); } } });
    expect(res.status).toBe(502);
    expect(s.rows()).toHaveLength(0);
    s.db.fail = true;
    const down = await handleMail(req(), s.env, { now: () => T0 });
    expect(down.status).toBe(500);
    expect(await down.text()).not.toMatch(/D1|ana@/);
  });
});

describe("where mails go", () => {
  const brevo = { MAIL_MODE: "brevo", BREVO_API_KEY: "k", MAIL_FROM: "a@b.me", MAIL_BASE_URL: "https://geosavjet.pages.dev" };
  it("says uskoro in production without the full setup, and sends nothing", async () => {
    const full = setup(brevo).env;
    expect(ready(full, "https://geosavjet.pages.dev")?.sender.kind).toBe("brevo");
    for (const gap of [{ BREVO_API_KEY: "" }, { MAIL_FROM: "" }, { MAIL_SECRET: "" }, { MAIL_MODE: "outbox" }, { MAIL_MODE: "" }, { MAIL_DB: undefined }, { MAIL_BASE_URL: "" }, { MAIL_BASE_URL: "http://geosavjet.pages.dev" }]) {
      expect(ready({ ...full, ...gap }, "https://geosavjet.pages.dev")).toBeNull();
      const res = await handleMail(new Request("https://geosavjet.pages.dev/mail/subscribe", { method: "POST", headers: { origin: "https://geosavjet.pages.dev" }, body: JSON.stringify(good) }), { ...full, ...gap });
      expect([res.status, await res.json()]).toEqual([503, { kind: "soon", message: SOON }]);
    }
  });
  it("never sends from localhost, even with a key", () => {
    const env = setup(brevo).env;
    for (const o of ["http://localhost:8788", "https://127.0.0.1:8788", "http://[::1]:8788"]) {
      expect(ready(env, o)).toBeNull();
      expect(ready({ ...env, MAIL_MODE: "outbox" }, o)?.sender.kind).toBe("outbox");
    }
    expect(ready({ ...env, MAIL_MODE: "outbox" })).toBeNull(); // the Worker of the real site never writes to the outbox
  });
  it("shows the outbox only on localhost with MAIL_MODE=outbox", async () => {
    const s = setup();
    await s.post("/mail/subscribe", good);
    const on = (host: string, mode?: string) => handleMail(new Request(`${host}/mail/outbox`), { ...s.env, MAIL_MODE: mode });
    expect(((await (await on(ORIGIN, "outbox")).json()) as Mail[])[0].to).toBe("ana@primjer.me");
    for (const [host, mode] of [["https://geosavjet.pages.dev", "outbox"], ["https://localhost.evil.me", "outbox"], ["http://192.168.1.5:8788", "outbox"], [ORIGIN, undefined], [ORIGIN, "brevo"]] as const) expect((await on(host, mode)).status).toBe(404);
  });
  it("posts to Brevo with the unsubscribe headers and keeps the address out of errors", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const send = (status: number) => brevoSender("key", "od@geo.me", async (url, init) => { seen = { url: String(url), init: init! }; return new Response("{}", { status }); }).send({ to: "ana@b.me", subject: "s", text: "t", html: "h", headers: { "List-Unsubscribe": "<u>" } });
    await send(201);
    expect(seen!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(JSON.parse(seen!.init.body as string)).toMatchObject({ to: [{ email: "ana@b.me" }], sender: { email: "od@geo.me" }, headers: { "List-Unsubscribe": "<u>" } });
    await expect(send(400)).rejects.toMatchObject({ permanent: true, message: "Brevo HTTP 400" });
    await expect(send(429)).rejects.toMatchObject({ permanent: false });
  });
});

describe("danger", () => {
  const now = new Date(T0);
  it("fires at the limits and not below them", () => {
    const h = hazards([day("2026-12-03", { rainMm: HEAVY_RAIN_MM - 0.1, gustKmh: STORM_GUST_KMH - 0.1, maxC: 34.9 }), day("2026-12-04", { rainMm: HEAVY_RAIN_MM, gustKmh: STORM_GUST_KMH, maxC: 35 })], "jabuka", now);
    expect(h.map((x) => [x.kind, x.dates])).toEqual([["rain", ["2026-12-04"]], ["heat", ["2026-12-04"]], ["wind", ["2026-12-04"]]]);
  });
  it("warns of frost in the crop's months, all year for mandarin", () => {
    const frost = (crop: string, date: string, now: Date) => hazards([day(date, { minC: -2 })], crop, now).map((x) => x.kind);
    expect(frost("jabuka", "2026-12-03", now)).toEqual([]);
    expect(frost("mandarina", "2026-12-03", now)).toEqual(["frost"]);
    expect(frost("jabuka", "2027-04-10", new Date("2027-04-09T10:00:00Z"))).toEqual(["frost"]);
    expect(frost("orah", "2027-04-10", new Date("2027-04-09T10:00:00Z"))).toEqual(["frost"]);
  });
  it("olive in December: warned all year, but only below its winter-hardened limit of -7 °C", () => {
    const at = (minC: number) => hazards([day("2026-12-03", { minC })], "maslina", now);
    expect(at(-4)).toEqual([]);
    expect(at(-9).map((x) => [x.kind, x.extreme])).toEqual([["frost", -9]]);
    expect(dangerLines(at(-9)[0], "maslina")[0]).toMatch(/−9 °C \(vazduh na 2 m\)\. Za maslinu je to jači mraz od onog koji podnosi i zimi, pa grane i lišće mogu stradati\.$/);
    expect(hazards([day("2027-04-10", { minC: -2 })], "maslina", new Date("2027-04-09T10:00:00Z")).map((x) => x.kind)).toEqual(["frost"]);
  });
  it("does not warn about what already passed today, nor about missing values", () => {
    const d = [day("2026-12-02", { minC: -5, rainMm: 80 })];
    expect(hazards(d, "mandarina", new Date("2026-12-02T05:00:00Z")).map((x) => x.kind)).toEqual(["frost", "rain"]);
    expect(hazards(d, "mandarina", new Date("2026-12-02T09:00:00Z")).map((x) => x.kind)).toEqual(["rain"]);
    expect(hazards(d, "mandarina", new Date("2026-12-02T18:00:00Z"))).toEqual([]);
    expect(hazards([{ date: "2026-12-03", minC: null, maxC: null, rainMm: null, gustKmh: null }], "mandarina", now)).toEqual([]);
  });
  it("reads one and many points, and no answer is not calm weather", async () => {
    const one = { daily: { time: ["2026-12-03"], temperature_2m_min: [-3], temperature_2m_max: [5], precipitation_sum: [null], wind_gusts_10m_max: [80] } };
    expect(parseDanger(one)).toEqual([[{ date: "2026-12-03", minC: -3, maxC: 5, rainMm: null, gustKmh: 80 }]]);
    expect(await fetchDanger([{ lon: 1, lat: 2 }, { lon: 1, lat: 2 }], async () => Response.json([one, one]))).toHaveLength(2);
    expect(await fetchDanger([{ lon: 1, lat: 2 }], async () => Response.json([one, one]))).toBeNull();
    expect(await fetchDanger([{ lon: 1, lat: 2 }], async () => Response.json({}))).toBeNull();
    expect(await fetchDanger([{ lon: 1, lat: 2 }], async () => { throw new Error("x"); })).toBeNull();
  });
});

describe("scheduled run", () => {
  const storm = async (p: unknown[]) => p.map(() => [day("2026-12-03", { gustKmh: 90 }), day("2026-12-04", { rainMm: 60 })]);

  it("sends nothing without consent", async () => {
    const s = setup();
    await s.post("/mail/subscribe", good);
    expect(await run(s.env, T0, { danger: storm })).toEqual({ ready: true, dangers: 0, reports: 0, failed: 0 });
  });

  it("sends one danger mail per hazard and date, and the report on its interval", async () => {
    const s = setup();
    await s.signUp();
    expect(await run(s.env, T0, { danger: storm })).toEqual({ ready: true, dangers: 2, reports: 1, failed: 0 });
    expect(s.mails().slice(1).map((m) => m.subject)).toEqual(["Opasnost od jake kiše, Jabuka, Pljevlja", "Opasnost od olujnog vjetra, Jabuka, Pljevlja", "Izvještaj, Jabuka, Pljevlja, nedjelja, 22. novembra"]);
    expect(await run(s.env, T0 + 6 * HOUR, { danger: storm })).toMatchObject({ dangers: 0, reports: 0 });
    // the wind stays and a new day joins: one mail, about the new day only
    const more = async (p: unknown[]) => p.map(() => [day("2026-12-03", { gustKmh: 99 }), day("2026-12-04", { rainMm: 60, gustKmh: 77 })]);
    expect(await run(s.env, T0 + 12 * HOUR, { danger: more })).toMatchObject({ dangers: 1, reports: 0 });
    expect(s.mails().at(-1)!.text).toContain("Olujni vjetar 4. decembra, udari do 77 km/h.");
    expect(s.mails().at(-1)!.text).not.toContain("3. decembra");
    expect(await run(s.env, T0 + 72 * HOUR)).toMatchObject({ dangers: 0, reports: 1 });
    expect(s.rows("SELECT * FROM danger_log")).toHaveLength(0); // passed days are cleaned up
  });

  it("two overlapping runs send each mail once", async () => {
    const s = setup();
    await s.signUp();
    const [a, b] = await Promise.all([run(s.env, T0, { danger: storm }), run(s.env, T0, { danger: storm })]);
    expect(a.dangers + b.dangers).toBe(2);
    expect(a.reports + b.reports).toBe(1);
  });

  it("respects the danger switch", async () => {
    const s = setup();
    await s.signUp({ danger: false });
    expect(await run(s.env, T0, { danger: storm })).toMatchObject({ dangers: 0, reports: 1 });
  });

  it("tries again after a failed send, not after a refused address, and waits without a forecast", async () => {
    const s = setup();
    await s.signUp();
    const failing = (permanent: boolean) => ({ danger: storm, sender: { kind: "brevo" as const, send: async () => { throw new MailError("x", permanent); } } });
    expect(await run(s.env, T0, failing(false))).toMatchObject({ dangers: 0, reports: 0, failed: 3 });
    expect(s.rows("SELECT * FROM danger_log")).toHaveLength(0);
    expect(s.rows()[0].last_report).toBeNull();
    expect(await run(s.env, T0, { danger: async () => null, feed: async () => ({ today: "2026-11-22", elevationM: null, forecast: null, ensemble: null, season: null }) })).toMatchObject({ dangers: 0, reports: 0, failed: 2 });
    expect(await run(s.env, T0, failing(true))).toMatchObject({ failed: 3 });
    expect(await run(s.env, T0, failing(true))).toMatchObject({ failed: 0 });
  });

  it("a row that always fails does not starve the others", async () => {
    const s = setup();
    for (let i = 0; i < 6; i++) await s.signUp({ email: `a${i}@b.me` });
    const bad = new Set(["a0@b.me", "a1@b.me", "a2@b.me", "a3@b.me"]);
    const got: string[] = [];
    const sender = { kind: "brevo" as const, send: async (m: Mail) => { if (bad.has(m.to)) throw new MailError("x", false); got.push(m.to); } };
    expect(await run(s.env, T0, { sender })).toMatchObject({ reports: 0, failed: 4 });
    expect(await run(s.env, T0 + 6 * HOUR, { sender })).toMatchObject({ reports: 2 });
    expect(got.sort()).toEqual(["a4@b.me", "a5@b.me"]);
  });

  it("a failing danger mail does not starve the others", async () => {
    const s = setup();
    for (let i = 0; i < 9; i++) await s.signUp({ email: `a${i}@b.me` });
    s.db.raw.exec(`UPDATE subs SET last_report = ${T0 / 1000}, interval_days = 90`); // no report due: the order is the danger order only
    const got: string[] = [];
    const sender = { kind: "brevo" as const, send: async (m: Mail) => { if (m.to !== "a8@b.me") throw new MailError("x", false); got.push(m.subject); } };
    const wind = async (p: unknown[]) => p.map(() => [day("2026-12-04", { gustKmh: 90 })]);
    for (let k = 0; k < 2; k++) await run(s.env, T0 + k * 6 * HOUR, { sender, danger: wind });
    expect(got).toEqual(["Opasnost od olujnog vjetra, Jabuka, Pljevlja"]);
  });

  it("does not send for a row deleted while the run was under way", async () => {
    const s = setup();
    await s.signUp();
    const out = await run(s.env, T0, { danger: async (p) => { s.db.raw.exec("DELETE FROM subs"); return storm(p); } });
    expect(out).toMatchObject({ dangers: 0, reports: 0 });
    expect(s.mails()).toHaveLength(1);
  });

  it("the links in a mail work", async () => {
    const s = setup();
    await s.signUp();
    await run(s.env, T0, { danger: storm });
    const m = s.mails().at(-1)!;
    const t = /unsubscribe\?t=([0-9a-f]{64})/.exec(m.headers!["List-Unsubscribe"])![1];
    expect(m.headers!["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(await tokenHash(t)).toBe((s.rows()[0] as unknown as { manage_hash: string }).manage_hash);
    expect(m.text).toContain(`${ORIGIN}/poljoprivreda.html#moja-parcela`);
    await s.post("/mail/unsubscribe", `t=${t}`);
    expect(s.rows()).toHaveLength(0);
  });
});

// words about how a number is made, which the mails leave out
const METHOD = /procjena|pravil|prag|tablic|šablon|model|ćelij|varijant|indeks|račun|agronoma\./i;

describe("texts", () => {
  it("says every site line without talk of method", () => {
    const w = (x: Partial<ParcelWarning>) => plain(warningLine({ kind: "plamenjaca", level: "umjereno", dates: ["2026-05-03"], source: "", ...x }, "vinova_loza"));
    const lines = [
      w({ forecast: true }), w({}), w({ kind: "pepelnica", index: 70, level: "visoko" }), w({ kind: "krastavost", wetHours: 12, meanC: 14 }), w({ kind: "krastavost", forecast: true, wetHours: 12 }),
      ...([{ kind: "now", amountMm: 20, skippedDays: 0, soilWaterShare: 0.5 }, { kind: "soon", inDays: 2, amountMm: 20, skippedDays: 0, soilWaterShare: 0.5 }, { kind: "none", skippedDays: 0, soilWaterShare: 1 }, { kind: "unknown", skippedDays: 9 }] as const).map((x) => plain(irrigationLine(x))),
      plain("Za narednih 7 dana nema upozorenja po našim pravilima."), plain("indeks pepelnice je visok"), plain("Pepelnica: indeks 40 od 100."),
      plain("Sutra ima hladnu noć blizu nule, mraz pri tlu je moguć, oko 35 % varijanti prognoze."),
    ];
    for (const rules of [{ noRules: true, diseaseRules: false }, { noRules: false, diseaseRules: true }, { noRules: false, diseaseRules: false }]) {
      const r = parcelReport({ parcel: { cropId: "jabuka", cropLabel: "Jabuka", municipality: "Bar" }, day: { today: "2026-11-22", cropId: "jabuka", days7: [], warnings: { warnings: [], disabled: [], ...rules }, irrigation: { kind: "unknown", skippedDays: 9 }, frostNights: [], ensembleMembers: 0, gdd: null }, diary: [] });
      lines.push(plain(r.verdict), ...r.sections.flatMap((x) => x.lines.map(plain)).filter((t) => !t.startsWith("O zaštiti odlučite")));
    }
    for (const t of lines) expect(t).not.toMatch(METHOD);
    expect(lines[0]).toBe("Prognoza kiše 3. maja ispunjava uslove za prvu zarazu plamenjačom. To je rizik od vremena, bolest na listu ne vidimo.");
    expect(lines[1]).toBe("Uslovi za prvu zarazu plamenjačom bili su ispunjeni 3. maja. To je rizik od vremena, bolest na listu ne vidimo.");
    expect(lines[2]).toContain("Rizik od pepelnice je visok.");
  });
  const sub: Sub = { id: "1", email: "a@b.me", crop_id: "jabuka", slug: "pljevlja", lon: 19.36, lat: 43.36, name: '<img src=x onerror="alert(1)">&', interval_days: 3, danger: 1, created: 0, confirmed: 1, last_report: null, last_try: null, danger_try: null };
  const links = { parcel: "https://g.me/p", manage: "https://g.me/m?t=1&x=2", privacy: "https://g.me/z" };
  const h = hazards([day("2026-12-03", { gustKmh: 80 })], "jabuka", new Date(T0))[0];

  it("escapes every visitor string in HTML", () => {
    const m = dangerMail(sub, h, links);
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&#60;img src=x onerror=&#34;alert(1)&#34;&#62;&#38;");
    expect(m.html).toContain('href="https://g.me/m?t=1&#38;x=2"');
  });
  it("puts no visitor text in the confirmation mail", () => {
    expect(JSON.stringify(confirmMail(sub, "https://g.me/c", "https://g.me/z"))).not.toContain("img");
  });
  it("shows crop and municipality in the subject, never the typed name", () => {
    expect(dangerMail(sub, h, links).subject).toBe("Opasnost od olujnog vjetra, Jabuka, Pljevlja");
  });
  it("the report names rain, evaporation, frost, heat, plants, what to do and what is not seen", async () => {
    const s = setup();
    await s.signUp({ name: "Voćnjak" });
    await run(s.env, T0, { ndvi: async () => ({ recent: [{ date: "2026-11-20", ndvi: 0.42 }], before: [], recentMean: null, beforeMean: null }) });
    const { text, subject } = s.mails().at(-1)!;
    expect(subject).toBe("Izvještaj, Jabuka, Pljevlja, nedjelja, 22. novembra");
    expect(text).toContain("Voćnjak");
    expect(text).not.toMatch(METHOD);
    for (const x of ["kiša oko", "isparavanje oko", "mraz", "vrućin", "NDVI 0,42", "Šta uraditi danas", "ne vidimo", "Open-Meteo"]) expect(text.toLowerCase()).toContain(x.toLowerCase());
  });
  it("never claims frost is harmless for a crop without rules", () => {
    const f = hazards([day("2026-12-03", { minC: -4 })], "mandarina", new Date(T0))[0];
    expect(dangerLines(f, "mandarina")[0]).toBe("Mraz moguć 3. decembra, do −4 °C (vazduh na 2 m). Koliko bi smetao ovoj kulturi ne vidimo.");
    const days = [...forecast.days].map((d) => (d.past ? d : { ...d, minC: -4 }));
    const m = reportMail({ ...sub, crop_id: "mandarina" }, { today: "2026-11-22", cropId: "mandarina", days7: days.filter((d) => !d.past).slice(0, 7), warnings: { warnings: [{ kind: "frost", level: "umjereno", dates: ["2026-11-23"], source: "", extremeC: -4 }], noRules: true, diseaseRules: false, disabled: [] }, irrigation: { kind: "offseason" }, frostNights: [], ensembleMembers: 0, gdd: null }, undefined, links);
    expect(m.text).not.toContain("malo vjerovatna");
  });
  it("uses no em dash and never calls a formula AI", () => {
    for (const m of [dangerMail({ ...sub, name: null }, h, links), confirmMail(sub, "x", "y")]) expect(m.subject + m.text).not.toMatch(/—|\bAI\b|zrak/);
  });
});

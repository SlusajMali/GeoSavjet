// Routes of the parcel mails (web/functions/mail/[[path]].ts calls handleMail):
//   POST /mail/subscribe         JSON from our page -> a confirmation mail, or "uskoro" when sending is not set up
//   GET  /mail/confirm?t=        a page with a button; POST confirms (consent)
//   GET  /mail/unsubscribe?t=    a page with the interval form and the unsubscribe button; POST deletes the row (also RFC 8058)
//   POST /mail/interval          changes the interval and the danger switch
//   GET  /mail/outbox            localhost with MAIL_MODE=outbox only
// A GET changes nothing and looks nothing up: mail scanners open every link.
import { d1Counter, type D1Like } from "../agent/server/limits";
import {
  MAX_INTERVAL, PENDING_TTL_S, TOKEN, esc, everyDays, hmacHex, inboxOf, ipKey, isInterval, isLocalHost, manageToken, parseSubscription, pendingExpired, randomToken, tokenHash,
  type BadField, type Sub,
} from "./core";
import { ready, type MailEnv, type Ready, type Sender } from "./sender";
import { confirmMail } from "./text";

export const MAX_BODY = 4096;
export const PER_IP_PER_HOUR = 5; // subscriptions
export const POSTS_PER_IP_PER_HOUR = 60; // confirm, unsubscribe, interval
export const ONE_CLICK_PER_IP_PER_HOUR = 600; // inbox providers unsubscribe many people from the same few addresses
export const MAX_PER_ADDRESS = 10; // confirmed parcels of one address
export const PER_ADDRESS_PER_DAY = MAX_PER_ADDRESS; // confirmation mails to one inbox
export const LOCAL_FACTOR = 1000; // localhost with the outbox: a rehearsal never locks, nothing is sent anyway
const DAILY_CAP = 100;

/** The same words for a known, an unknown and a capped address. */
export const SENT = "Ako je adresa ispravna, stići će vam mail za potvrdu. Ako ne stigne, pogledajte neželjenu poštu ili pokušajte sutra.";
export const SOON = "Obavještenja mailom stižu uskoro.";
const BAD: Record<BadField, string> = {
  email: "Provjerite e-mail adresu.",
  consent: "Za obavještenja nam treba vaš pristanak.",
  parcel: "Parcela nije ispravna, sačuvajte je ponovo.",
  danger: "Izaberite da li želite upozorenja na opasnost.",
  interval: `Razmak mora biti od 1 do ${MAX_INTERVAL} dana.`,
};

export interface MailDeps { now: () => number; /** tests only */ sender?: Sender }

const SECURE = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...SECURE, "content-type": "application/json; charset=utf-8" } });

const CSS =
  "body{margin:0;background:#02070a;color:#e6efe6;font:17px/1.55 Verdana,sans-serif}main{max-width:34rem;margin:0 auto;padding:3rem 1rem}h1{font-size:1.5rem}" +
  "button,input,select{font:inherit;padding:.6rem 1rem;border:1px solid #9fd8b4;border-radius:0;background:#0b3d2a;color:#fff}a{color:#9fd8b4}form{margin:1.5rem 0}label{display:block;margin:.8rem 0}";

// referrer same-origin, not no-referrer: with no-referrer the browser posts the form with "Origin: null"
function page(status: number, title: string, body: string): Response {
  return new Response(
    `<!doctype html><html lang="bs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}, GeoSavjet</title><style>${CSS}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`,
    {
      status,
      headers: {
        ...SECURE, "content-type": "text/html; charset=utf-8", "referrer-policy": "same-origin", "x-frame-options": "DENY",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
const p = (t: string) => `<p>${esc(t)}</p>`;
const form = (action: string, t: string, inner: string) => `<form method="post" action="/mail/${action}"><input type="hidden" name="t" value="${esc(t)}">${inner}</form>`;
const badLink = () => page(404, "Veza ne važi", p("Veza nije ispravna, istekla je, već je iskorišćena, ili je prijava obrisana."));

const PRIVACY = '<p><a href="/privatnost.html">Privatnost, šta čuvamo i ko vidi adresu</a></p>';
const confirmPage = (t: string) => page(200, "Potvrda obavještenja", p("Kliknite dugme i počinjemo da šaljemo izvještaje na vašu adresu.") + form("confirm", t, "<button>Potvrdi</button>") + PRIVACY);

// the page does not know the current setting (a GET reads nothing), so the danger switch starts at "ostaje kako jeste"
function managePage(t: string, title: string, lead: string): Response {
  const interval =
    `<label>Izvještaj, razmak u danima <input type="number" name="intervalDays" min="1" max="${MAX_INTERVAL}" required></label>` +
    '<label>Upozorenja na opasnost <select name="danger"><option value="">ostaje kako jeste</option><option value="1">šaljite odmah</option><option value="0">ne šaljite</option></select></label><button>Sačuvaj</button>';
  return page(200, title, p(lead) + form("interval", t, interval) + p("Odjava briše prijavu za ovu parcelu iz naše baze.") + form("unsubscribe", t, "<button>Odjavi i obriši</button>") + PRIVACY);
}

/** Body as text, or null when it is over the cap (counted while reading, content-length can lie). */
async function readCapped(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const dec = new TextDecoder();
  let size = 0;
  let out = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return out + dec.decode();
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    out += dec.decode(value, { stream: true });
  }
}

export async function handleMail(request: Request, env: MailEnv, over: Partial<MailDeps> = {}): Promise<Response> {
  const now = (over.now ?? Date.now)();
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/mail\/?/, "").replace(/\/+$/, "");
  // the form routes are opened by a person, so every refusal is a page too
  const isForm = ["confirm", "unsubscribe", "interval"].includes(route);
  const refuse = (status: number, kind: string, title: string, message: string) => (isForm ? page(status, title, p(message)) : json(status, { kind, message }));
  // localhost can only ever write to the outbox
  const factor = isLocalHost(url.hostname) && (env.MAIL_MODE || "outbox") === "outbox" ? LOCAL_FACTOR : 1;
  try {
    if (request.method === "GET" || request.method === "HEAD") {
      if (route === "outbox") return await outbox(url, env);
      const t = url.searchParams.get("t") ?? "";
      if (route === "confirm") return TOKEN.test(t) ? confirmPage(t) : badLink();
      if (route === "unsubscribe") return TOKEN.test(t) ? managePage(t, "Vaša obavještenja", "Ovdje mijenjate razmak ili se odjavljujete.") : badLink();
      return json(404, { kind: "bad" });
    }
    if (request.method !== "POST") return json(405, { kind: "bad" });
    if (!isForm && route !== "subscribe") return json(404, { kind: "bad" });

    const body = await readCapped(request);
    if (body === null) return refuse(413, "bad", "Prevelik zahtjev", "Zahtjev je prevelik.");
    const oneClick = route === "unsubscribe" && body.includes("List-Unsubscribe") && body.includes("One-Click");
    // browsers always send Origin with a POST; only the inbox's one-click request has none, and its token is the proof
    if (!oneClick && request.headers.get("origin") !== url.origin) return refuse(403, "bad", "Zahtjev nije prihvaćen", "Zahtjev nije došao sa našeg sajta. Otvorite vezu iz maila ponovo.");

    if (route === "subscribe") {
      const set = ready(env, url.origin);
      if (!set) return json(503, { kind: "soon", message: SOON });
      return await subscribe(request, env, { ...set, sender: over.sender ?? set.sender }, body, now, factor);
    }
    // confirming, changing and above all deleting need only the database, so they work even when sending is off
    const db = env.MAIL_DB;
    if (!db || !env.MAIL_SECRET) return page(503, "Uskoro", p(SOON));
    const fields = new URLSearchParams(body);
    const t = (oneClick ? url.searchParams.get("t") : fields.get("t")) ?? "";
    if (!TOKEN.test(t)) return badLink(); // a malformed request costs nothing and does not count
    const [what, cap] = oneClick ? ["one", ONE_CLICK_PER_IP_PER_HOUR] as const : ["post", POSTS_PER_IP_PER_HOUR] as const;
    if (!(await underIpCap(request, db, env.MAIL_SECRET, what, cap * factor, now))) return page(429, "Previše zahtjeva", p("Pokušajte ponovo za sat vremena."));
    if (route === "confirm") return await confirm(db, env.MAIL_SECRET, t, now);
    if (route === "unsubscribe") return await unsubscribe(db, t);
    return await changeInterval(db, t, fields);
  } catch {
    // no detail in the answer or the log: an error text could carry an address
    return refuse(500, "down", "Trenutno ne radi", "Obavještenja trenutno ne rade. Pokušajte ponovo kasnije.");
  }
}

async function underIpCap(request: Request, db: D1Like, secret: string, what: string, cap: number, now: number): Promise<boolean> {
  const ip = ipKey(request.headers.get("cf-connecting-ip") ?? "local");
  const key = (await hmacHex(secret, `ip|${ip}|${new Date(now).toISOString().slice(0, 10)}`)).slice(0, 20);
  return (await d1Counter(db, () => now).add(`${what}:${key}:${Math.floor(now / 3_600_000)}`, 3700)) <= cap;
}

async function subscribe(request: Request, env: MailEnv, r: Ready, body: string, now: number, factor: number): Promise<Response> {
  let raw: unknown = null;
  try { raw = JSON.parse(body); } catch { /* not JSON: parseSubscription refuses null */ }
  const s = parseSubscription(raw);
  if (typeof s === "string") return json(400, { kind: "bad", field: s, message: BAD[s] });
  // counted only now: a typing mistake does not use up the visitor's tries
  if (!(await underIpCap(request, r.db, r.secret, "sub", PER_IP_PER_HOUR * factor, now))) return json(429, { kind: "limit", message: "Previše prijava u kratkom roku. Pokušajte ponovo za sat vremena." });

  const sec = Math.floor(now / 1000);
  const counter = d1Counter(r.db, () => now);
  const inbox = (await hmacHex(r.secret, `inbox|${inboxOf(s.email)}`)).slice(0, 20);
  if ((await counter.add(`inbox:${inbox}`, 86_400)) > PER_ADDRESS_PER_DAY * factor) return json(202, { kind: "sent", message: SENT });
  const cap = Number(env.MAIL_DAILY_CAP || DAILY_CAP);
  if ((await counter.add(`mails:${new Date(now).toISOString().slice(0, 10)}`, 90_000)) > (cap >= 0 ? cap : DAILY_CAP) * factor) return json(429, { kind: "daily", message: "Za danas smo popunili broj prijava, pokušajte sutra." });

  await r.db.prepare("DELETE FROM subs WHERE confirmed IS NULL AND created <= ?").bind(sec - PENDING_TTL_S).run();
  // always a new unconfirmed row, whether the address is known or not; confirming it replaces the older row of the same parcel
  const id = crypto.randomUUID();
  const token = randomToken();
  await r.db
    .prepare("INSERT INTO subs (id, email, confirm_hash, manage_hash, crop_id, slug, lon, lat, name, interval_days, danger, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, s.email, await tokenHash(token), await tokenHash(await manageToken(r.secret, id)), s.cropId, s.slug, s.lon, s.lat, s.name, s.intervalDays, s.danger ? 1 : 0, sec)
    .run();
  try {
    await r.sender.send(confirmMail({ email: s.email, crop_id: s.cropId, slug: s.slug, interval_days: s.intervalDays, danger: s.danger ? 1 : 0 }, `${r.base}/mail/confirm?t=${token}`, `${r.base}/privatnost.html`));
  } catch {
    await r.db.prepare("DELETE FROM subs WHERE id = ?").bind(id).run();
    return json(502, { kind: "down", message: "Mail za potvrdu nije poslat. Pokušajte ponovo kasnije." });
  }
  return json(202, { kind: "sent", message: SENT });
}

async function confirm(db: D1Like, secret: string, t: string, now: number): Promise<Response> {
  const hash = await tokenHash(t);
  const s = await db.prepare("SELECT * FROM subs WHERE confirm_hash = ? AND confirmed IS NULL").bind(hash).first<Sub>();
  if (!s) return badLink();
  if (pendingExpired(s.created, now)) {
    await db.prepare("DELETE FROM subs WHERE id = ?").bind(s.id).run();
    return badLink();
  }
  const other = "email = ?1 AND id <> ?2";
  const sameParcel = "crop_id = ?3 AND slug = ?4 AND lon = ?5 AND lat = ?6";
  const key = [s.email, s.id, s.crop_id, s.slug, s.lon, s.lat];
  const parcels = await db.prepare(`SELECT COUNT(*) AS n FROM subs WHERE confirmed IS NOT NULL AND ${other} AND NOT (${sameParcel})`).bind(...key).first<{ n: number }>();
  if ((parcels?.n ?? 0) >= MAX_PER_ADDRESS) return page(409, "Previše parcela", p(`Na jednu adresu može najviše ${MAX_PER_ADDRESS} parcela. Odjavite neku, pa potvrdite ponovo.`));
  // one statement uses the token up, so of two simultaneous clicks only one gets the controls
  const done = await db.prepare("UPDATE subs SET confirmed = ?1, confirm_hash = 'used:' || id WHERE confirm_hash = ?2 AND confirmed IS NULL").bind(Math.floor(now / 1000), hash).run();
  if (done.meta.changes === 0) return badLink();
  await db.prepare(`DELETE FROM subs WHERE ${other} AND ${sameParcel}`).bind(...key).run();
  return managePage(await manageToken(secret, s.id), "Obavještenja su potvrđena", `Prvi izvještaj stiže u roku od nekoliko sati, a zatim ${everyDays(s.interval_days)}.`);
}

/** Deletes the parcel's row, and every sign-up of that address that still waits for a confirmation. */
async function unsubscribe(db: D1Like, t: string): Promise<Response> {
  const gone = await db
    .prepare("DELETE FROM subs WHERE manage_hash = ?1 OR (confirmed IS NULL AND email = (SELECT email FROM subs WHERE manage_hash = ?1)) RETURNING id")
    .bind(await tokenHash(t))
    .all<{ id: string }>();
  for (const x of gone.results) await db.prepare("DELETE FROM danger_log WHERE sub_id = ?").bind(x.id).run();
  // the same page for a second click: the row is gone either way
  return page(200, "Odjavljeni ste", p("Prijava za ovu parcelu je obrisana iz naše baze i za nju više ne šaljemo ništa. Druge potvrđene parcele odjavite iz njihovih mailova."));
}

async function changeInterval(db: D1Like, t: string, fields: URLSearchParams): Promise<Response> {
  const days = Number(fields.get("intervalDays"));
  if (!isInterval(days)) return page(400, "Razmak nije ispravan", p(BAD.interval));
  const want = fields.get("danger");
  const danger = want === "1" ? 1 : want === "0" ? 0 : null;
  const row = await db
    .prepare("UPDATE subs SET interval_days = ?1, danger = COALESCE(?2, danger) WHERE manage_hash = ?3 AND confirmed IS NOT NULL RETURNING danger")
    .bind(days, danger, await tokenHash(t))
    .first<{ danger: number }>();
  if (!row) return badLink();
  return managePage(t, "Sačuvano", `Izvještaj šaljemo ${everyDays(days)}, a upozorenja na opasnost ${row.danger ? "odmah" : "ne šaljemo"}.`);
}

async function outbox(url: URL, env: MailEnv): Promise<Response> {
  if (env.MAIL_MODE !== "outbox" || !isLocalHost(url.hostname) || !env.MAIL_DB) return json(404, { kind: "bad" });
  const rows = (await env.MAIL_DB.prepare("SELECT id, at, mail FROM outbox ORDER BY id DESC LIMIT 100").bind().all<{ id: number; at: number; mail: string }>()).results;
  return json(200, rows.map((x) => ({ id: x.id, at: x.at, ...(JSON.parse(x.mail) as object) })));
}

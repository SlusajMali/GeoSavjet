// The run every 6 hours: clean up, danger mails first, then the reports that are due. A mail is claimed in the database before
// it is sent, so two overlapping runs never send it twice; a send that fails gives the claim back. The limits keep one run
// inside the free Worker (50 requests and 50 queries), the rest waits for the next run.
import { parcelDay } from "../analysis/parcelday";
import { loadParcelFeed, todayInPodgorica } from "../map/parcel-feed";
import { PENDING_TTL_S, manageToken, reportDue, type Sub } from "./core";
import { CHUNK, fetchDanger, hazards, type Hazard } from "./danger";
import { fetchNdviPoint } from "./ndvi-point";
import { MailError, ready, type MailEnv, type Ready, type Sender } from "./sender";
import { dangerMail, reportMail, type Links } from "./text";

export const MAX_DANGER = 8;
export const MAX_REPORTS = 4;

export interface RunDeps { now: () => number; danger: typeof fetchDanger; feed: typeof loadParcelFeed; ndvi: typeof fetchNdviPoint; /** tests only */ sender?: Sender }
export interface RunResult { ready: boolean; dangers: number; reports: number; failed: number }

async function linksFor(r: Ready, id: string): Promise<Links> {
  return { parcel: `${r.base}/poljoprivreda.html#moja-parcela`, privacy: `${r.base}/privatnost.html`, manage: `${r.base}/mail/unsubscribe?t=${await manageToken(r.secret, id)}` };
}

async function cleanUp(db: Ready["db"], nowMs: number): Promise<void> {
  const t = Math.floor(nowMs / 1000);
  await db.prepare("DELETE FROM subs WHERE confirmed IS NULL AND created <= ?").bind(t - PENDING_TTL_S).run();
  await db.prepare("DELETE FROM counters WHERE expires <= ?").bind(t).run();
  await db.prepare("DELETE FROM danger_log WHERE date < ? OR sub_id NOT IN (SELECT id FROM subs)").bind(todayInPodgorica(new Date(nowMs))).run();
}

export async function runScheduled(env: MailEnv, over: Partial<RunDeps> = {}): Promise<RunResult> {
  const d: RunDeps = { now: Date.now, danger: fetchDanger, feed: loadParcelFeed, ndvi: fetchNdviPoint, ...over };
  const out: RunResult = { ready: false, dangers: 0, reports: 0, failed: 0 };
  const now = new Date(d.now());
  // also when sending is not set up: the 48 h promise for addresses that were never confirmed holds
  if (env.MAIL_DB) await cleanUp(env.MAIL_DB, now.getTime());
  const set = ready(env);
  if (!set) return out;
  const r: Ready = { ...set, sender: d.sender ?? set.sender };
  out.ready = true;
  const subs = (await r.db.prepare("SELECT * FROM subs WHERE confirmed IS NOT NULL ORDER BY last_try, last_report").bind().all<Sub>()).results;

  // a row whose mail failed last time waits behind the others
  const watched = subs.filter((s) => s.danger === 1).sort((a, b) => (a.danger_try ?? 0) - (b.danger_try ?? 0));
  const log = (await r.db.prepare("SELECT sub_id, hazard, date FROM danger_log").bind().all<{ sub_id: string; hazard: string; date: string }>()).results;
  const sent = new Set(log.map((x) => `${x.sub_id}|${x.hazard}|${x.date}`));
  let tries = 0;
  for (let i = 0; i < watched.length && tries < MAX_DANGER; i += CHUNK) {
    const part = watched.slice(i, i + CHUNK);
    const days = await d.danger(part);
    if (!days) {
      out.failed++;
      continue;
    }
    for (const [k, s] of part.entries()) {
      for (const h of hazards(days[k], s.crop_id, now)) {
        const fresh = h.dates.filter((x) => !sent.has(`${s.id}|${h.kind}|${x}`));
        // a day that was already mailed is not repeated
        const due = hazards(days[k].filter((x) => fresh.includes(x.date)), s.crop_id, now).find((x) => x.kind === h.kind);
        if (!due || tries >= MAX_DANGER) continue;
        tries++;
        if (await sendDanger(r, s, due, now)) out.dangers++;
        else out.failed++;
      }
    }
  }

  for (const s of subs.filter((x) => reportDue(x, now.getTime())).slice(0, MAX_REPORTS)) {
    if (await sendReport(r, s, now, d)) out.reports++;
    else out.failed++;
  }
  return out;
}

async function sendDanger(r: Ready, s: Sub, h: Hazard, now: Date): Promise<boolean> {
  const dates = JSON.stringify(h.dates);
  // only for a row that is still there: the visitor may have unsubscribed since the list was read
  const claim = await r.db
    .prepare("INSERT OR IGNORE INTO danger_log (sub_id, hazard, date) SELECT s.id, ?2, d.value FROM subs s, json_each(?3) d WHERE s.id = ?1")
    .bind(s.id, h.kind, dates)
    .run();
  if (claim.meta.changes === 0) return false;
  try {
    await r.sender.send(dangerMail(s, h, await linksFor(r, s.id)));
    return true;
  } catch (e) {
    await r.db.prepare("UPDATE subs SET danger_try = ?1 WHERE id = ?2").bind(Math.floor(now.getTime() / 1000), s.id).run();
    if (!(e instanceof MailError && e.permanent)) {
      await r.db.prepare("DELETE FROM danger_log WHERE sub_id = ?1 AND hazard = ?2 AND date IN (SELECT value FROM json_each(?3))").bind(s.id, h.kind, dates).run();
    }
    return false;
  }
}

async function sendReport(r: Ready, s: Sub, now: Date, d: RunDeps): Promise<boolean> {
  const sec = Math.floor(now.getTime() / 1000);
  // marked before the work, so a row that fails every time, or stops the run, goes to the back of the queue
  await r.db.prepare("UPDATE subs SET last_try = ?1 WHERE id = ?2").bind(sec, s.id).run();
  const feed = await d.feed({ lon: s.lon, lat: s.lat }, { now: () => now });
  const day = parcelDay(feed, s.crop_id, []);
  if (!day) return false; // no forecast, no report: the next run tries again
  const ndvi = await d.ndvi(s.lon, s.lat, now);
  // claimed only if the row is still there and no other run moved last_report
  const claim = await r.db.prepare("UPDATE subs SET last_report = ?1 WHERE id = ?2 AND last_report IS ?3").bind(sec, s.id, s.last_report).run();
  if (claim.meta.changes === 0) return false;
  try {
    await r.sender.send(reportMail(s, day, ndvi ?? undefined, await linksFor(r, s.id)));
    return true;
  } catch (e) {
    if (!(e instanceof MailError && e.permanent)) await r.db.prepare("UPDATE subs SET last_report = ?1 WHERE id = ?2").bind(s.last_report, s.id).run();
    return false;
  }
}

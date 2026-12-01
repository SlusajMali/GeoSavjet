// Where a mail goes: the local outbox table (default, nothing leaves the machine) or Brevo over REST.
import type { D1Like } from "../agent/server/limits";
import { isLocalHost } from "./core";

export interface Mail { to: string; subject: string; text: string; html: string; headers?: Record<string, string> }
export interface MailEnv {
  MAIL_DB?: D1Like;
  /** secret: signs the links in the mails and the abuse counters */
  MAIL_SECRET?: string;
  /** "outbox" (default, localhost only) or "brevo" */
  MAIL_MODE?: string;
  /** address of the site in mail links, for example https://geosavjet.pages.dev */
  MAIL_BASE_URL?: string;
  MAIL_FROM?: string;
  BREVO_API_KEY?: string;
  /** confirmation mails for the whole site per UTC day, default 100 */
  MAIL_DAILY_CAP?: string;
}
/** permanent: this mail will never be accepted, so it is not tried again at once. */
export class MailError extends Error {
  readonly permanent: boolean;
  constructor(message: string, permanent: boolean) {
    super(message);
    this.permanent = permanent;
  }
}
export interface Sender { readonly kind: "outbox" | "brevo"; send(m: Mail): Promise<void> }

export function outboxSender(db: D1Like, now: () => number = Date.now): Sender {
  return {
    kind: "outbox",
    async send(m) { await db.prepare("INSERT INTO outbox (at, mail) VALUES (?, ?)").bind(Math.floor(now() / 1000), JSON.stringify(m)).run(); },
  };
}

export function brevoSender(key: string, from: string, doFetch: typeof fetch = (...a) => fetch(...a)): Sender {
  return {
    kind: "brevo",
    async send(m) {
      const r = await doFetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender: { name: "GeoSavjet", email: from }, to: [{ email: m.to }], subject: m.subject, textContent: m.text, htmlContent: m.html, ...(m.headers ? { headers: m.headers } : {}) }),
        signal: AbortSignal.timeout(10_000),
      });
      await r.body?.cancel();
      if (!r.ok) throw new MailError(`Brevo HTTP ${r.status}`, r.status === 400); // no address in the error text
    },
  };
}

export interface Ready { db: D1Like; secret: string; base: string; sender: Sender }

/**
 * Everything needed to send, or null ("uskoro"). Localhost always ends in the outbox, and any other host needs the full Brevo
 * setup, so a missing key can never look like a sent mail. `origin` is the request origin; the Worker passes nothing.
 */
export function ready(env: MailEnv, origin: string | undefined = env.MAIL_BASE_URL): Ready | null {
  if (!env.MAIL_DB || !env.MAIL_SECRET || !origin || !URL.canParse(origin)) return null;
  const mode = env.MAIL_MODE || "outbox";
  const at = new URL(origin);
  if (isLocalHost(at.hostname)) {
    return mode === "outbox" ? { db: env.MAIL_DB, secret: env.MAIL_SECRET, base: at.origin, sender: outboxSender(env.MAIL_DB) } : null;
  }
  if (mode !== "brevo" || !env.BREVO_API_KEY || !env.MAIL_FROM || !env.MAIL_BASE_URL || !URL.canParse(env.MAIL_BASE_URL)) return null;
  const base = new URL(env.MAIL_BASE_URL);
  if (base.protocol !== "https:" || isLocalHost(base.hostname)) return null;
  return { db: env.MAIL_DB, secret: env.MAIL_SECRET, base: base.origin, sender: brevoSender(env.BREVO_API_KEY, env.MAIL_FROM) };
}

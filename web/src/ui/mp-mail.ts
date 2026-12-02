// E-mail notifications form on the Obavještenja page (approved mockup v2, design/previews/vol3/mail.html). One subscription is one
// saved parcel: POST /mail/subscribe with {email, consent, cropId, slug, lon, lat, name?, intervalDays, danger} (src/mail/handler.ts).
// The server answers {kind, message}; the message is shown as it is. Nothing about the address is kept in this browser.
import type { SavedParcel } from "../data/parcels";

export const MAIL_URL = "/mail/subscribe";
export type Interval = "3" | "7" | "14" | "30" | "own";
export interface FormState { mail: string; parcelId: string; iv: Interval; n: string; unit: "d" | "w"; danger: boolean; ok: boolean }
export interface SubscribeBody { email: string; consent: true; cropId: string; slug: string; lon: number; lat: number; name?: string; intervalDays: number; danger: boolean }
export type MailResult = { kind: string; message: string; ok: boolean };

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Shown when no answer from the mail server could be read (offline, or a local server without the mail function). */
export const NO_SERVER = "Server za mail ne odgovara, pa prijava nije poslata. Vaš unos je ostao, pokušajte ponovo kasnije.";

/** Days between reports, or NaN when the own value is not a whole number. */
export function intervalDays(v: Pick<FormState, "iv" | "n" | "unit">): number {
  if (v.iv !== "own") return Number(v.iv);
  const n = Number(v.n.trim());
  return Number.isInteger(n) ? n * (v.unit === "w" ? 7 : 1) : NaN;
}

/** "svaki dan", "svaka 3 dana", "svakih 7 dana", "svaki 21 dan", "jednom mjesečno". */
export function oftenText(v: Pick<FormState, "iv" | "n" | "unit">): string {
  if (v.iv === "30") return "jednom mjesečno";
  const d = intervalDays(v);
  if (d === 1) return "svaki dan";
  const t = d % 10, h = d % 100;
  return t === 1 && h !== 11 ? `svaki ${d} dan` : t >= 2 && t <= 4 && (h < 12 || h > 14) ? `svaka ${d} dana` : `svakih ${d} dana`;
}

/** Field errors in the form's words; an empty string means the field is fine. */
export function validate(v: FormState, parcels: Pick<SavedParcel, "id">[]): { e: string; n: string; p: string; c: string } {
  const d = intervalDays(v);
  return {
    e: MAIL.test(v.mail.trim()) ? "" : "Upišite cijelu adresu, na primjer ime@primjer.me.",
    n: Number.isInteger(d) && d >= 1 && d <= 90 ? "" : "Upišite cijeli broj, od 1 do 90 dana ili do 12 nedjelja.",
    p: parcels.some((p) => p.id === v.parcelId) ? "" : "Izaberite parcelu.",
    c: v.ok ? "" : "Bez pristanka ne smijemo sačuvati vaš e-mail.",
  };
}

/** The request body; `danger` is always sent. */
export function subscribeBody(v: FormState, p: SavedParcel): SubscribeBody {
  return {
    email: v.mail.trim(), consent: true, cropId: p.cropId, slug: p.slug, lon: p.lon, lat: p.lat,
    ...(p.name ? { name: p.name } : {}), intervalDays: intervalDays(v), danger: v.danger,
  };
}

/** Sends the subscription. Any answer the server gives is passed on with its own message; no readable answer is NO_SERVER. */
export async function subscribe(body: SubscribeBody, fetcher: typeof fetch = fetch): Promise<MailResult> {
  try {
    const r = await fetcher(MAIL_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json()) as { kind?: unknown; message?: unknown };
    if (typeof j.kind !== "string" || typeof j.message !== "string" || !j.message) return { kind: "down", message: NO_SERVER, ok: false };
    return { kind: j.kind, message: j.message, ok: j.kind === "sent" };
  } catch {
    return { kind: "down", message: NO_SERVER, ok: false };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface MailFormDeps {
  box: HTMLElement;
  parcels: SavedParcel[];
  /** "vinova loza, Podgorica" or the parcel's own name */
  label(p: SavedParcel): string;
  /** the popup with the server's answer; `retry` sends the same request again */
  result(r: MailResult, email: string, retry: () => Promise<MailResult>): void;
  send?: typeof subscribe;
}

export function mountMailForm(d: MailFormDeps): void {
  const send = d.send ?? subscribe;
  const box = d.box;
  if (!d.parcels.length) {
    box.innerHTML = `<p class="verdict">Prvo sačuvajte parcelu.</p><p class="fine" style="margin-top:8px">Obavještenja stižu za parcelu iz Moje parcele. Kad je sačuvate, ovdje upišete e-mail.</p><p class="acts" style="margin-top:18px"><a class="btn" href="/poljoprivreda.html#moja-parcela">Otvori Moju parcelu</a></p>`;
    return;
  }
  const v: FormState = { mail: "", parcelId: d.parcels[d.parcels.length - 1].id, iv: "3", n: "5", unit: "d", danger: true, ok: false };
  const iv = (k: Interval, t: string) => `<label><input type="radio" name="iv" value="${k}"${v.iv === k ? " checked" : ""}>${t}</label>`;
  const parcelField = d.parcels.length > 1
    ? `<fieldset class="f"><legend>Parcela</legend><div class="ivs pcs">${d.parcels.map((p) => `<label><input type="radio" name="pc" value="${esc(p.id)}"${p.id === v.parcelId ? " checked" : ""}>${esc(d.label(p))}</label>`).join("")}</div><p class="err" id="p-err"></p></fieldset>`
    : `<p class="fine">Parcela: <b>${esc(d.label(d.parcels[0]))}</b></p><p class="err" id="p-err" hidden></p>`;
  box.innerHTML = `<form novalidate>
    <div class="f"><label class="lb" for="e">E-mail</label><input class="fi" id="e" type="email" autocomplete="email" inputmode="email" placeholder="ime@primjer.me" aria-describedby="e-err"><p class="err" id="e-err"></p></div>
    ${parcelField}
    <fieldset class="f"><legend>Izvještaj stiže</legend><div class="ivs">${iv("3", "svaka 3 dana")}${iv("7", "svakih 7 dana")}${iv("14", "svakih 14 dana")}${iv("30", "jednom mjesečno")}${iv("own", "svoj razmak")}</div>
      <div class="own" id="own" hidden><label for="n">na svakih</label><input class="fi" id="n" type="number" min="1" max="90" value="${v.n}" inputmode="numeric" aria-describedby="n-err"><select class="fi" id="u" aria-label="Jedinica"><option value="d">dana</option><option value="w">nedjelja</option></select></div><p class="err" id="n-err"></p></fieldset>
    <label class="sw"><span><b>Opasnosti odmah</b><span class="fine">Mraz, jaka kiša, vrućina, olujni vjetar.</span></span><input type="checkbox" role="switch" id="dg" checked><span class="tr" aria-hidden="true"></span></label>
    <div class="f"><label class="ck"><input type="checkbox" id="c" aria-describedby="c-err"><span>Pristajem da GeoSavjet čuva moj e-mail i mjesto parcele samo za ova obavještenja. Odjaviti se mogu iz svakog maila. <a href="/privatnost.html">Privatnost</a></span></label><p class="err" id="c-err"></p></div>
    <div class="acts"><button class="btn" type="submit">Prijavi me</button><span class="fine">Prvo stiže mail za potvrdu.</span></div>
  </form>`;
  const f = box.querySelector("form")!;
  const q = <T extends HTMLElement = HTMLInputElement>(id: string) => f.querySelector<T>("#" + id)!;
  const radio = (name: string) => f.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value;
  const read = () => Object.assign(v, {
    mail: q("e").value, parcelId: radio("pc") ?? d.parcels[0].id, iv: (radio("iv") ?? "3") as Interval,
    n: q("n").value, unit: q<HTMLSelectElement>("u").value as "d" | "w", danger: q("dg").checked, ok: q("c").checked,
  });
  f.addEventListener("input", () => { read(); q("own").hidden = v.iv !== "own"; });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    read();
    const bad = validate(v, d.parcels);
    const field: Record<keyof typeof bad, string> = { e: "e", n: "n", p: "p", c: "c" };
    for (const k of Object.keys(bad) as (keyof typeof bad)[]) {
      const err = f.querySelector<HTMLElement>(`#${k}-err`);
      if (err) err.textContent = bad[k];
      const input = k === "p" ? null : q(field[k]);
      input?.setAttribute("aria-invalid", String(!!bad[k]));
    }
    const first = (Object.keys(bad) as (keyof typeof bad)[]).find((k) => bad[k]);
    if (first) {
      (first === "p" ? f.querySelector<HTMLInputElement>("input[name=pc]") : q(field[first]))?.focus();
      return;
    }
    const parcel = d.parcels.find((p) => p.id === v.parcelId)!;
    const body = subscribeBody(v, parcel);
    const b = f.querySelector<HTMLButtonElement>("[type=submit]")!;
    b.disabled = true;
    b.textContent = "Šaljem";
    const r = await send(body);
    b.disabled = false;
    b.textContent = "Prijavi me";
    d.result(r, body.email, () => send(body));
  });
}

// Obavještenja: the latest alerts of the parcels saved in this browser (src/pwa/inbox.ts, computed here on open), the e-mail
// form (ui/mp-mail.ts) and how to install the app. Approved mockup v2: design/previews/vol3/mail.html.
import "../site/obavjestenja.css";
import { initShell } from "../site/shell";
import { browserStorage } from "../agent/history";
import { parcelStore, type SavedParcel } from "../data/parcels";
import { browserSource, loadIndex } from "../data/suitability";
import { readInbox, refreshInbox, type InboxAlert, type InboxItem } from "../pwa/inbox";
import { fetchDanger, HORIZON_DAYS } from "../mail/danger";
import { dayName } from "../explain/report";
import { kakoZnamo } from "../ui/kakoznamo";
import { mountMailForm, type MailResult } from "../ui/mp-mail";
import geoRaw from "../site/geo-sat.svg?raw";

initShell({ active: "obavjestenja", locked: true, starfield: false, cue: false });

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const n0 = (x: number) => String(Math.round(x)).replace("-", "−");
const join = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} i ${a[a.length - 1]}`);

const storage = browserStorage();
const parcels = parcelStore(storage).list();

// ---- line symbols in one hand: 48 px, 2 px stroke, round ends, each standing on the same field line (mockup v2)
const G = '<path class="gr" d="M3 43h42"/>';
const SYM = {
  wind: G + '<path d="M5 15h21a5 5 0 1 0-5-5M5 23h29a5 5 0 1 1-5 5M5 31h13"/><path d="M40 43V20M36 24h8"/>',
  rain: G + '<path d="M14 27a8 8 0 0 1 .8-16A10 10 0 0 1 34 12.5 7.3 7.3 0 0 1 33 27z"/><path d="M17 32l-2 5M25 32l-2 5M33 32l-2 5"/>',
  frost: G + '<path d="M24 7v26M12.7 13.5l22.6 13M12.7 26.5l22.6-13M20 9.5l4 3 4-3M20 30.5l4-3 4 3"/>',
  heat: '<path class="gr" d="M3 33h42"/><path d="M13 33a11 11 0 0 1 22 0M24 16v-6M12.5 21.5l-4-4M35.5 21.5l4-4"/><path class="gr" d="M14 43l5-7M24 43v-7M34 43l-5-7"/>',
  calm: '<path class="gr" d="M3 36c6-3 12-3 18 0s12 3 18 0c2-1 4-1.5 6-1M3 43c6-3 12-3 18 0s12 3 18 0c2-1 4-1.5 6-1"/><path d="M24 31V15M24 22c-5.5 0-8.5-3-8.5-8.5 5.5 0 8.5 3 8.5 8.5zM24 18.5c4.5 0 7.5-2.5 7.5-7-4.5 0-7.5 2.5-7.5 7z"/>',
};
/** the advice goes first and large; for frost the first line is the advice and the second the advisor note */
const order = (a: InboxAlert): [string, string] => (a.kind === "frost" ? [a.lines[0], a.lines[1]] : [a.lines[1], a.lines[0]]);
const extreme = (a: InboxAlert): [string, string] => ({
  frost: ["Najhladnije", `${n0(a.extreme)} <small>°C</small>`],
  heat: ["Najtoplije", `${n0(a.extreme)} <small>°C</small>`],
  rain: ["Kiša", `do ${n0(a.extreme)} <small>mm za dan</small>`],
  wind: ["Udari vjetra", `do ${n0(a.extreme)} <small>km/h</small>`],
} as Record<InboxAlert["kind"], [string, string]>)[a.kind];

type Row = { k: "dg" | "ok"; html: string; first: string };
let label = (p: SavedParcel) => p.name ?? p.cropId;
let filter: "all" | "dg" | "ok" = "all", all = false;
let rows: Row[] = [];
const SHOWN = 5;

function toRows(items: InboxItem[]): Row[] {
  const byId = new Map(parcels.map((p) => [p.id, p]));
  const out: Row[] = [];
  for (const item of items) {
    const p = byId.get(item.parcelId);
    if (!p) continue;
    const name = esc(label(p));
    for (const a of item.alerts) {
      const [act, why] = order(a);
      const [dt, dd] = extreme(a);
      out.push({ k: "dg", first: a.dates[0], html: `<li class="al k-dg">
        <svg class="sym" viewBox="0 0 48 48" aria-hidden="true">${SYM[a.kind]}</svg>
        <div><p class="al-meta"><span class="kind">Opasnost</span><span>${name}</span></p>
          <p class="al-do">${esc(act)}</p><p class="al-why">${esc(why)}</p><p class="by">${esc(cap(join(a.dates.map(dayName))))}</p></div>
        <dl><div><dt>${dt}</dt><dd>${dd}</dd></div><div><dt>Dana s opasnošću</dt><dd>${a.dates.length}</dd></div></dl></li>` });
    }
    if (!item.alerts.length) {
      out.push({ k: "ok", first: "9999", html: `<li class="al k-ok">
        <svg class="sym" viewBox="0 0 48 48" aria-hidden="true">${SYM.calm}</svg>
        <div><p class="al-meta"><span class="kind">Mirno</span><span>${name}</span></p>
          <p class="al-do">Nema opasnosti ni danas ni ${HORIZON_DAYS === 3 ? "naredna dva dana" : `narednih ${HORIZON_DAYS - 1} dana`}.</p>
          <p class="al-why">Prognoza ne pokazuje mraz, jaku kišu, vrućinu ni olujni vjetar.</p></div></li>` });
    }
  }
  return out.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
}

function paint(note?: string): void {
  const flt = $("flt"), older = $("older"), list = $("inbox");
  if (!parcels.length) {
    flt.hidden = older.hidden = true;
    list.innerHTML = `<li class="empty">Ovdje stižu upozorenja za vaše sačuvane parcele: mraz, jaka kiša, vrućina i olujni vjetar. Sačuvajte parcelu u Mojoj parceli i GeoSavjet će je provjeriti svaki put kad otvorite ovu stranicu.<br><a class="btn" href="/poljoprivreda.html#moja-parcela">Otvori Moju parcelu</a></li>`;
    return;
  }
  flt.hidden = rows.length < 2;
  const shown = rows.filter((r) => filter === "all" || r.k === filter);
  list.innerHTML = (all ? shown : shown.slice(0, SHOWN)).map((r) => r.html).join("")
    || `<li class="empty">${note ?? (filter === "dg" ? "Nema opasnosti za vaše parcele." : "Nijedna parcela trenutno nije mirna.")}</li>`;
  older.hidden = all || shown.length <= SHOWN;
}

function when(items: InboxItem[], failed = false): void {
  const t = items.map((i) => Date.parse(i.checkedAt)).filter(Number.isFinite);
  const at = t.length ? new Date(Math.max(...t)).toLocaleTimeString("sr-Latn-ME", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Podgorica" }) : "";
  const box = $("in-when");
  if (!failed) { box.textContent = at ? `osvježeno u ${at}` : ""; return; }
  // no silent substitute: say that the forecast did not answer, show when the alerts below were last checked, offer a retry
  box.innerHTML = `Prognoza nije odgovorila${at ? `, ovo je provjera iz ${at}` : ""}. <button type="button" class="txt" id="in-retry">Pokušaj ponovo</button>`;
  $("in-retry").addEventListener("click", () => void check());
}

$("flt").addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-f]");
  if (!b) return;
  filter = b.dataset.f as typeof filter;
  $("flt").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  paint();
});
$("older").addEventListener("click", () => { all = true; paint(); });
$("ob-kz").append(kakoZnamo("obavjestenja"));

// ---- the header line names the parcels
function headLine(): void {
  const names = parcels.map((p) => label(p));
  $("ob-line").textContent = !names.length ? "Još nemate sačuvanu parcelu."
    : names.length === 1 ? `Za parcelu ${names[0]}` : names.length <= 3 ? `Za vaše parcele: ${join(names)}` : `Za vaših ${names.length} parcela`;
}

// ---- result popup with GEO (happy when the mail went out, sad otherwise)
const ORBIT = {
  sent: '<ellipse class="o" cx="50%" cy="58%" rx="44%" ry="28%"/><g transform="translate(410 46)"><rect class="ft tk" x="-20" y="-14" width="40" height="28" rx="4"/><path class="tk" d="M-18 -11l18 13 18-13"/></g>',
  err: '<path class="o" d="M30 150 C 90 40, 190 30, 230 40"/><path class="o" d="M290 40 C 340 30, 430 50, 480 150"/><g transform="translate(410 46)"><circle class="ft tk" r="19"/><path class="tk" d="M0 -9v10M0 8v.5"/></g>',
};
let popN = 0;
const geo = (mood: "happy" | "sad") => {
  const n = ++popN;
  return geoRaw.replace('class="geo is-idle sec-agri"', `class="geo sec-agri ${mood}" aria-hidden="true" focusable="false"`)
    .replace(/ role="button"/, "").replace(/ tabindex="0"/, "").replace(/ aria-label="[^"]*"/, "")
    .replace(/geo-body-clip/g, `geo-body-clip-pop${n}`);
};
function popup(r: MailResult, email: string, retry: () => Promise<MailResult>): void {
  const d = $("pop") as HTMLDialogElement;
  d.classList.toggle("bad", !r.ok);
  $("stage").innerHTML = `<svg class="orbit" viewBox="0 0 520 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${r.ok ? ORBIT.sent : ORBIT.err}</svg>${geo(r.ok ? "happy" : "sad")}`;
  $("pop-b").innerHTML = r.ok
    ? `<h2 id="pop-h">Provjerite poštu</h2><p>${esc(r.message)}</p><p class="fine">Adresa: <b style="overflow-wrap:anywhere">${esc(email)}</b></p><div class="acts"><button class="btn" type="button" data-x>U redu</button><button class="txt" type="button" id="again">Pošalji ponovo</button></div><p class="fine" id="again-m" role="status"></p>`
    : `<h2 id="pop-h">Prijava nije prošla</h2><p>${esc(r.message)}</p><div class="acts"><button class="btn" type="button" id="retry">Pokušaj ponovo</button><button class="txt" type="button" data-x>Zatvori</button></div>`;
  d.querySelectorAll<HTMLElement>("[data-x]").forEach((b) => (b.onclick = () => d.close()));
  const again = d.querySelector<HTMLButtonElement>("#again");
  if (again) again.onclick = async () => {
    again.disabled = true;
    const r2 = await retry();
    $("again-m").textContent = r2.message;
  };
  const re = d.querySelector<HTMLButtonElement>("#retry");
  if (re) re.onclick = async () => {
    re.disabled = true;
    re.textContent = "Šaljem";
    popup(await retry(), email, retry);
  };
  if (!d.open) d.showModal();
  d.querySelector<HTMLElement>(".btn")?.focus();
}
$("pop").addEventListener("click", (e) => { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); });

// ---- install the app: Chrome offers its own prompt; elsewhere the steps say how
type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: InstallPrompt | null = null;
if (matchMedia("(display-mode: standalone)").matches) $("inst-m").textContent = "Aplikacija je već na početnom ekranu ovog uređaja.";
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e as InstallPrompt;
  $("inst-row").hidden = false;
  $("inst-m").textContent = "Na iPhoneu pratite korake.";
});
$("inst").addEventListener("click", async () => {
  if (!deferred) return;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  $("inst-row").hidden = true;
  $("inst-m").textContent = outcome === "accepted" ? "GeoSavjet je dodat na početni ekran." : "Instalaciju ste preskočili. Dugme se vraća kad je pregledač ponovo ponudi.";
});
addEventListener("appinstalled", () => { $("inst-row").hidden = true; $("inst-m").textContent = "GeoSavjet je dodat na početni ekran."; });

// ---- the page nav marks the part in view
const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".ob-nav a"));
const mark = (id: string) => links.forEach((l) => (l.getAttribute("href") === "#" + id ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current")));
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && mark(e.target.id)), { rootMargin: "-45% 0px -50% 0px" });
["najnovije", "email", "aplikacija"].forEach((id) => io.observe($(id)));

// ---- still stars, as in Moja parcela
const sky = $("ob-sky") as HTMLCanvasElement;
new ResizeObserver(() => {
  const w = sky.clientWidth, hgt = sky.clientHeight, g = sky.getContext("2d");
  if (!g) return;
  sky.width = w; sky.height = hgt;
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (w * hgt) / 16000; i++) { g.fillStyle = `rgba(232,238,243,${0.12 + r() * 0.3})`; g.fillRect(r() * w, r() * hgt, 1.2, 1.2); }
}).observe(sky);

// ---- start: names first (crop and municipality labels), stored alerts at once, then a fresh check of the forecast
async function start(): Promise<void> {
  try {
    const index = await loadIndex(browserSource());
    const crop = (id: string) => index.crops.find((c) => c.id === id)?.label ?? id;
    const muni = (slug: string) => index.municipalities.find((m) => m.slug === slug)?.name ?? slug;
    label = (p) => (p.name ? p.name : `${crop(p.cropId).toLowerCase()}, ${muni(p.slug)}`);
  } catch {
    // names stay the parcel's own or its crop id; the alerts still show
  }
  headLine();
  mountMailForm({ box: $("box"), parcels, label, result: popup });
  const stored = readInbox(storage, parcels);
  rows = toRows(stored);
  when(stored);
  paint(stored.length ? undefined : "Provjeravam prognozu za vaše parcele.");
  if (parcels.length) await check();
}

/** Asks the forecast again for every saved parcel; a parcel without an answer keeps its last check and the line says so. */
async function check(): Promise<void> {
  let failed = false;
  const danger: typeof fetchDanger = async (pts) => { const r = await fetchDanger(pts).catch(() => null); if (!r) failed = true; return r; };
  const fresh = await refreshInbox(parcels, storage, { danger }).catch(() => { failed = true; return readInbox(storage, parcels); });
  rows = toRows(fresh);
  when(fresh, failed);
  paint(fresh.length ? undefined : "Prognoza nije odgovorila, pa upozorenja za vaše parcele sada ne znamo.");
}
void start();

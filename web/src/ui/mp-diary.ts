// Moja parcela step "Dnevnik": quick-add form on the left, dated timeline on the right. Records what the farmer did, never advises.
// Storage and rules live in data/diary.ts; this file renders and keeps the form state (kept across rerenders of the same parcel).
import { exportName, KINDS, withIrrigations, type AmountUnit, type DiaryEntry, type DiaryInput, type WorkKind, type diaryStore } from "../data/diary";
import type { SavedParcel } from "../data/parcels";
import { STORAGE_BLOCKED_MP } from "../explain/parcel";
import { h } from "./dom";
import { kakoZnamo } from "./kakoznamo";
import "./mp-diary.css";

export interface DiaryCtx { parcel: SavedParcel; diary: ReturnType<typeof diaryStore>; today: string; label: string; changed(): void }
type Filter = WorkKind | "sve";

const WEEKDAY = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
const MONTH = ["januar", "februar", "mart", "april", "maj", "juni", "juli", "august", "septembar", "oktobar", "novembar", "decembar"];
const UNIT: Record<WorkKind, AmountUnit> = { prskanje: "l", navodnjavanje: "mm", "đubrenje": "kg", obrada: "h", berba: "kg" };
const UNITS: AmountUnit[] = ["l", "kg", "mm", "h"];
const WITH_PRODUCT = new Set<WorkKind>(["prskanje", "đubrenje"]);

export const shortDay = (iso: string) => `${WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]}, ${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}.`;
const dec = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");

/** Entries (already newest first) cut to one kind and grouped by month; months with nothing left are dropped. */
export function groupByMonth(entries: DiaryEntry[], filter: Filter): { title: string; entries: DiaryEntry[] }[] {
  const out: { title: string; entries: DiaryEntry[] }[] = [];
  for (const e of entries) {
    if (filter !== "sve" && e.kind !== filter) continue;
    const title = `${MONTH[Number(e.date.slice(5, 7)) - 1]} ${e.date.slice(0, 4)}`;
    const last = out[out.length - 1];
    if (last?.title === title) last.entries.push(e);
    else out.push({ title, entries: [e] });
  }
  return out;
}

interface State { parcelId: string; panel: HTMLElement; setCtx(c: DiaryCtx): void }
const states = new WeakMap<HTMLElement, State>();

export function disposeDiary(host: HTMLElement): void { states.delete(host); }

const tabs = <T extends string>(items: readonly T[], name: string, on: (v: T) => void) => {
  const btns = items.map((v) => {
    const b = h("button", { class: "mpd-tab", attrs: { type: "button", "aria-pressed": "false" }, text: v });
    b.addEventListener("click", () => on(v));
    return b;
  });
  const set = (cur: T) => btns.forEach((b, i) => b.setAttribute("aria-pressed", String(items[i] === cur)));
  return { el: h("div", { class: "mpd-tabs", attrs: { role: "group", "aria-label": name } }, ...btns), set };
};

function build(first: DiaryCtx): State {
  let ctx = first;
  let filter: Filter = "sve";
  let kind: WorkKind = "prskanje";
  let editing: DiaryEntry | null = null;

  const field = (label: string, control: HTMLElement) => h("label", { class: "mpd-field" }, h("span", { class: "mpd-lb", text: label }), control);
  const date = h("input", { class: "mpd-in", attrs: { type: "date", required: "" } });
  const amount = h("input", { class: "mpd-in", attrs: { type: "number", min: "0", step: "any", inputmode: "decimal" } });
  const unit = h("select", { class: "mpd-in mpd-unit", attrs: { "aria-label": "Jedinica" } }, ...UNITS.map((u) => h("option", { text: u, attrs: { value: u } })));
  const note = h("textarea", { class: "mpd-in", attrs: { maxlength: "500", rows: "3" } });
  const product = h("input", { class: "mpd-in", attrs: { type: "text", maxlength: "100" } });
  const productField = field("Naziv preparata, vaš unos", product);
  const kindTabs = tabs(KINDS, "Vrsta rada", (k) => { kind = k; unit.value = UNIT[k]; paintForm(); });
  const msg = h("p", { class: "mpd-msg", attrs: { role: "status", "aria-live": "polite" } });
  const submit = h("button", { class: "btn mpd-submit", attrs: { type: "submit" }, text: "Upiši u dnevnik" });
  const clear = h("button", { class: "mp-link", attrs: { type: "button" }, text: "Očisti" });
  const heading = h("h3", { class: "mp-h", text: "Novi unos" });
  const form = h("form", { class: "mpd-form", attrs: { novalidate: "" } },
    h("div", { class: "mpd-field" }, h("span", { class: "mpd-lb", text: "Šta ste uradili" }), kindTabs.el),
    h("div", { class: "mpd-two" }, field("Datum", date), field("Količina", h("span", { class: "mpd-amt" }, amount, unit))),
    field("Napomena, najviše 500 znakova", note), productField,
    h("p", { class: "mp-fine", text: "Upisujete ono što ste uradili. GeoSavjet ne preporučuje preparate ni doze." }),
    h("p", { class: "mpd-acts" }, submit, clear), msg);

  function paintForm() {
    kindTabs.set(kind);
    productField.hidden = !WITH_PRODUCT.has(kind);
    submit.textContent = editing ? "Sačuvaj izmjenu" : "Upiši u dnevnik";
    clear.textContent = editing ? "Odustani" : "Očisti";
    heading.textContent = editing ? "Izmjena unosa" : "Novi unos";
  }
  function reset() {
    editing = null; kind = "prskanje";
    date.value = ctx.today; date.max = ctx.today; amount.value = ""; unit.value = UNIT[kind]; note.value = ""; product.value = ""; msg.textContent = "";
    paintForm();
  }
  clear.addEventListener("click", reset);
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const raw = amount.value.trim(), v = raw === "" ? null : Number(raw.replace(",", "."));
    if (!date.value || date.value > ctx.today) { msg.textContent = "Upišite datum koji nije u budućnosti."; return; }
    if (v !== null && !(v > 0)) { msg.textContent = "Količina mora biti veća od nule."; return; }
    const input: DiaryInput = { date: date.value, kind, note: note.value, product: WITH_PRODUCT.has(kind) ? product.value : "" };
    if (v !== null) input.amount = { value: v, unit: unit.value as AmountUnit };
    if (kind === "berba" && v !== null && unit.value === "kg") input.yieldKg = v;
    const saved = editing ? ctx.diary.update(ctx.parcel.id, editing.id, input) : ctx.diary.add(ctx.parcel.id, input);
    if (!saved) { msg.textContent = ctx.diary.available() ? "Unos nije sačuvan, dnevnik je pun ili je unos neispravan." : STORAGE_BLOCKED_MP; return; }
    const was = editing;
    reset();
    msg.textContent = was ? "Izmjena je sačuvana." : "Upisano.";
    ctx.changed();
  });

  // ---- right column
  const count = h("p", { class: "mp-fine mpd-count" });
  const filterTabs = tabs(["sve", ...KINDS] as Filter[], "Prikaži vrstu rada", (f) => { filter = f; paintList(); });
  const timeline = h("div", { class: "mpd-tl" });
  const listMsg = h("p", { class: "mp-fine", attrs: { role: "status", "aria-live": "polite" } });
  const warn = h("p", { class: "mp-fine mpd-warn" });
  const file = h("input", { attrs: { type: "file", accept: ".json,application/json", hidden: "" } });
  const dl = h("button", { class: "btn ghost mpd-io", attrs: { type: "button" }, text: "Preuzmi dnevnik" });
  const ul = h("button", { class: "btn ghost mpd-io alt", attrs: { type: "button" }, text: "Učitaj dnevnik" });
  dl.addEventListener("click", () => {
    const p = ctx.parcel;
    const url = URL.createObjectURL(new Blob([ctx.diary.exportJson({ id: p.id, name: p.name, cropId: p.cropId, slug: p.slug })], { type: "application/json" }));
    const a = h("a", { attrs: { href: url, download: exportName(p, ctx.today) } });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  ul.addEventListener("click", () => file.click());
  const IMPORT_ERRORS = { format: "Datoteka nije ispravan JSON.", schema: "Datoteka nije izvoz GeoSavjet dnevnika.", size: "Datoteka je prevelika ili bi dnevnik prešao 2000 unosa.", storage: STORAGE_BLOCKED_MP } as const;
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    const r = f.size > 4_000_000 ? { error: "size" as const } : ctx.diary.importJson(ctx.parcel.id, await f.text());
    if ("error" in r) { listMsg.textContent = IMPORT_ERRORS[r.error]; return; }
    listMsg.textContent = `Učitano: ${r.added} novih, ${r.updated} ažuriranih${r.skipped ? `, ${r.skipped} preskočenih` : ""}.`;
    ctx.changed();
  });

  function row(e: DiaryEntry): HTMLElement {
    const own = !e.id.startsWith("zalio:");
    const amt = e.amount ? ` ${dec(e.amount.value)} ${e.amount.unit}` : "";
    const body = h("div", { class: "mpd-body" },
      h("p", { class: "mpd-what" }, h("span", { class: `mpd-kind k-${KINDS.indexOf(e.kind)}`, text: e.kind }), amt));
    if (e.product) body.append(h("p", { class: "mpd-line", text: `Preparat: ${e.product}` }));
    if (e.note) body.append(h("p", { class: "mpd-line mpd-note", text: e.note }));
    if (!own) body.append(h("p", { class: "mpd-line mpd-note", text: "Upisano preko Zalio sam, mijenja se na stranici Danas." }));
    const acts = h("p", { class: "mpd-row-acts" });
    if (own) {
      const edit = h("button", { class: "mp-link", attrs: { type: "button", "aria-label": `Uredi unos, ${shortDay(e.date)}, ${e.kind}` }, text: "Uredi" });
      edit.addEventListener("click", () => {
        editing = e; kind = e.kind; date.value = e.date; amount.value = e.amount ? String(e.amount.value) : ""; unit.value = e.amount?.unit ?? UNIT[e.kind];
        note.value = e.note ?? ""; product.value = e.product ?? ""; msg.textContent = ""; paintForm();
        form.scrollIntoView({ block: "center", behavior: "smooth" });
        date.focus({ preventScroll: true });
      });
      const del = h("button", { class: "mp-link", attrs: { type: "button", "aria-label": `Obriši unos, ${shortDay(e.date)}, ${e.kind}` }, text: "Obriši" });
      let armed = 0;
      del.addEventListener("click", () => {
        if (armed) {
          clearTimeout(armed);
          if (ctx.diary.remove(ctx.parcel.id, e.id)) { if (editing?.id === e.id) reset(); ctx.changed(); } else listMsg.textContent = STORAGE_BLOCKED_MP;
          return;
        }
        del.textContent = "Sigurno? Obriši";
        armed = window.setTimeout(() => { armed = 0; del.textContent = "Obriši"; }, 4000);
      });
      acts.append(edit, del);
    }
    return h("li", { class: "mpd-item" }, h("p", { class: "mpd-day", text: shortDay(e.date) }), body, acts);
  }

  function paintList() {
    const all = withIrrigations(ctx.parcel.id, ctx.diary.list(ctx.parcel.id), ctx.parcel.irrigations);
    filterTabs.set(filter);
    count.textContent = `${all.length} ${all.length % 10 === 1 && all.length % 100 !== 11 ? "unos" : "unosa"} · ${ctx.label}`;
    const groups = groupByMonth(all, filter);
    timeline.replaceChildren(...(groups.length
      ? groups.map((g) => h("section", { class: "mpd-month" }, h("h4", { class: "mpd-mh", text: g.title }), h("ul", { class: "mpd-list" }, ...g.entries.map(row))))
      : [h("p", { class: "mp-fine", text: all.length ? "Nema unosa te vrste." : "Dnevnik je prazan. Upišite prvi rad s lijeve strane." })]));
    const ok = ctx.diary.available();
    warn.textContent = ok ? "" : "Ovaj pregledač ne dozvoljava pamćenje, pa se unosi neće sačuvati.";
    submit.disabled = !ok;
  }

  const left = h("div", { class: "mpd-col mpd-left" }, heading, form);
  const right = h("div", { class: "mpd-col mpd-right" },
    h("div", { class: "mpd-top" }, h("h3", { class: "mp-h", attrs: { id: "h-mp-dnevnik" }, text: "Dnevnik radova" }), count),
    filterTabs.el, timeline, warn,
    h("p", { class: "mp-fine mpd-priv", text: "Dnevnik se čuva samo u ovom pregledaču. Ne šaljemo ga nama ni nikome drugom. Ako obrišete podatke pregledača, dnevnik nestaje, zato ga povremeno preuzmite." }),
    h("p", { class: "mpd-ios" }, dl, ul), file, listMsg, kakoZnamo("mp-dnevnik"));
  const panel = h("div", { class: "mp-glass mpd" }, left, right);
  reset();
  paintList();
  return { parcelId: first.parcel.id, panel, setCtx: (c) => { ctx = c; paintList(); } };
}

/** Draws the Dnevnik step. The same parcel keeps its panel (and the half-typed form) across rerenders; only the list is repainted. */
export function renderDiary(host: HTMLElement, ctx: DiaryCtx): void {
  let st = states.get(host);
  if (!st || st.parcelId !== ctx.parcel.id) { st = build(ctx); states.set(host, st); } else st.setCtx(ctx);
  host.removeAttribute("aria-busy");
  if (host.firstChild !== st.panel) host.replaceChildren(st.panel);
}

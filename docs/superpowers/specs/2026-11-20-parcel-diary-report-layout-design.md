# Parcel segment: Dnevnik radova, Dnevni izvještaj, layout (design, 2026-11-20)

## What exists now (read from the code)

- `web/src/ui/parcel.ts`: ONE parcel per browser, `localStorage["gs:parcela"] = { cropId, slug, lon, lat }`. No id, no name, nothing on a server.
- GEO (`web/src/agent`, `web/functions/geo`): Pages Function, Gemini behind a server secret, D1 holds quota counters and an answer archive of the masked question only. `cleanContext` keeps only `crop, municipality, score, factors`, drops any context over 3000 characters.

## Module 1: Dnevnik radova

One entry = one thing the farmer did on the parcel.

```ts
type WorkKind = "prskanje" | "navodnjavanje" | "đubrenje" | "obrada" | "berba";
interface DiaryEntry {
  id: string;            // crypto.randomUUID()
  parcelId: string;
  date: string;          // ISO day, default today
  kind: WorkKind;
  note?: string;         // free text, max 500 characters
  product?: string;      // his own record, never suggested
  amount?: { value: number; unit: "l" | "kg" | "mm" | "h" };
  areaShare?: number;    // 0..1
  yieldKg?: number;      // berba only
  createdAt: string; updatedAt: string;
}
```

Rules:
- The app records, it never advises. No product list, no suggested dose, no "next spraying in N days". The form says: "Upisujete ono što ste uradili. GeoSavjet ne preporučuje preparate ni doze."
- Parcels get an id: `SavedParcel` gains `id` and an optional `name`; the existing record is migrated once (new uuid, same fields).

Storage now: `localStorage["gs:dnevnik:v1:<parcelId>"]`, an array, newest first, cap 2000 entries. Reads and writes in try/catch; in a private window a line says the diary will not be kept. Export: "Preuzmi dnevnik" saves `geosavjet-dnevnik-<name>-<date>.json` with `{ schema: 1, parcel, entries }`. Import validates, shows the count of new entries, merges by `id` (newer `updatedAt` wins), never deletes.

Storage later (Supabase, with login): tables `parcels` and `diary_entries` with `user_id`, Row Level Security `user_id = auth.uid()`, EU region. On first login the browser offers "Prenesi dnevnik na nalog" (same JSON as the export). Deleting the account deletes both tables' rows.

Privacy note (shown under the form, Bosnian in the app): "Dnevnik se čuva samo u ovom pregledaču. Ne šaljemo ga nama ni nikome drugom. Ako obrišete podatke pregledača, dnevnik nestaje, zato ga povremeno preuzmite." Location plus diary is personal data under Montenegrin law, so nothing leaves the browser by default.

## Module 2: Dnevni izvještaj

Template text from data already on the page. Label: "Šablonski tekst iz prognoze, satelita i vašeg dnevnika". Never called AI.

Fixed order; a part with no data shows one honest line instead:
1. Naslov: parcel name and date.
2. Vrijeme danas i sutra: min/max, rain mm, wind (forecast module). Label "Prognoza · Open-Meteo".
3. Upozorenja: frost/heat lines from `alertLine`, or `calmLine`.
4. Navodnjavanje: the water-balance line from the irrigation module plus the last `navodnjavanje` entry.
5. Satelit: last clear scene date and NDVI reading from `ndviLines`; if older than 15 days, say so.
6. Dnevnik: the last 3 entries as "datum, vrsta" (no notes, no products).
7. Šta izvještaj ne vidi: one fixed line (bolesti, štetočine, stanje tla na licu mjesta).

Interface, in `web/src/explain/report.ts`:

```ts
interface ParcelReportInput {
  parcel: { name?: string; cropId: string; municipality: string };   // no coordinates
  today: string;
  forecast?: DailyForecast[];   // from the forecast module
  alerts: WeatherAlert[];
  irrigation?: IrrigationStatus;
  ndvi?: { last?: NdviPoint; split?: YearSplit };
  diary: Pick<DiaryEntry, "date" | "kind" | "amount">[];
}
interface ReportPart { key: string; title: string; lines: string[]; source: string; label: "stvarni podaci" | "prognoza" | "procjena" }
interface ParcelReport { parts: ReportPart[]; generatedBy: "template" | "model"; cannotSee: string[] }
interface ParcelReporter { report(i: ParcelReportInput): Promise<ParcelReport> }
export const templateReporter: ParcelReporter;
```

The UI renders only `ParcelReport`. A later Claude API + RAG reporter (server side) implements the same interface, cites sources per part and is labelled by `generatedBy: "model"`.

## Option: GEO reads the parcel

Off by default; a checkbox per question next to the GEO input: "Pošalji GEO-u stanje parcele uz ovo pitanje".

When ticked, the request carries a new context key `parcel`:
`{ crop, municipality, report: ParcelReport.parts (text only), diary: last 10 entries as date + kind + amount }`.

What leaves the browser and to whom: this summary plus the question go to our Cloudflare Pages Function and from there to Google (Gemini API), only for that one answer. Never sent: coordinates, parcel name, diary notes, product names. Server changes needed: add `parcel` to `KNOWN_CONTEXT`, raise the 3000-character cap only for this key or trim the payload to fit, make `exactCacheText` return null whenever `parcel` is present (never archived, never shared), and keep the existing dose/price guard on the answer.

## Layout: "Moja parcela" inside Pametna poljoprivreda

One full-width world below the result map, night background, no cards: thin low-opacity blue rules between parts, cantaloupe small-caps headings, high-contrast light text.

Desktop (1280+):

```
┌───────────────────────────────────────────────────────────────┐
│ Moja parcela · Vinova loza, Podgorica          [Promijeni] [GEO]│
│ DNEVNI IZVJEŠTAJ  (reading column, 64ch, left)  │  map of parcel│
│ 7 short paragraphs, source under each           │  NDVI, pin    │
├─────────────────────────────────────────────────┴───────────────┤
│ SATELIT                  │ PROGNOZA I RADAR                      │
│ NDVI chart, 12 mj.       │ 7-day strip as a table row, radar loop│
├──────────────────────────┴──────────────────────────────────────┤
│ UPOZORENJA I NAVODNJAVANJE: one line per alert, water balance  │
├─────────────────────────────────────────────────────────────────┤
│ DNEVNIK RADOVA   [+ Novi unos]  filter: vrsta   [Preuzmi][Uvezi]│
│ table: datum | vrsta | šta | količina   (rows, hairline dividers)│
└─────────────────────────────────────────────────────────────────┘
```

Phone (360 to 430, 16 px gutters): one column. A text sub-nav under the title, underlined active item, sticky while the segment is in view: "Izvještaj · Satelit · Prognoza · Upozorenja · Dnevnik". Order: izvještaj, small map (16:9), satelit, prognoza (7 days as a horizontal scroll row), upozorenja, dnevnik as a list (date and kind on one line, details below). "+ Novi unos" is a full-width button at the top of the diary; the form opens as a bottom sheet with a native date input.

Palette #02070A / #0297DE / #FC734D only; no bento, glass, shadows, lucide icons or skeleton loaders (a plain "Učitavam prognozu" line instead); square corners. The look needs owner approval before UI code.

## Open questions for the owner

1. Several parcels per browser now, or one until login exists?
2. GEO parcel option: build it now, or after the template report is checked?
3. Keep diary `product` and `amount`, or only kind, date, note?

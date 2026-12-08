# Moja parcela redesign A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The live Moja parcela section follows Pencil direction A: one "Granica parcele" strip on top, then Danas, Narednih 7 dana and Sezona as three stacked glass sections, everything else folded behind "Više"; 4 panels instead of 9.

**Architecture:** Layout change only. analysis/ and explain/ stay as they are. The live parcel map (MapLibre, season cells, season switch, legend, info button) keeps its look and is one DOM element that moves: it sits in the Sezona section when the parcel has an outline, and in the top strip when there is no outline or while the outline is being edited. The outline editor no longer waits for the forecast.

**Tech Stack:** Vite, plain TypeScript, MapLibre GL JS, vitest.

**Spec:** .orch/tasks/mp-a.md (brief), design/pencil/img/mp-redesign-a-*.png (Pencil page "Moja parcela redesign 2026-12-08", frames A), owner decision 2026-12-08 (keep the current map look, design/refs/mp-map-keep-2026-12-08.png), .orch/reports/mp-pencil.md (card inventory).

## Global Constraints

- User text in Bosnian, Latin, ijekavica, formal "vi"; reuse existing strings; Pencil A copy for the strip.
- No style change to the map component: `.mp-map-frame`, `.mp-map-box`, `.mpk-*`, `.mpz-legend`, season buttons, legend, info button keep every rule. Only the container around them changes.
- Glass panels 8 px radius, buttons 6 px, no pill headings, no circle badges; scroll reveal stays as it is (no new motion).
- Never touch web/public/img/crop_*.jpg.
- vitest only as `npx vitest run --maxWorkers=2`; one headless Chrome under .orch/cpu.lock2.

## Where every current card goes

| # | Current card | In A |
|---|---|---|
| 0 | Header, "Promijeni parcelu" switcher | kept; the date moves from the nav to under "Promijeni parcelu" |
| 0b | Step nav (Karta, Danas, Dnevnik, 7 dana, Gdje saditi + "Zapiši u dnevnik") | nav Danas / Narednih 7 dana / Sezona; the quick link goes, the diary is one fold away in Danas |
| 1 | Karta: big map, season switch, legend, hover tip, caption | the same map element, full width inside Sezona; in the strip while there is no outline or while editing |
| 1b | Karta drawbar (instruction, Nacrtaj/Uredi granicu, 3-part size line) | merged into the strip: one line with ha and squares, one button; the editor opens under the map in the strip |
| 2 | Gdje saditi (verdict, medians per season, small maps, Ovo ne vidimo) | folded: Sezona "Više: gdje saditi po sezonama i zone unutar parcele"; its draw button goes (the strip is the only entry) |
| 3 | Dnevni izvještaj | verdict = Danas lead; Glavni rizik, Danas list, Voda, Zaštita folded in Danas "Više: cijeli izvještaj, dnevnik i zaštita" |
| 4 | Stanje i zalivanje (water bar, Zalio sam, last 3 diary rows) | water bar and Zalio sam inside the Danas "Navodnjavanje" item; the last-3 rows are dropped because the full diary sits in the same fold |
| 5 | Narednih 7 dana (verdict, 7 columns, warning lines, 16-day table) | verdict + 7 columns + warning lines visible; 16-day table folded |
| 6 | Kiša na radaru | folded in 7 dana "Više: radar kiše i tabela za 16 dana" (map loads when the fold opens) |
| 7 | Dnevnik radova | folded in Danas "Više"; also shown while the forecast loads or fails |
| 8 | Sezona (NDVI series, last scene, drought) | Sezona lead + chart |
| 9 | Zone unutar parcele | folded in Sezona "Više"; the "point" state stays visible in the Sezona lead; its draw button goes |

Panels on screen: strip + 3 sections.

## Review Focus

- Outline editor opened while the forecast still loads or failed: must open, save, and redraw zones (Task 1 test of `granicaText`, Task 2 manual check in the loading state).
- Zalio sam tap while the Danas "Više" fold is open: the fold must stay open after the rerender (Task 3).
- A parcel switch while the editor is open: the editor must close with the old map (Task 2: `open()` resets `editing`).
- Phone 320 px: strip, Zalio row and 7-day columns must not overflow sideways (Task 4 screenshots).
- No outline: no second draw button anywhere (Gdje saditi, Zone) (Task 3).

---

### Task 1: Granica strip text (pure)

**Files:** Create `web/src/ui/mp-granica.ts`, `web/src/ui/mp-granica.test.ts`

**Interfaces:** Produces `granicaText(ha: number, cells: number): string` and `renderGranica(host: HTMLElement, parcel: SavedParcel, map: HTMLElement | null, editing: boolean, draw: () => void): void`.

- [ ] Test `granicaText`: `granicaText(12.3, 315)` is `"12,3 ha unutar vaše granice. Satelit u njoj vidi 315 kvadrata od 20 x 20 m, pa savjet važi za cijelu parcelu, ne samo za jednu tačku."`; `granicaText(0.04, 1)` contains `"1 kvadrat od"`.
- [ ] Run, see it fail; implement; run, see it pass.
- [ ] `renderGranica`: editing = the map panel only; no outline = map + "Nacrtajte granicu svoje parcele", Pencil body lines, "Nacrtaj granicu" button; outline = "Granica parcele" + `granicaText` + "Uredi granicu" (`.mp-edit-btn`). Cell count from `parcelGrid(parcel).inside`.

### Task 2: Map element and editor without the forecast

**Files:** Modify `web/src/ui/mp-today.ts`, `web/src/ui/mojaparcela.ts`, `web/poljoprivreda.html`

**Interfaces:**
- `kartaPanel(host: HTMLElement, parcel: SavedParcel): HTMLElement` (create or reuse the map state for the parcel, repaint zones and outline, return the map panel).
- `editOutline(host: HTMLElement, o: { parcel: SavedParcel; store: ParcelStore; done(): void }): Promise<boolean>` (false when the map could not open).
- `setTodayZones(host, status)` and `disposeToday(host)` keep their names; the map state is keyed by `#mp-granica`, the Zalio undo state by `#mp-danas`.
- [ ] HTML: `#mp-granica` strip before the nav; sections `#mp-danas`, `#mp-7dana`, `#mp-sezona`; `#mp-karta`, `#mp-dnevnik`, `#mp-quick` go.
- [ ] mojaparcela: `paintParcel()` renders strip + Sezona and places the map; `drawOutline()` sets `editing`, paints, opens the editor; `done` clears `editing`, updates the head line, restarts the status when the outline key changed, rerenders Danas/7 dana if a feed is cached.

### Task 3: Danas, 7 dana and Sezona as single panels with "Više"

**Files:** Modify `web/src/ui/mp-today.ts` (`renderToday(danas, ctx, diary)`), `mp-report.ts` (`reportBlocks`), `mp-week.ts`, `mp-zones.ts` (`renderSezona(host, st, polygon, today, { retry, map })`), `mp-plant.ts` (`renderGdje(panel, st, hasPolygon, { retry })`), `mojaparcela.css`.
- [ ] Each section: `.mpa-row` (lead left, detail right; one column under 700 px), `.mpa-foot` with `details.mpa-more` + Kako znamo; the fold keeps its open state across rerenders.
- [ ] Remove `diaryPanel`, the Gdje/Zone draw buttons, the `#mp-karta` / `#mp-danas` grid rules.

### Task 4: Verify

- [ ] `npx tsc --noEmit`, `npx vitest run --maxWorkers=2`, `npm run build`.
- [ ] Headless before/after at 1440, 390, 320 for: no outline, loading, normal; break-ui worst case (long name, 12-corner outline, empty diary, failed forecast).
- [ ] `git diff` on the map CSS: no rule of `.mp-map-frame`, `.mpk-*`, `.mpz-*` changed.

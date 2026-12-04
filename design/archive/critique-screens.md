# Critique of the Task 4 screens (Figma)

⚠️ DEGRADED: single-context (the controller forbids the Agent tool, so Assessments A and B could not run as
two isolated sub-agents; the impeccable detector `impeccable detect` reads web markup only and does not apply
to Figma frames, so Assessment B is replaced by a manual check against the brief's measurable rules).

Date 2026-10-30. Target: page "Screens" in Figma file `TdJXJkcQxKiJUKggVzuqFl` (22 frames, links in
`design/figma.md`). Evidence: the inline screenshots in `design/figma-shots/task4/`. Mode: Persuade (Beats 1 to 4)
and Operate (the flow, Beats 5 and after). Skills behind this review: impeccable (critique reference, craft
floor), design-taste-frontend (house rules, look-and-fix loop), frontend-design, dataviz (result map and legend),
emil-design-eng and apple-design (type and spacing).

## Design health score

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Curtain shows the step and a progress ring; the option bar shows the active function. The phone curtain label sits on white cloud |
| 2 | Match system / real world | 4 | Real Bosnian copy from `templates.ts`, real opština names and shapes, real scores, "Šta satelit ne vidi" |
| 3 | User control and freedom | 3 | "Promijeni kulturu", "Promijeni opštinu", "Zatvori" on every flow step; no way back from the curtain shown |
| 4 | Consistency and standards | 3 | All instances of one component set; the phone option bar wraps with separators at line ends |
| 5 | Error prevention | 3 | USKORO options are visibly not active; crop tiles do not yet show which crops suit the north or the coast |
| 6 | Recognition rather than recall | 3 | The chosen crop and opština are repeated above each flow heading |
| 7 | Flexibility and efficiency | 2 | Map plus list for the opština; no search for the 23 names, no keyboard hint shown |
| 8 | Aesthetic and minimalist design | 3 | Calm, one accent; Kultura and Izbor desktop leave large empty areas |
| 9 | Error recovery | 2 | The "no result" state ("Pogledaj opštinu {X}") and the canyon "nije pogodno" popup are not drawn yet |
| 10 | Help and documentation | 3 | Kako radi teaches the method before use; the popup states confidence and limits |
| **Total** | | **29/40** | Good, with gaps in states |

## Design specificity verdict

LLM assessment: the screens belong to this product. The Earth is a render of the licensed NASA textures with
city lights facing the headline, the zoom ends on the real Montenegro mosaic with its outline, the opština step
uses the real 23 boundaries, and the result map shows the real vinova loza scores for Podgorica with the
"nije pogodno" hatch. Vasilije's headline "A đe raste najbolje?" is set as he wrote it (no slash, line 1 `--ink`,
line 2 `--sky`). What is still category-generic: the crop tiles are empty `--night-2` blocks until licensed
photos exist, and the Izbor načina step is two text choices that any form could have.

Deterministic scan: not applicable (Figma, no markup). Manual check of the brief's measurable rules instead:

| Rule (brief / taste house rules) | Result |
|---|---|
| Radius 0 to 2 px, no rounded cards, no shadows, glow, glass, gradients | Pass. Only the scrims are see-through `--night` layers; no effects on any node |
| Colours bound to variables, no raw hex | Pass for every fill and text colour. The two SVG imports (opština map, Podgorica outline) arrive with hex and are re-bound to variables in the same script |
| `--leaf` under 5% of a screen | Fixed: the selected Podgorica polygon was full `--leaf` (about 5% desktop, more on phone); now `--sky` 35% fill with a 2 px `--leaf` edge |
| One primary button per screen | Pass (hero only; the flow uses choices and links) |
| Headlines at most two lines at 390 | Pass, including "Pronađi mi najbolja područja" (h2, two lines on phone) |
| No eyebrows, no 01/02/03 | Pass. Order in Kako radi is shown by position |
| Mono only for chips and tags | Pass (Vasilije's exception to the taste rule) |
| No clouds on the Earth in hero and zoom (Gate 1b) | Pass: the spike hero stills carry clouds, so a cloudless render from the same textures was used |
| Honest labels | PROCJENA and ANALIZA · 20 m on result and popup; "SNIMAK, OBRAĐEN" on the zoom image; "privremene težine, čeka potvrdu agronoma" on Kultura and Rezultat |

## Overall impression

The look is right for the brief: black space, one green action, two-tone light headline, data shown as data.
The biggest opportunity is the empty space in the flow steps on desktop (Kultura left column, Izbor lower half),
and the states that are not drawn yet (no result, unsuitable place, loading of the map).

## What's working

- The hero: a real Earth with lights on the night side under a light, very large headline; one green button. It
  reads in five seconds as "a map tool about where things grow".
- The result map: the real score raster with a hatch for unsuitable land, the ramp legend from the library, the
  honest status line, and the popup that ends with "Šta satelit ne vidi". This is the product's proof.
- The Kako radi panel: a real piece of the interface (crop grid) tilted 4°, the Grab and Go technique without
  copying its look.

## Priority issues

- **[P1] Phone curtain label sits on white cloud.** Why: "Povezujemo područja" in `--ink` over bright cloud drops
  far below 4.5:1, and the 216 px preview is visibly pixelated when cropped. Fix: keep a `--night` band of at least
  140 px in the centre at the phone stage, or put the step text on a 70% `--night` scrim; use the full-resolution
  clouds in the motion task. Command: /impeccable polish. Status: open (left for Task 5 to save Figma calls).
- **[P1] States not drawn: no result and unsuitable place.** Why: the brief requires "say so and offer
  Pogledaj opštinu {X}" and the canyon "nije pogodno" with reasons; Vasilije asked for the canyon case
  explicitly. Fix: a Rezultat variant with `noZonesLine` text and the nearest-opština link, and a popup variant for
  a hatched cell. Command: /impeccable harden. Status: open.
- **[P2] Result headline count is unreadable.** "11855 područja pogodnih" is the real count from the build,
  because there is no minimum zone size yet (open data decision in CLAUDE.md). Fix: decide the minimum zone size,
  then the line reads in tens, not thousands. Command: /impeccable clarify. Status: open (data decision).
- **[P2] Empty areas in the desktop flow.** Kultura's left column below the text and Izbor's lower half are bare
  ground. Fix: sticky heading block with the chosen-so-far summary on Kultura; on Izbor, set the two choices at h1
  size with the map of the chosen opština behind at a 85% scrim. Command: /impeccable layout. Status: open.
- **[P2] Phone option bar wraps to four lines with separators at line ends.** Five h3 options cannot fit two lines
  at 390 px as the brief says. Fix proposal for Vasilije: on phone, a single row that scrolls sideways, or the
  phone h3 at 18 px with separators dropped at the break. Status: open (needs his choice).

## Persona red flags

- **Jordan (first-timer, farmer on a phone):** sees the crop tiles without photos, so "Dunja" and "Kruška" are
  only words; does not know which crops suit the north or the coast before picking. The opština list is long but
  readable; the map selection is clear.
- **Sam (accessibility):** text contrast passes on `--night` and `--night-2` (brief table); the phone curtain
  label fails over cloud (P1 above); the hatch makes "nije pogodno" readable without colour; bars in the popup
  carry the value in words too ("47% · slabo").
- **Casey (distracted mobile user):** the Rezultat phone frame puts summary, chips, map, legend and status in one
  column; the first screen shows the answer before the map. Good.

## Minor observations

- The Earth and Montenegro images are low-resolution previews (labelled on their layers); judge composition, not
  sharpness. The real build uses the 4K stills and the live three.js Earth.
- The satellite sprite is parked beside the option bar on Funkcionalnosti; on desktop it moved off the h1 after
  the first look.
- Popup factor bars all use `--sky`; level words carry the meaning, so no status colours are needed (dataviz rule:
  status colours are reserved and never colour-alone).
- Type: display and h1 light 300 with -2% tracking; body 18/27 desktop, 16/24 phone; mono chips +6%. Steps
  are at least 1.25 apart (brief). On phone the h2 choice title "Pronađi mi najbolja područja" breaks after
  "najbolja"; acceptable.

## What was fixed during the build (look-and-fix loop)

| Before | After | Why |
| --- | --- | --- |
| Button label "Počni →" gave "Počni → →" | Label "Počni"; the component supplies the arrow | Double glyph |
| Hero B headline lines centred inside the instance | Left aligned (`counterAxisAlignItems` MIN) | Hero B is the left-aligned alternative |
| Crop tile photo area collapsed to a few px | Photo frame fixed at 0.7 of tile width | Auto layout hugged an empty frame |
| Satellite sprite over the "Funkcionalnosti" h1 | Parked under the option bar | Never cover text |
| Selected Podgorica filled with `--leaf` | `--sky` 35% fill, 2 px `--leaf` edge | Accent must stay under 5% of the screen |
| Curtain image grayscale JPEG (rejected by Figma) | RGB JPEG of the NASA cloud texture | Clouds were missing |
| Popup header row 10 px tall (chip and "Zatvori" clipped) | Row hugs its content | Clipped controls |
| Legend caption in link style (underlined) | Body style | It is not a link |
| Phone tile caption cut off | "foto: čeka licencu" in phone link size | Truncated text |
| Hero A phone line ended on an orphan "vidi." | Narrower measure (326 px) | Orphan |

## Questions to consider (for Vasilije at Gate 2)

- Hero A (centred, Earth low) or Hero B (left headline, Earth leaving at the right)?
- On phone, should the option bar scroll sideways in one line instead of wrapping to four lines?
- Should the crop tiles say where each crop fits (sjever / primorje) before you pick?

---

# Re-score after Gate 2 round 1 (v2 frames, 2026-10-30)

⚠️ DEGRADED: single-context (Agent tool forbidden by the controller; detector does not apply to Figma). Evidence:
`design/figma-shots/task4-r2/`. Fix round 1 (`design/figma-shots/task4-fix/`) was superseded by Vasilije's Gate 2
feedback; its no-result state, canyon popup, wording fix, honest-label chips and "11.855" carried over.

| # | Heuristic | Before | Now | Why |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | Curtain shows all four steps on a scrim; selected option underlined in the pinned band |
| 2 | Match system / real world | 4 | 4 | Real terrain and satellite colour, real zones, real names |
| 3 | User control and freedom | 3 | 3 | Back links kept; map has zoom and a layer switch |
| 4 | Consistency and standards | 3 | 3 | Same space scene behind every flow step; desktop popup covers the zoom buttons |
| 5 | Error prevention | 3 | 3 | Crop regions (sjever / primorje) shown before the choice |
| 6 | Recognition rather than recall | 3 | 3 | Chosen crop and opština repeated |
| 7 | Flexibility and efficiency | 2 | 3 | Zoom, layer switch on the result |
| 8 | Aesthetic and minimalist design | 3 | 3 | Sharp Earth with stars, no voids in Opcije; Rezultat top is dense with hatch |
| 9 | Error recovery | 2 | 3 | No-result state with "Pogledaj opštinu Pljevlja"; canyon "nije pogodno" with reasons |
| 10 | Help and documentation | 3 | 3 | Kako radi; popup limits |
| **Total** | | **29/40** | **31/40** | |

## Done in this round
- Hero A v2: Nunito (via the `font/sans` variable, so all 19 styles and every frame changed), sharp Earth render,
  white and yellow stars. Hero B marked "(verworfen)".
- Opcije: one screen for Funkcionalnosti + Kultura, black option band, space scene with Earth and satellite below,
  typographic crop list with regions; the explanatory line is gone.
- Opština v2, Izbor načina v2: same layout on the space scene under the black band.
- Oblaci v2: sharp NASA cloud crops at native resolution, blue-white, dark centre band with planet and step list.
- Rezultat v2 and both popups: large terrain map (Sentinel-2 colour, DEM hillshade), zones outlined, zoom + / −,
  layer switch, legend, livelier ramp (dataviz CVD check passes); the score is secondary text.

## Still open (priority order)
- [P1] Phone option bar fits two lines only at 12 px, below the 16 px body floor and hard to tap. Proposal for
  Vasilije: allow three lines at 16 px, or a one-line sideways list on phone.
- [P2] Desktop popup panels cover the zoom buttons; move the controls to the left edge when a popup is open.
- [P2] Rezultat top half reads busy (hatch over the mountains); consider hatch only when the "Zone" layer is on, or
  lighter hatch at low zoom.
- [P2] Ramp steps 2 and 3 are ΔE 12.1 apart for full colour vision (validator floor 15): they rely on the lightness
  step, outlines and legend.
- [P2] "Rezultat, nema rezultata" still has the old black background; Zoom and Kako radi were not revisited in
  this round (scrims, panel size).
- [P3] Opština v2 desktop: the source line overlaps the Earth at the bottom; the Earth is a still in Figma (live
  spinning model in code, per motion.md).
- [P3] Stars are procedural dots; the Earth texture sources are licensed (ASSETS.md).

---

# Re-score after Gate 2 round 2 (v3 frames, 2026-10-31)

⚠️ DEGRADED: single-context (Agent tool forbidden; detector does not apply to Figma). Evidence:
`design/figma-shots/task4-r3/` (15 shots; frames not shot: Hero P, Zoom P, Kako radi P, Opština P, Izbor P,
Oblaci P, Popup P, canyon D, nema rezultata P).

| # | Heuristic | v2 | v3 | Why |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | Locked band with the selected option in cantaloupe; curtain steps |
| 2 | Match system / real world | 4 | 4 | Real crop photos inside the choices, real landscapes, sharp Montenegro |
| 3 | User control and freedom | 3 | 3 | Back links, zoom, layers |
| 4 | Consistency and standards | 3 | 4 | Every choice is the same glass button; zoom no longer covered by the popup |
| 5 | Error prevention | 3 | 3 | Regions on crop tiles |
| 6 | Recognition rather than recall | 3 | 4 | Crops recognisable by photo, not only by name |
| 7 | Flexibility and efficiency | 3 | 3 | Zoom, layer switch |
| 8 | Aesthetic and minimalist design | 3 | 3 | Calmer two-colour palette; Rezultat background busy behind the map |
| 9 | Error recovery | 3 | 3 | No-result and canyon states in v3 |
| 10 | Help and documentation | 3 | 3 | Kako radi with the real glass tiles |
| **Total** | | **31/40** | **33/40** | |

## Done in this round
- Palette: midnight #02070A, electric blue #0297DE, cantaloupe #FC734D accent, set in the variables (contrast
  table in `design/figma.md`); map ramp blue to cantaloupe, dataviz CVD check passes.
- Locked option band after "Počni" (midnight with a 1 px blue line); phone bar on three lines at 16 px.
- Glass buttons: crop tiles with Vasilije's blurred photos, opština list, Izbor choices, result and popup panels.
- Montenegro carries the page from the zoom: sharp Sentinel-2 imagery at native resolution in Zoom and Kako radi;
  the Earth is smaller behind the flow; the satellite moves left to right across the three choice steps.
- Result: landscape photo background, large map with layers, description panel; zoom moved to the map's left edge
  so the popup no longer covers it.

## Still open
- [P2] Canyon popup on phone: the panel's content is wider than 358 px, so "Zatvori" and line ends are clipped.
- [P2] "Nema rezultata" v3: back links in blue over the bright landscape photo are low contrast; a dark strip remains
  at the frame bottom (the background was not resized after the band shift).
- [P2] Rezultat backgrounds are busy behind the map; the blur could be stronger (photos are low resolution).
- [P2] Ramp steps 2 and 3: ΔE 10.5 for full colour vision (floor 15), carried by lightness, outlines and legend.
- [P3] Nine frames were not re-shot in this round (list above); the Figma budget of this account is exhausted.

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

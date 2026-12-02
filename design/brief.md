# GeoSavjet design brief

Status: Gate 1 answered by Vasilije on 2026-10-29; his answers are applied (see "Decisions at Gate 1"). Written 2026-10-29, Task 1 of the design phase.
Scope: the look and the scroll story only. No screens, no code. Tasks 2 to 5 (Earth/scroll spike, Figma
foundations, Figma screens, motion spec) follow this file. Skills used: `design-taste-frontend`
(direction "One motif", hero blueprint not used because the hero is fixed by Vasilije) and `impeccable`
(shape, then critique of the look rules).

The idea: the satellite's descent from orbit to Montenegro becomes the one motif. The Earth's circle
narrows into the Natural Earth country outline (public domain; `me.json` could not be verified, its source returned 403), and that outline returns behind the
Funkcionalnosti list and around the result map. This outline will not align exactly with the app's own opština boundaries, so the final map uses web/public/data/boundaries.json.

## Vasilije's words (verbatim)

Copied from `.superpowers/sdd/2026-10-29-design-phase/user-words.md` (all of his 2026-10-29 text).
The standing design words in `CLAUDE.md` section 1 also apply.

> i dont like how you threw down the drain looks of boxes straigh up lkooking like ai boxes with round corners we strickly agreed not to use, then planet and all of those details look shity , you can not design these but use someones, steal code and look and api for models from other sites that look good and have sick animations and usability , clouds can be much better and not drawn by you, but use someone animated, other is okay but we can already add more functioanlities because were ready including functionalities for businesman and maagers for vectorised part, and as well part for solar panels and water quaility checking, but that can be part by part of course not all at once because you still have to check back with me for ideas.

> this is alittle debrief because i did say to go to site but u immedieately eliminated me and did evrything as you wanted to and used up a lot of tokens.

> proposed plan answers: 1. deisgn brief i like it. 2. use figma correct in that way. 3. thats right do it that way. 4. i liked how you started doing it but use these skills and tools to advance it even more, thats why are they there for. use skills! 5. but yes, let me aprove of them first. 6. i like hwo you are thinking now here. 7. use them for polishing and audit right. 8. yup i agree.

> on the canyon: "thats canion and has no sun and has cold air trapped so its officially not suitable for nothing besides bad bushes and grass and terrain is unaccessible to humans in regular means. its not false positive listen to it its correct and fix it, but always report to me to check from first hand."

> "anyways we'll run thru a redisgn because these header and text looks are awful. here are some examples of sites that ive seen and liked that would remind me of what im striwing to achieve. this site grab and go is great example of how animation goes down as you scroll and id like to have something comemorable on mine webapp to show off site functionality and how do you use it and then have section to open functionalities and use it, scroll doesnt have to be as long as on it but just in that sence :"https://grabandgo.pt/". this site has amazing movement on it and animation while going between buildings but its not something im looking exactly for:"https://marseille.laphase5.com/en/horseshoe/360". and the most important site: "vasilijes-geosavjet.webflow.io" i used webflow to copy already existing layout an this is basically what id like you to create for me, not exactly but to have this full eatch spinning in the back with the text and animated buttons, it zooms as were going down the site to click on functionalities and use it for its purpose. just to make it interactive and nice like here."

Where each point is answered:

| His point | Answered in |
|---|---|
| Round "AI boxes", header and text look awful | Look rules: radius, type scale, bans |
| Planet looks bad, use someone's; clouds animated by someone else | Libraries and assets shortlist (Earth, clouds); Beat 5 |
| "steal code and look and api for models" | Reference takeaways: we study how each site works and rebuild it with open libraries (three.js, Lenis, GSAP, MapLibre) and NASA imagery; we copy a file verbatim only if it carries an open licence recorded in `design/ASSETS.md`; BYQ's Spline scene, art and text are never used. Decision 3 |
| More functionalities (businessmen and managers, solar, water), part by part, check back | Beat 4 (only one active, rest "uskoro"; Poslovna lokacija names both audiences); Decisions 4 and 5 |
| Debrief, plan answers, "let me approve first", "use skills" | This file is Gate 1; skills named at the top |
| The canyon is correctly unsuitable, report to him | Beat 5: the result must state "not suitable" with its reasons (data plan fixes the model) |
| Grab and Go: animation as you scroll, memorable, shows how to use it, then open functionalities, shorter | Beats 3 and 4; scroll length rule |
| La Phase 5: movement, but not what he wants | Reference takeaways |
| Webflow: full Earth spinning behind text and animated buttons, zooms down to functionalities | Beats 1, 2 and 4 |

## Look rules

**Colour tokens.** Blue, green and black. One ground, one ink, one second ink, one accent.

| Token | Hex | Used for |
|---|---|---|
| `--night` | `#05090F` | Page ground (blue-black), space behind the Earth, text on the accent button |
| `--ink` | `#E8EEF3` | Body text, headline line 1, chip text on data chips |
| `--sky` | `#7DAFE8` | Headline line 2 (two-tone), secondary text, links, focus ring, "USKORO" chip |
| `--leaf` | `#A3E35C` | The one accent: primary button fill, "AKTIVNO" chip, selected state. Under 5% of any screen |

Note for Gate 1: the plan named three tokens (blue, green, black). `--ink` (near-white) is a fourth
colour, added because text needs a light colour on a black ground. Vasilije approves or removes it.
`--night-2` `#0F1722` is a tone step of `--night` (L* 7.5 against 2.4), not a fifth colour: chip fill and
list-row hover only. No other greys. Text over a photo uses a flat `--night` scrim (the only gradient allowed
is that scrim fading out at its edge).

Contrast (WCAG 2 formula, computed by script):

| Text | On | Ratio | Needed |
|---|---|---|---|
| `--ink` | `--night` | 17.06:1 | 4.5 body |
| `--sky` | `--night` | 8.71:1 | 4.5 body |
| `--leaf` | `--night` | 13.02:1 | 4.5 body |
| `--ink` | `--night-2` (chip) | 15.40:1 | 4.5 |
| `--sky` | `--night-2` (chip) | 7.86:1 | 4.5 |
| `--leaf` | `--night-2` (chip) | 11.75:1 | 4.5 |
| `--night` | `--leaf` (button) | 13.02:1 | 4.5 |
| `--ink` over a white cloud under `--night` scrim 60% / 70% | | 4.56 / 6.61:1 | 4.5 body |
| `--sky` over a white cloud under `--night` scrim 70% / 80% | | 3.38 / 4.98:1 | 3.0 display |

Rule over the Earth: the headline sits over space or the night side. Where it must cross the lit side
(phone), put a flat `--night` scrim of at least 70% under the headline block. Body text in `--sky` never sits
over the Earth. Task 2 measures the worst pixel under real text.

**Map colour ramp** (result map, low to high suitability), lightness rises at every step (L* 42, 55, 64,
79, 95) so it does not depend on hue: `#3366A0`, `#2F8E9F`, `#36AE8E`, `#86D4AE`, `#E2F6EC`. Against
`--night` 3.37 to 17.70:1. The greens are mint (hue 150 to 164) so they never read as the yellow-green
accent `--leaf` (hue 88). Task 3 checks it in a colour-blindness simulator.
Two states outside the ramp: "nije pogodno" (assessed and unsuitable, such as the canyon) is `#2A3342`
(L* 21, darker than every ramp step; 2.15:1 against the first step) with a 45° hatch of `--sky` at 40%,
so it reads without colour; "nema podataka" (sea, lake, outside the opština) has no fill and the ground
shows through. A legend with all five steps and both states is required on every result map, because
neighbouring ramp steps are only 1.38 to 1.58:1 apart.

**Type scale.** Step names are styles, not HTML tags. The page has one HTML `h1`: the hero headline,
set in `display`. Root 16 px.

| Step | Size (clamp) | px at 390 / 768 / 1440 | Leading | Used for |
|---|---|---|---|---|
| `mono` | `clamp(0.8125rem, 0.78rem + 0.1vw, 0.875rem)` | 13 / 13.2 / 13.9 | 1.3 min | Chips, data labels, uppercase, tracking 0.06em |
| `body` | `clamp(1rem, 0.95rem + 0.2vw, 1.125rem)` | 16 / 16.7 / 18 | 1.5 | Running text, max 60ch |
| `h3` | `clamp(1.3125rem, 1.15rem + 0.55vw, 1.625rem)` | 21 / 22.6 / 26 | 1.25 | Crop names, popup title, list descriptions lead |
| `h2` | `clamp(1.75rem, 1.35rem + 1.4vw, 2.5rem)` | 28 / 32.4 / 40 | 1.15 | Kako radi beats, functionality names |
| `h1` | `clamp(2.25rem, 1.6rem + 2.9vw, 4rem)` | 36.9 / 47.9 / 64 | 1.1 (1.15 with Š Č Ć Ž) | Beat titles, flow questions |
| `display` | `clamp(3.125rem, 1.5rem + 6.6vw, 8.5rem)` | 50 / 74.7 / 119 | 1.1 (1.15 with Š Č Ć Ž) | Hero headline only (8.3vw at 1440) |

Smallest neighbour ratio from 320 to 1920 px (sampled every 0.1 px): h3/body 1.3007, h2/h3 1.3333,
h1/h2 1.2857 (at 320 px), display/h1 1.3505. All at least 1.25. Display and h1 use a light weight (300),
tracking -0.02em, leading 1.1 minimum and 1.15 when a line pair contains Š Č Ć Ž (so the marks never touch
the line above; this overrides the taste skill's tighter display leading), two lines at most at every
width, and may be two-tone (`--ink` line 1, `--sky` line 2). Nothing else is two-tone.

**Long Bosnian words.** `lang="bs"`, `hyphens: manual`, and `overflow-wrap: anywhere` as the last fallback
so no word pushes the page sideways. The `h1` floor is 36 px so "Funkcionalnosti" (15 letters, estimated
240 to 265 px) fits the 288 px text width at 320 px; Task 3 measures it in the chosen font.

**Faces.** One sans family for display and text plus one monospace for chips: two families at most.
Shortlist in the assets section. Every face must render š č ć ž đ Š Č Ć Ž Đ.

**Buttons.** One primary button per screen: `--leaf` fill, `--night` label in the text face, 16 px medium,
sentence case, a "→" glyph from the font, padding 14 px 20 px, radius 2 px. Animated: it enters after the
headline; on hover and focus the arrow travels 4 px right and the label rolls up and back; press scales to
0.97. Secondary actions are chip-style buttons (below) or `--sky` text links.

**Chips.** Small uppercase monospace, `mono` step, `--night-2` fill, no border, radius 2 px, padding 6 px
10 px, line height at least 1.3 so the marks on Š Č Ć Ž do not clip. Chips carry real things only: data
sources and resolution, status (AKTIVNO, USKORO), honest labels (STVARNI PODACI, PROCJENA, DEMO). A
resolution chip says "izvorno" for a source's own resolution or "analiza" for ours; our analysis grid is
20 m (example "ANALIZA · 20 m"). Units stay lowercase ("20 m"). Never an eyebrow above a heading.
A chip that is a button gets a visible 1 px `--sky` edge (its fill is only about 1.1:1 against `--night`;
the edge is 8.71:1) and a tap area at least 44 px tall on touch screens. Static chips have no edge.
(The taste skill bans mono labels; Vasilije's decision keeps them, limited to this use.)

**Shape and layout.** Radius 0 px everywhere; 2 px only on buttons and chips. The only circles are the
Earth and the small progress planet. No shadows, glow, gradients (except the scrim), glass blur, outlined
boxes (except the chip-button edge), hairline dividers, pill navigation, emoji, grey boxes or rounded card grids. Surfaces differ by tone
step or space. Page margins 16 px (phone), 24 px (tablet), 32 px (desktop), equal on both sides. Section
gap 160 px desktop, 96 px phone. Top bar: "GeoSavjet" wordmark left, plain links "Kako radi" and
"Funkcionalnosti" right.

**Copy voice.** Prose and questions use formal "vi", like the existing app ("Šta želite saditi?").
Button labels are short imperatives, also like the existing app ("Pronađi mi najbolja područja").
Never call the weighted model "AI".

## Scroll story

Beats 1 to 4 are about five screens of scroll on desktop (much shorter than Grab and Go). Lenis smooth
scroll; scroll position drives the Earth. On a weak laptop (no WebGL, or the frame budget fails in Task 2's
test) the Earth becomes a still image and every beat still works. At 390 px nothing overflows sideways.
Keyboard: the top-bar links and the hero button jump to beats; a pinned beat never traps focus.

**Cursor satellite.** One small satellite, pixelated (a low-resolution render of a licensed model or a
licensed pixel sprite, scaled with nearest-neighbour, never hand-drawn by us), about the size of a cursor.
From the first scroll down toward the options it trails the cursor around the page with a short ease, and it
disappears (fades to nothing) when an analysis starts and the cloud curtain closes. It never takes clicks
(`pointer-events: none`) and never covers the primary button's label. Touch screens have no cursor: there it
sits beside the selected option and moves with the scroll. Reduced motion: it is still, parked next to the
selected option. No WebGL or weak laptop: the same still sprite.

**1. Hero (one screen).** On screen: the photoreal Earth, slowly spinning, centre-low and about 70vh
across (110vw on a phone, clipped by its fixed layer so the page never scrolls sideways), night side with city lights toward the text; above it the two-tone `display`
headline, centred (the page's one centred moment); the supporting line; one accent button.
Moves: Earth spin only; headline, line and button enter in sequence once. User: reads, scrolls, or presses
the button (smooth scroll to Beat 4).
Headline, exactly Vasilije's words (Gate 1): "A đe raste / najbolje?" (line 1 in `--ink`, line 2 in `--sky`; "đe" is deliberate, the colloquial Montenegrin voice of the project, an exception to the standard-form rule) (each line at most
14 characters, so two lines fit at 390 px). Line: "Satelitski podaci i digitalni model terena, jasno
objašnjenje i granice onoga što se odavde ne vidi." (adapted from the existing line, which wrongly says
"terenski podaci": we have no field data). Button: "Počni →".
Reduced motion: the same Earth as a still image, no entrance, everything visible at once.

**2. Zoom to Montenegro (pinned, about 1.5 screens).** On screen: the Earth turns the Balkans into daylight
and the camera closes in until Montenegro fills most of the screen; the hero text leaves upward; four data
chips appear one by one at zoom thresholds: "SENTINEL-2 · 10 m izvorno", "COPERNICUS DEM · 30 m izvorno",
"ESA WORLDCOVER · 10 m izvorno", then "ANALIZA · 20 m"; at the end the Natural Earth country outline (public domain; `me.json` could not be verified, its source returned 403)
appears in `--ink`, 2 px. Moves: scroll scrubs the zoom both ways. User: scrolls.
Text: h1 "Od orbite / do opštine." Line: "Podaci sa satelita, analiza na mreži od 20 metara." The text and
chips sit in the dark space region, or on the 70% `--night` scrim where they cross the daylit Earth.
Reduced motion: one still image of Montenegro from orbit with the outline, headline and chips static.

**3. Kako radi (pinned, about 1.5 screens; not pinned on a phone).** On screen: Montenegro held behind a
`--night` scrim; left, three beats in `h2` with one sentence each; right, one real interface panel
(radius 0) that starts tilted 4° and slightly small and straightens as you scroll (the Grab and Go
technique). Each beat swaps the panel content: crop grid, municipality map, result popup. Order is shown
by position, no "01/02/03".
Beats: "Izaberite kulturu" / "Vinova loza, maslina ili voćka. Svaka ima svoje težine." "Izaberite mjesto" /
"Opština na mapi ili vaša parcela." "Pogledajte rezultat" / "Pogodna područja, razlozi, sigurnost procjene
i šta satelit ne vidi." Heading h1 "Kako radi".
User: scrolls. Phone: each beat is its own block with its panel below, revealed once on entry.
Reduced motion: all three beats and panels visible, flat, no tilt.

**4. Funkcionalnosti (one screen).** On screen: h1 "Funkcionalnosti" and, below it, the option bar that
stays at the top of the page from here on. Five text options in `h3`, no boxes, no cards, separated by thin
vertical lines (1 px `--sky`, as tall as the text):

`Pametna poljoprivreda | Solarni potencijal | Monitoring kvaliteta vode | Poslovna lokacija | Ekološka svijest`

Montenegro stays behind under an 85% `--night` scrim. Pametna poljoprivreda (the raster layer) is the default
first option and is already selected (2 px `--leaf` underline); choosing an option changes the content under
the bar, and for Pametna poljoprivreda that content is the crop choice (Beat 5), so the visitor can act at
once. No hover preview. Phone: the bar wraps onto two lines and the separators drop at the line break.

| Option | Line (proposal) | State |
|---|---|---|
| Pametna poljoprivreda | Gdje vinova loza, maslina i voćke imaju najbolje uslove. | Default, active |
| Solarni potencijal | Koliko sunca dobija krov ili parcela. | USKORO |
| Monitoring kvaliteta vode | Stanje rijeka i jezera sa satelitskih snimaka. | USKORO |
| Poslovna lokacija | Gdje otvoriti kafić, apoteku ili market: potražnja minus konkurencija. Za preduzetnike i menadžere (one audience). | USKORO |
| Ekološka svijest | Hint screen: the situation in Montenegro, how reasonable use helps, tips for using the app. | Active at launch (text only), decided by Vasilije |

"Uskoro" options are not links (`aria-disabled`), keep full-contrast text and carry a small mono "USKORO" tag.
User: picks an option; scrolling on from the bar leads into the flow. Reduced motion: the content swaps
without a crossfade.

**5. The flow (existing, re-skinned).** Opening Pametna poljoprivreda starts the working flow, full-screen
sections, smooth scroll, no "Next", back links to change a choice. Existing strings stay unless Vasilije
changes them.
- Kultura: h1 "Šta želite saditi?"; photo tiles two wide, square corners, name in `h3`: vinova loza,
  maslina, jabuka, šljiva, kruška, dunja, breskva, plus an "USKORO" tile.
- Opština: h1 "U kojoj opštini?"; map plus list. Back: "Promijeni kulturu".
- Izbor načina: h1 "Šta vam treba?"; two choices "Imam svoju parcelu" / "Pronađi mi najbolja područja".
- Oblaci: a third-party cloud animation (sourced and licensed in Task 2, not drawn by us) closes from left
  and right like theatre curtains; the small Earth in the middle (the same licensed texture, not drawn)
  fills a ring as progress; steps
  "Učitavamo podatke", "Povezujemo područja", "Crtamo mapu", "Spremno".
- Rezultat: the map zooms to the municipality and shows suitable areas in the ramp; a click opens the popup:
  factor breakdown, confidence, "Šta satelit ne vidi", one honest-label chip. No result: say so and offer
  "Pogledaj opštinu {X}". Unsuitable places such as the canyon say "not suitable" with the reasons.
Reduced motion: curtains replaced by a still overlay (still Earth, step text, progress bar); the map jumps
to the municipality; the popup appears without motion.

## Reference takeaways

Rule: we study how each site works and rebuild it with open libraries (three.js, Lenis, GSAP, MapLibre)
and NASA imagery. We copy a file verbatim only if it carries an open licence that is recorded in
`design/ASSETS.md`. BYQ's Spline scene, art and text are never used. Code visible in a browser is not
the same as licensed code, so decision 3 below records his answer and our position.

| Site | What we take (technique) | What we do not take |
|---|---|---|
| vasilijes-geosavjet.webflow.io (a clone of BYQ Supply's Webflow template) | Earth behind a huge two-tone headline on near-black; small uppercase mono chips; one bright button with an arrow; the Earth leaving as you scroll, scroll-scrubbed (it uses GSAP); we rebuild the Earth with three.js and NASA imagery | BYQ's Spline scene, art, text and logo (never used); the mosaic of template screenshots; any file without an open licence recorded in ASSETS.md; its exact colours; its font (unknown; looks like a neo-grotesk, a guess) |
| grabandgo.pt | Smooth scroll feel (it uses Lenis, which we use too); a media panel that starts tilted and straightens as you scroll; texts that appear one after another | Orange field, pill "Menu" button, rounded media corners, photos, text, length; its Lottie files unless one carries an open licence recorded in ASSETS.md |
| marseille.laphase5.com/en/horseshoe/360 | Only the idea of one continuous camera move between places (orbit, Balkans, Montenegro, opština). Our screenshots caught only its loader, so this is from Vasilije's description | The 360 WebGL viewer, audio, buildings; no file unless it carries an open licence recorded in ASSETS.md. He said it is not what he wants |

## Libraries and assets shortlist

Candidates only. Task 2 verifies each and records it in `design/ASSETS.md` (URL, licence, attribution text,
date). Anything without a written licence is rejected. Every Earth, planet, satellite and cloud visual,
including the small progress planet in the cloud curtain, comes from licensed textures, models or
animations; nothing is hand-drawn by us. Free tools only: Spline is used only if Task 2 verifies that its
free tier and its licence allow this use.

| Need | Candidates | Must verify |
|---|---|---|
| Smooth scroll | Lenis | Licence (MIT?), can be switched off for reduced motion |
| Scroll timeline | GSAP 3 + ScrollTrigger | The "standard no-charge" licence terms and any use limits |
| 3D Earth | three.js sphere; three-globe / globe.gl; our own Spline scene from licensed textures (only if Spline's free tier and licence pass) | Licences; frame rate on a normal laptop; still-image export for the fallback |
| Earth textures (day, night lights, clouds) | NASA Visible Earth Blue Marble and Black Marble; Solar System Scope textures | Licence and credit wording; size at 4K or less |
| Montenegro background image (snimak) at the end of the zoom | Our own Sentinel-2 composite from Google Earth Engine; EOX Sentinel-2 cloudless; NASA GIBS | Copernicus attribution; EOX licence differs by year (some non-commercial); about 150 m per pixel or finer for the snimak (a picture only, not analysis data) |
| Cloud curtain | A LottieFiles cloud animation with lottie-web or dotlottie-web; a stock cloud video loop (Pexels, Pixabay); a three.js cloud example | Per-file licence, file size, can it follow real progress, works mirrored left and right |
| Satellite model (only if kept) | NASA 3D Resources; a CC BY model on Sketchfab | Licence, size |
| Fonts | Sans: Stack Sans Headline + Text (dealt by the taste skill), Host Grotesk, Hanken Grotesk. Mono: IBM Plex Mono, Martian Mono, JetBrains Mono. Avoid Inter, Geist, Space Grotesk (default look of generated sites) | OFL; on Google Fonts and in Figma; š č ć ž đ and capitals; weight 300 |
| Crop photos | Wikimedia Commons, Openverse, Unsplash | Licence and credit per photo |
| Map | MapLibre GL (already in `web/`) | Licence line in ASSETS.md |

## Decisions at Gate 1 (Vasilije's answers, 2026-10-29)

1. **Hero headline:** exactly "A đe raste / najbolje?". It is his own wording and the way the project
   talks, not a typo; "đe" and the opening "A" stay. Do not "correct" it to "Gdje".
2. **Satellite: keep one.** Small, pixelated, about the size of a cursor, so it stands out. It follows the
   cursor around the page from the moment the visitor starts scrolling down to choose an option, and
   disappears when an analysis starts (the cloud curtain). Details under "Cursor satellite" in the scroll story.
3. **Copying and licences.** He means "api for models" as 3D models of the Earth and the look of countries.
   Quality comes first: he does not want the design loosened, and says he would accept a licence risk. Our
   position stays the careful one, and it costs no quality: we do not ship anyone's unlicensed file. The Earth
   comes from NASA imagery, country shapes from Natural Earth (public domain), rendered in three.js. If a look
   exists only as a restricted asset (for example BYQ's Spline scene), we recreate it from the open data
   instead of copying it.
4. **Ekološka svijest** is a hint screen: a short text about the situation in Montenegro, how reasonable use
   helps, and tips on using the app and its functions to improve it. Facts and numbers in it carry a source;
   no number without one. I draft the text, he reads and edits it before it ships.
5. **Functionalnosti become an option bar at the top of the page**, plain text, no boxes, separated by thin
   vertical lines. Pametna poljoprivreda (the raster layer) is the default first option. Managers and
   businesspeople are one audience, so one function: Poslovna lokacija.

## Still open

- Source of the pixel satellite: a licensed 3D model rendered at very low resolution, or a licensed pixel
  sprite. Task 2 picks one and records its licence.

## Decisions at Gate 1b (Vasilije's answers, 2026-10-30)

1. **Headline layout.** "A đe raste najbolje?" may sit on one line or on two. The slash in "A đe raste / najbolje?" used in
   these notes only marks the line break; it is never shown on the page.
2. **No clouds in the hero or the zoom.** The Earth in the hero and the zoom to Montenegro has no cloud layer. Clouds belong
   only to the search transition: after the visitor picks all options and the Montenegro layers load, clouds close in from the
   sides for one or two seconds as the waiting screen. The clouds need no licensed video: use an existing free animation or our
   own (the public-domain NASA cloud texture already in the Earth test is the first candidate).
3. **Extras kept.** Faint country borders, a soft blue haze at the Earth's edge and a dark layer under the headline text are approved.
4. **Functionalnosti in the middle.** The option bar (Pametna poljoprivreda, Solarni potencijal, Monitoring kvaliteta vode,
   Poslovna lokacija, Ekološka svijest) sits after the introduction. All of them are to be built, one segment at a time; USKORO
   disappears from a tag when its segment ships.

## Decisions at Gate 2, round 1 (Vasilije's feedback on the Figma screens, 2026-10-30)

1. **Hero A is chosen.** The centred layout is good and stays. Two changes: the headline font becomes slightly rounder ("bubbly":
   softer letter shapes, not italic and not cursive, not hard and sharp like the current one), and the small line below it
   ("Satelitski podaci i digitalni model terena...") uses the same font as the headline.
2. **The Earth is a spinning model, never a blurry still.** The Figma frames are stills only; the page shows the live
   spinning Earth. The still fallback image must be sharp too. Space behind it is not pitch black: it has small white and
   yellow dots as stars.
3. **Same Earth behind every section.** The Earth, the satellite and the starfield stay behind the flow sections (Kultura,
   Opština, Izbor načina, and the rest) and keep animating while the visitor scrolls. The option bar at the top is black and
   visually separated; the space scene lies below it, behind the buttons. The pitch-black flow screens of the first draft are
   rejected.
4. **Two intro segments are enough.** "Kako radi" and the options segment. They may look like a presentation; that is fine
   because they show what the site does.
5. **Funkcionalnosti merges with Kultura.** The explanatory line "Gdje vinova loza, maslina i voćke imaju najbolje uslove." is
   removed. Under the option bar sits the crop choice with the heading "Šta želite saditi". The Kultura look (typographic crop
   list) is the one to use; the separate Funkcionalnosti screen is dropped unless it is a transition.
6. **Opština stays as drawn.** **Izbor načina** with "Šta vam treba" is good.
7. **Oblaci:** keep the idea, but sharp, not blurry; a good-looking animation.
8. **Rezultat must be a real map the farmer can zoom.** A large map of the municipality, zoomable down to the exact parts that
   are good for planting, with the layers readable. Terrain must be easy to read (satellite or terrain base), so that the point is
   seeing where to plant, not reading a score. Colours in Rezultat and the popup are less dull: more colour, pleasant to the
   eye, still colour-blind safe (see dataviz).

## Decisions at Gate 2, round 2 (Vasilije's feedback, 2026-10-31)

1. **New palette.** Midnight black `#02070A` and electric blue `#0297DE` are the two main colours, with a little cantaloupe
   orange `#fc734d` as the accent. This replaces the blue/green/black palette and the leaf green. Map ramps stay colour-blind
   safe (check with dataviz); the final ramp is the designer's call inside this palette.
2. **The scene stays behind the whole flow and moves with it.** The Earth is not removed after "Počni". It stays behind the
   option bar and the choice screens and keeps animating while the visitor scrolls. The pixel satellite is not fixed in the
   right corner: on desktop it follows the mouse until the search starts; on touch screens it travels from left to right as the
   visitor makes choices. It disappears when the search starts (cloud curtain).
3. **Glass buttons.** Every box that holds an interactive choice is a frosted-glass button in the iOS style: blurred backdrop
   over the moving scene. For crop choices the glass shows a blurred photo of the crop (later also panels, lakes for water,
   fruit, vine and grapes for the other options).
4. **Montenegro is the main subject, the planet is secondary.** After the zoom, Montenegro carries the page. Vineyard and slope
   photos supplied by Vasilije sit in the background of the choice screens.
5. **Result is the second visual segment.** The satellite is gone. The Earth is replaced by Montenegrin landscape photos
   (`crop selection pics _ figma/montenegro_paisajes*.jpg`), slightly blurred, behind the main scene, which is the interactive
   map of Montenegro with layers and a description of the chosen search.
6. **Zoom and Kako radi** are fine; they may get finer details. Their Montenegro imagery must be sharp, never blurred.
7. **Top bar.** After the first part ("Počni") the option bar is locked to the top as its own band in a different colour from the
   scene behind it, visibly separate.
8. **Phone option bar (controller's ruling, Vasilije left it to us):** three lines at 16 px instead of two lines at 12 px.
9. **Photos supplied by Vasilije** are his own photographs (taken by him), free to use; no licence check is needed. They are
   low resolution (about 550 px wide), so use them blurred inside glass; they are not suited to sharp full-screen use.

## Decisions at Gate 2, round 3 (Vasilije's feedback, 2026-10-31)

1. **New Figma account.** The file was duplicated into a new account (file key `c7sXKuhDvDkeoen0rP1v7H`, View seat on a
   Starter plan, 20 MCP calls per month). Call log: `design/figma.md`. The old account stays as a backup of v3.
2. **Pictures approved.** The photo implementation from round 2 is good.
3. **Popup (v4): bigger result screen.** The map grows to 1376 px wide (full width of the page), the popup card to 560 px.
   Applies to the popup and the canyon popup, desktop. Phone keeps its layout (full-screen panel with "Zatvori").
4. **Background blur.** The photo behind the result screens is blurred much more (22 px layer blur, 60% night scrim) because
   the photo's own text showed at the bottom. It applies to Rezultat, Popup, canyon popup, "nema rezultata" and the Opština
   screen (18 px).
5. **Region photos follow the chosen municipality** (Opština background, then carried to Rezultat and Popup):
   - Primorski region (Bar, Budva, Herceg Novi, Kotor, Tivat, Ulcinj): `montenegro_paisajes`.
   - Središnji region (Cetinje, Danilovgrad, Nikšić, Podgorica, Tuzi, Zeta): `montenegro_paisajes4`.
   - Sjeverni region (Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine,
     Rožaje, Šavnik, Žabljak): `montenegro_paisajes5`.
   - "Nema rezultata" screen: always `montenegro_paisajes3`, whatever the region.
   Figma shows the Opština screen in three states (Podgorica, Budva, Kolašin). Note: Tuzi and Zeta are not among the 23
   opštine in our boundary file (they sit inside Podgorica there); they appear only if the list later offers them.
6. **GEO Savjetnik** (the RAG assistant; the name is GEO, not "GIO"): a small round "GEO" icon bottom-left on the result
   and popup screens opens a question panel. Full spec: `design/archive/geo-savjetnik.md`. Scope-limited: off-topic and rude
   questions get "To nema veze s ovom pretragom, pa ne mogu odgovoriti." It must run on our own server with our own key,
   not on anybody's personal account. Documents need a source each.
7. **Phone option bar:** three lines at 16 px (already in v3).
8. **Motion answers** are recorded in `design/motion.md` (section "Gate 2 round 3 answers").
9. **Server optimisation note** is turned into a checklist in `design/archive/geo-savjetnik.md`.

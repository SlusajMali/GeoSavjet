# GeoSavjet design brief

Status: draft for Gate 1 (Vasilije approves or changes it). Written 2026-10-29, Task 1 of the design phase.
Scope: the look and the scroll story only. No screens, no code. Tasks 2 to 5 (Earth/scroll spike, Figma
foundations, Figma screens, motion spec) follow this file. Skills used: `design-taste-frontend`
(direction "One motif", hero blueprint not used because the hero is fixed by Vasilije) and `impeccable`
(shape, then critique of the look rules).

The idea: the satellite's descent from orbit to Montenegro becomes the one motif. The Earth's circle
narrows into the country outline (our own `me.json`), and that outline returns behind the
Funkcionalnosti list and around the result map. The nearest competitor cannot use this sentence:
it only works for a Montenegrin site with Montenegrin satellite data.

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
| "steal code and look and api for models" | Reference takeaways: we use the same open libraries those sites use, under their licences; we never copy their files (the Webflow page is someone else's template) |
| More functionalities (business, solar, water), part by part, check back | Beat 4 (only one active, rest "uskoro"); Open questions |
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

**Type scale.** Step names are styles, not HTML tags. The page has one HTML `h1`: the hero headline,
set in `display`. Root 16 px.

| Step | Size (clamp) | px at 390 / 768 / 1440 | Used for |
|---|---|---|---|
| `mono` | `clamp(0.8125rem, 0.78rem + 0.1vw, 0.875rem)` | 13 / 13.2 / 13.9 | Chips, data labels, uppercase, tracking 0.06em |
| `body` | `clamp(1rem, 0.95rem + 0.2vw, 1.125rem)` | 16 / 16.7 / 18 | Running text, leading 1.5, max 60ch |
| `h3` | `clamp(1.3125rem, 1.15rem + 0.55vw, 1.625rem)` | 21 / 22.6 / 26 | Crop names, popup title, list descriptions lead |
| `h2` | `clamp(1.75rem, 1.35rem + 1.4vw, 2.5rem)` | 28 / 32.4 / 40 | Kako radi beats, functionality names |
| `h1` | `clamp(2.375rem, 1.6rem + 2.9vw, 4rem)` | 38 / 47.9 / 64 | Beat titles, flow questions |
| `display` | `clamp(3.125rem, 1.5rem + 6.6vw, 8.5rem)` | 50 / 74.7 / 119 | Hero headline only (8.3vw at 1440) |

Smallest neighbour ratio from 320 to 1920 px: h3/body 1.308, h2/h3 1.333, h1/h2 1.357, display/h1 1.316.
All above 1.25. Display and h1 use a light weight (300), tracking -0.02em, leading 1.0, two lines at most
at every width, and may be two-tone (`--ink` line 1, `--sky` line 2). Nothing else is two-tone.

**Faces.** One sans family for display and text plus one monospace for chips: two families at most.
Shortlist in the assets section. Every face must render š č ć ž đ Š Č Ć Ž Đ.

**Buttons.** One primary button per screen: `--leaf` fill, `--night` label in the text face, 16 px medium,
sentence case, a "→" glyph from the font, padding 14 px 20 px, radius 2 px. Animated: it enters after the
headline; on hover and focus the arrow travels 4 px right and the label rolls up and back; press scales to
0.97. Secondary actions are chip-style buttons (below) or `--sky` text links.

**Chips.** Small uppercase monospace, `mono` step, `--night-2` fill, no border, radius 2 px, padding 6 px
10 px, line height at least 1.3 so the marks on Š Č Ć Ž do not clip. Units stay lowercase ("10 m"). Chips carry real things only: data sources and resolution, status
(AKTIVNO, USKORO), honest labels (STVARNI PODACI, PROCJENA, DEMO). Never an eyebrow above a heading.
(The taste skill bans mono labels; Vasilije's decision keeps them, limited to this use.)

**Shape and layout.** Radius 0 px everywhere; 2 px only on buttons and chips. The only circles are the
Earth and the small progress planet. No shadows, glow, gradients (except the scrim), glass blur, outlined
boxes, hairline dividers, pill navigation, emoji, grey boxes or rounded card grids. Surfaces differ by tone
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

**1. Hero (one screen).** On screen: the photoreal Earth, slowly spinning, centre-low and about 70vh
across (110vw on a phone, clipped by its fixed layer so the page never scrolls sideways), night side with city lights toward the text; above it the two-tone `display`
headline, centred (the page's one centred moment); the supporting line; one accent button.
Moves: Earth spin only; headline, line and button enter in sequence once. User: reads, scrolls, or presses
the button (smooth scroll to Beat 4).
Text proposals: headline A "Gdje raste / najbolje?" or B "Crna Gora, / odozgo." (each line at most
14 characters, so two lines fit at 390 px). Line: "Satelitski i terenski podaci, jasno objašnjenje i
granice onoga što se odavde ne vidi." (existing). Button: "Počni →".
Reduced motion: the same Earth as a still image, no entrance, everything visible at once.

**2. Zoom to Montenegro (pinned, about 1.5 screens).** On screen: the Earth turns the Balkans into daylight
and the camera closes in until Montenegro fills most of the screen; the hero text leaves upward; three data
chips appear one by one at zoom thresholds: "SENTINEL-2 · 10 m", "COPERNICUS DEM · 30 m",
"ESA WORLDCOVER · 10 m"; at the end the country outline from `me.json` appears in `--ink`, 2 px.
Moves: scroll scrubs the zoom both ways. User: scrolls.
Text: h1 "Od orbite / do opštine." Line: "Podaci sa satelita, do 10 metara po pikselu." (check against the data
plan before use).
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

**4. Funkcionalnosti (one screen).** On screen: h1 "Funkcionalnosti" and a list of five rows (no cards):
name in `h2`, one line in `body`, a status chip. Montenegro stays behind under an 85% `--night` scrim.
Pointing at the active row shows a preview of the result map in one fixed frame (dealt motion "index with
preview"); on touch the preview sits inline.

| Row | Line (proposal) | Chip |
|---|---|---|
| Pametna poljoprivreda | Gdje vinova loza, maslina i voćke imaju najbolje uslove. | AKTIVNO, button "Otvori →" |
| Solarni potencijal | Koliko sunca dobija krov ili parcela. | USKORO |
| Monitoring kvaliteta vode | Stanje rijeka i jezera sa satelitskih snimaka. | USKORO |
| Poslovna lokacija | Gdje otvoriti kafić, apoteku ili market: potražnja minus konkurencija. | USKORO |
| Ekološka svijest | Promjene šuma i zelenih površina kroz godine. | USKORO |

"Uskoro" rows are not links (`aria-disabled`), keep full-contrast text and show no preview. User: opens
Pametna poljoprivreda. Reduced motion: preview appears without crossfade.

**5. The flow (existing, re-skinned).** Opening Pametna poljoprivreda starts the working flow, full-screen
sections, smooth scroll, no "Next", back links to change a choice. Existing strings stay unless Vasilije
changes them.
- Kultura: h1 "Šta želite saditi?"; photo tiles two wide, square corners, name in `h3`: vinova loza,
  maslina, jabuka, šljiva, kruška, dunja, breskva, plus an "USKORO" tile.
- Opština: h1 "U kojoj opštini?"; map plus list. Back: "Promijeni kulturu".
- Izbor načina: h1 "Šta vam treba?"; two choices "Imam svoju parcelu" / "Pronađi mi najbolja područja".
- Oblaci: a third-party cloud animation (sourced and licensed in Task 2, not drawn by us) closes from left
  and right like theatre curtains; the small Earth in the middle fills a ring as progress; steps
  "Učitavamo podatke", "Povezujemo područja", "Crtamo mapu", "Spremno".
- Rezultat: the map zooms to the municipality and shows suitable areas in the ramp; a click opens the popup:
  factor breakdown, confidence, "Šta satelit ne vidi", one honest-label chip. No result: say so and offer
  "Pogledaj opštinu {X}". Unsuitable places such as the canyon say "not suitable" with the reasons.
Reduced motion: curtains replaced by a still overlay (still Earth, step text, progress bar); the map jumps
to the municipality; the popup appears without motion.

## Reference takeaways

| Site | What we take (technique) | What we do not take |
|---|---|---|
| vasilijes-geosavjet.webflow.io (a clone of BYQ Supply's Webflow template) | Earth behind a huge two-tone headline on near-black; small uppercase mono chips; one bright button with an arrow; the Earth leaving as you scroll, scroll-scrubbed (it uses GSAP) | The Spline scene, BYQ text, logo, mosaic of template screenshots, code, its exact colours and its font (unknown; looks like a neo-grotesk, a guess) |
| grabandgo.pt | Smooth scroll feel (it uses Lenis); a media panel that starts tilted and straightens as you scroll; texts that appear one after another | Orange field, pill "Menu" button, rounded media corners, its Lottie files, photos, text, length |
| marseille.laphase5.com/en/horseshoe/360 | Only the idea of one continuous camera move between places (orbit, Balkans, Montenegro, opština). Our screenshots caught only its loader, so this is from Vasilije's description | The 360 WebGL viewer, audio, buildings, every asset. He said it is not what he wants |

## Libraries and assets shortlist

Candidates only. Task 2 verifies each and records it in `design/ASSETS.md` (URL, licence, attribution text,
date). Anything without a written licence is rejected.

| Need | Candidates | Must verify |
|---|---|---|
| Smooth scroll | Lenis | Licence (MIT?), can be switched off for reduced motion |
| Scroll timeline | GSAP 3 + ScrollTrigger | The "standard no-charge" licence terms and any use limits |
| 3D Earth | three.js sphere; three-globe / globe.gl; our own Spline scene from licensed textures | Licences; frame rate on a normal laptop; still-image export for the fallback |
| Earth textures (day, night lights, clouds) | NASA Visible Earth Blue Marble and Black Marble; Solar System Scope textures | Licence and credit wording; size at 4K or less |
| Montenegro at the end of the zoom | Our own Sentinel-2 composite from Google Earth Engine; EOX Sentinel-2 cloudless; NASA GIBS | Copernicus attribution; EOX licence differs by year (some non-commercial); about 150 m per pixel or finer |
| Cloud curtain | A LottieFiles cloud animation with lottie-web or dotlottie-web; a stock cloud video loop (Pexels, Pixabay); a three.js cloud example | Per-file licence, file size, can it follow real progress, works mirrored left and right |
| Satellite model (only if kept) | NASA 3D Resources; a CC BY model on Sketchfab | Licence, size |
| Fonts | Sans: Stack Sans Headline + Text (dealt by the taste skill), Host Grotesk, Hanken Grotesk. Mono: IBM Plex Mono, Martian Mono, JetBrains Mono. Avoid Inter, Geist, Space Grotesk (default look of generated sites) | OFL; on Google Fonts and in Figma; š č ć ž đ and capitals; weight 300 |
| Crop photos | Wikimedia Commons, Openverse, Unsplash | Licence and credit per photo |
| Map | MapLibre GL (already in `web/`) | Licence line in ASSETS.md |

## Open questions for Vasilije

1. Hero headline: A "Gdje raste / najbolje?", B "Crna Gora, / odozgo.", or your own words?
2. `CLAUDE.md` asks for a satellite circling the planet; your Webflow page has none. Keep a satellite?
3. "api for models": did you mean 3D models (the Earth, a satellite) from sites like Spline or Sketchfab,
   or something else?
4. Ekološka svijest: what should it do? The line in Beat 4 is my guess.
5. The four "uskoro" lines (solar, water, business, ecology): are they what you have in mind?

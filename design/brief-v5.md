# Design brief v5: one site, five different worlds (Vasilije, 2026-10-31)

Source: Vasilije's message after Gate 2 round 3 + his folder `Layouts, pallets, designs/` + his simulation folder
`C:\Users\Korisnik\Desktop\Desktop\1. UDG - Fakultet\Projects\GIS BIZNIS + AI prezentacija` (SIMULACIJA.html,
Savjetnik GIS (demo)_2.html, PREZENTACIJA.html). Status: DRAFT, nothing approved yet.

## 1. Navigation order (changed)

1. Pametna poljoprivreda
2. Poslovna lokacija (moved next to agriculture)
3. Solarni potencijal
4. Monitoring kvaliteta vode
5. Ekološka svijest (last)

## 2. Rule: one world per section

- Pametna poljoprivreda keeps everything approved so far: blue, green, black, space intro with the Earth, the satellite,
  the curtain, the photos of crops. This is also the landing/intro of the whole site.
- Every other section is a small website of its own for a different group of people: own palette, own layout, own
  background, own motion. They share only: the top navigation (same order and position), the GEO helper, the honest
  labels (stvarni podaci / procjena / demo), Bosnian text, and the rules below.
- Rules that never change: no neon or glow, no emoji icons, no grey boxes, no template look, no rainbow charts,
  colour-blind-safe map ramps, text contrast at least 4.5:1, distances labelled "vazdušna udaljenost, ne po putu".
- Backgrounds: photographs of Montenegro (nature, water, cities), not the Earth. Downloaded photos are credited in
  `design/ASSETS.md` (collection: `C:\geosavjet-data\raw\photos-web\CREDITS.md`).

## 3. Per-section direction (Claude's choices, to be approved)

Colours were sampled from Vasilije's palette images (exact pixel values).

| Section | Audience | Palette | Layout source | Background photo | Feel |
|---|---|---|---|---|---|
| Poslovna lokacija | managers, business people | deep blue `#0F2A6B`, pure white `#FFFFFF`, bubblegum pink `#FF8FB8`, pale sky `#DCE9FF` (Vasilije's "deep blue, white, bubblegum pink") | `Layout_design2` (white rounded frame, big irregular-shaped image panels, title block top-left, small "product" panel bottom-right) | Podgorica/Budva/Kotor city view, dusk | clean, confident, map is the hero |
| Solarni potencijal | investors, house owners, municipalities | plum `#613D57`, burgundy `#924147`, rose `#E7BAB5`, blush `#EBD2CE`, dusty rose `#B58585` (palette 1) | `Layout_design1` (centred big heading, side tags, layered hills at the bottom, CTA bottom centre; panel rows on the hills instead of turbines) | sunlit karst plateau or Zeta plain at golden hour | soft, glassy, warm, like the "Lotus" reference |
| Monitoring kvaliteta vode | municipal staff, ecologists, tourism | near-black `#050F10`, aqua `#61C0D2`, teal `#458A8F`, light aqua `#6FD8DB`, off-white `#F0F0F0` (palette 2) | `Layout_design1_example` (Norvane-style: giant marquee name across a dark photo, mono micro-labels at the corners) | Skadar Lake or Piva, toned dark teal | dark, technical, calm |
| Ekološka svijest | everyone, the story page | green + cream with a subtle burgundy: forest `#1F4D3A`, moss `#8FA67A`, cream `#F4EDD8`, burgundy `#7A2230` (new, Claude's invention) | scroll-story, full-bleed photo per slide with a calm text column; no Earth | Biogradska Gora, Durmitor, Tara, Lovćen, mist over forest | editorial, warm, trustworthy |

Palette mixes Vasilije also liked and that can be reused as accents: deep blue + white + bubblegum pink; sky blue +
white + hot pink; green + cream + burgundy.

## 4. Poslovna lokacija: show the surroundings (replaces the pure hexagon picture)

Problem named by Vasilije: people must see the surroundings (streets, buildings, what is around) so they know where
they would open. New design:
- A real map viewing layer under our scoring layer: streets, buildings, labels, and a satellite switch. Hex scores are
  drawn semi-transparent over it so the map stays readable; the top 3 are lettered A, B, C as in his simulation.
- Source of the viewing layer (needs a decision before code): preferred OpenFreeMap vector tiles (OSM data, free, no
  API key) for streets and buildings; optional satellite switch from a free source whose terms allow our use (to be
  verified: Esri World Imagery and EOX Sentinel-2 cloudless both have conditions). Keys may never be in the frontend.
- From his simulation (SIMULACIJA.html, scene "dostava na primorju"): three KPI figures in the header, map with lettered
  candidates and reach circles (our catchment radius, labelled "vazdušna udaljenost, ne po putu"), a legend, button
  row for scenarios, and a right-hand panel that shows step by step how the result was reached. In GeoSavjet this panel
  is called "Kako smo došli do ocjene": the real steps (broj ljudi u krugu, konkurenti, ocjena) ticking off one by one.
  It is a calculation, NOT an AI agent, and is labelled so. His simulation page itself says "demo".
- From his chooser (Savjetnik GIS demo): pick the city, pick a question, read the answer.
- Surroundings card per candidate: names of nearby real places from OSM (faculties, bus stops, offices), distance in
  metres (straight line), what the map cannot see.

## 5. GEO becomes a character

A small round robot with the Earth as its body, Saturn-like rings around it and a little console in one hand: a
tutor, not just the letters "GEO". It lives bottom-left (icon, about 56 px) and in the panel header (about 96 px).
- Palette follows the section it appears in (its ring and console take the section accent), the body stays an
  Earth ball so it is recognisable everywhere.
- States: idle (ring turns very slowly), listening, thinking (ring speeds up, console blinks), answering, refusing
  (ring stops, a calm line), error. One motion per state, transform and opacity only, none under reduced motion.
- Honest: it is a helper that answers only from sourced documents; the refusal line stays the same.
- Drawn in Figma as a component with variants (state × section accent), exported as SVG for code.

## 6. Ekološka svijest changes

- No Earth. Background = full-bleed Montenegro photos that change with the slide, cross-fade, slow push-in.
- Data layers (njive, voda, šuma) still appear on top of the photo as simple overlays at the right moments.
- Motion spec section 14 in `motion.md` is amended: the travelling background object is the photo sequence plus layers,
  not the Earth. Free scroll, phone lighter, reduced motion unchanged.
- Slides already drawn on the old Earth look (1, 4, 6, 10) are obsolete and will be redrawn.

## 7. Figma budget and how we proceed

- `whoami` on 2026-10-31 shows the same account as before (scepanovic7001, View seat, Starter). File key is the same
  `c7sXKuhDvDkeoen0rP1v7H` (this is the "Copy - Copy" link). Budget there: 19 of 20 calls used.
- Figma allows 3 sharings for Vasilije's plan; he has used them (701, 7001, 1806). A new account would not see the old
  files unless they are copied (see answer in chat), so old designs stay the reference and local specs hold the rest.
- Plan: do the new worlds as static HTML design previews (design only, not app code) that Vasilije opens in the
  browser and approves, and use the few Figma calls for the GEO character and one overview frame, if the month resets
  or a new account is connected. UI app code still starts only after he approves the looks.

## 8. Round 5 (2026-10-31): previews replace Figma, bans, satellite GEO

- Vasilije's feedback: the Figma v2 screens looked AI-made. His ban list is now in `CLAUDE.md` section 1 (no glass, no soft
  radius, no pure white, no Inter/Geist/Space Grotesk, no short negation sentences, and so on).
- Rule he gave: colours from the palette images, hero layout from the layout images, then compare with the "_example" images.
- Worlds are redone as static HTML previews in `design/previews/` (solarni, voda, poslovna, ekoloska, geo). Figma is kept for the final handoff.
- Fonts: Solarni Bricolage Grotesque, Voda Archivo (expanded), Poslovna Schibsted Grotesk, Ekološka Fraunces + Newsreader.
- Poslovna ground is a cool paper `#E9EEF9` (not pure white); shapes use sharp diagonal chamfers, not soft radii.
- GEO is the satellite from `Layouts, pallets, designs/GEO_rag.jpg`, redrawn as `design/geo-character/geo-sat.svg` (same peach body,
  blue wings, antenna dish, blush). Wings, dish and blush take the section accent. Hover: wings open, wide smile, eyes follow the
  pointer, dish wiggles. Click: three signal arcs leave the dish. States: listening, thinking, answering, refusing, error.
  The old robot (`geo.svg`) stays in the folder as history.

# GeoSavjet in Figma

Status: design Task 3 (Figma foundations) built 2026-10-30; design Task 4 (screens) built 2026-10-30 in the
new-account copy (section "Screens" below). Neither is approved by Vasilije yet. Source of every value: `design/brief.md` (Gate 1, 2026-10-29).

- File: "GeoSavjet design", https://www.figma.com/design/nfq4TiVD86HJXM1uk1zkLE
- File key: `nfq4TiVD86HJXM1uk1zkLE`. Plan: Starter (team 1503574713498835684), seat "View".

## Starter-plan limits (affect how the file is built)

1. **One mode per variable collection.** Responsive values cannot be modes. Each breakpoint is its own
   collection with the same variable names (`Responsive / Desktop 1440`, `/ Tablet 768`, `/ Phone 390`),
   and text styles come in a `Desktop/` and a `Phone/` set, each bound to its own collection.
2. **Figma MCP call limit.** The limit was reached at the end of Task 3. Task 4 must budget its calls
   (batch work into few, large `use_figma` calls) or wait for the limit to reset.

## Pages

| Page | Node | Content |
|---|---|---|
| Page 1 | `0:1` | Empty, left untouched (it was in the file before Task 3) |
| Foundations | `4:2` | One frame `Foundations` (`7:2`, 1440 wide): header `7:3`, colour `7:15`, type scale `7:89`, contrast `7:141`, space and radius `7:249`, components with every state as instances `8:7` (option bar desktop `8:125`, phone `8:148`) |
| Components | `4:3` | The main components (below). Build screens from instances of these |

Direct links: Foundations https://www.figma.com/design/nfq4TiVD86HJXM1uk1zkLE?node-id=7-2 ;
Components https://www.figma.com/design/nfq4TiVD86HJXM1uk1zkLE?node-id=4-14

## Variable collections

| Collection | Id | Contents |
|---|---|---|
| Primitives | `VariableCollectionId:3:2` | `color/night` #05090F, `color/night-2` #0F1722, `color/ink` #E8EEF3, `color/sky` #7DAFE8, `color/leaf` #A3E35C, `color/unsuitable` #2A3342, `color/ramp/1..5` #3366A0 #2F8E9F #36AE8E #86D4AE #E2F6EC. Hidden from pickers (scopes empty); code syntax `var(--night)` etc. |
| Color | `VariableCollectionId:3:14` | Semantic aliases: `bg/page`, `bg/raised`, `bg/accent`, `text/primary`, `text/secondary`, `text/accent`, `text/on-accent`, `border/interactive`, `border/focus`, `indicator/selected`, `indicator/separator`, `map/ramp-1..5`, `map/unsuitable`, `map/hatch`, `map/outline` |
| Responsive / Desktop 1440 | `VariableCollectionId:3:34` | `type/{mono,body,h3,h2,h1,display}/size` and `/line-height` (px), `type/{h1,display}/line-height-marks` (1.15), `layout/margin` 32, `layout/section-gap` 160 |
| Responsive / Tablet 768 | `VariableCollectionId:3:51` | Same names: sizes 13.2 / 16.7 / 22.6 / 32.4 / 47.9 / 74.7, margin 24, section gap 128 (assumption) |
| Responsive / Phone 390 | `VariableCollectionId:3:68` | Same names: sizes 13 / 16 / 21 / 28 / 36.9 / 50, margin 16, section gap 96 |
| Space | `VariableCollectionId:3:85` | `space/0,2,4,6,8,10,12,14,16,20,24,32,44,48,64,96,160`; `radius/none` 0, `radius/control` 2; `size/tap-min` 44, `size/stroke-edge` 1, `size/stroke-focus` 2, `size/underline` 2 |
| Typeface | `VariableCollectionId:3:109` | `font/sans` Host Grotesk, `font/mono` JetBrains Mono, `weight/light/regular/medium`, `type/button/size` 16, `type/button/line-height` 20 |

Size variables carry the brief's `clamp()` as their web code syntax.

## Text styles (19)

`Desktop/` and `Phone/`: `display`, `display marks`, `h1`, `h1 marks`, `h2`, `h3`, `body`, `link`, `mono`;
plus `Shared/button`. Font family, weight, size and line height are bound to variables. Tracking:
display and h1 -2%, mono +6%. `marks` styles use leading 1.15 for line pairs with Š Č Ć Ž. Mono does not
force capitals: write capitals in the text, units stay lowercase ("ANALIZA · 20 m").

## Components (page Components, `4:3`)

| Component | Set id | Variants (ids) | Properties |
|---|---|---|---|
| Button/Primary | `4:14` | State=Default `4:4`, Hover `4:7`, Focus `4:10` | Label (text) |
| Chip | `4:15` | single component | Label (text) |
| Tag | `4:21` | Status=Uskoro `4:17`, Aktivno `4:19` | |
| Chip button | `5:16` | Input=Pointer/Touch x State=Default/Focus: `5:4`, `5:7`, `5:11`, `5:14` | Label (text) |
| Text link | `5:24` | State=Default `5:17`, Hover `5:19`, Focus `5:21` | Label (text) |
| Option bar/Item | `5:43` | State=Default/Selected/Uskoro x Breakpoint=Desktop/Phone: `5:25`, `5:27`, `5:30`, `5:34`, `5:36`, `5:39` | Label (text) |
| Option bar/Separator | `5:46` | Breakpoint=Desktop `5:44` (1 x 32.5), Phone `5:45` (1 x 26.25) | |
| Headline/Display | `6:10` | Breakpoint=Desktop `6:4`, Phone `6:7` | Line 1, Line 2 |
| Section header | `6:17` | Breakpoint=Desktop `6:11`, Phone `6:14` | Line 1, Line 2, Show line 2 |
| Map legend/Swatch | `6:36` | Kind=Ramp 1..5 `6:18`..`6:22`, Nije pogodno `6:23`, Nema podataka `6:34` | |
| Map legend | `6:37` | single component (instances of the swatches) | |
| Satellite | `6:67` | Size=24 `6:65`, Size=48 `6:66` (image fill: frame 1 of `design/spikes/earth-scroll/public/sprites/landsat8-24.png`, NASA 3D Resources, see ASSETS.md) | |

Each component's description in Figma carries its contrast numbers and motion notes for the build.

## Task 4 file (new account)

- File: "GeoSavjet design (Copy)", https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/GeoSavjet-design--Copy-
- File key: `TdJXJkcQxKiJUKggVzuqFl`. Duplicate of the foundations file above (node ids may differ; find by name).
  The old file `nfq4TiVD86HJXM1uk1zkLE` is retired and is not touched.

Starter plan here too: at most 3 pages, so the empty "Page 1" (`0:1`) was renamed "Screens" (nothing deleted).
Pages: Screens `0:1`, Foundations `4:2`, Components `4:3`. Component and variable ids are the same as in the old
file (table above).

## Screens (design Task 4, 2026-10-30, not yet approved by Vasilije)

Page "Screens". Desktop frames are 1440 wide (x 0), phone frames 390 wide (x 1600), one row per screen.
Inline screenshots taken during the build are in `design/figma-shots/task4/` (file names say when a shot
predates a fix). Critique: `design/archive/critique-screens.md`.

| Screen | Desktop 1440 | Phone 390 |
|---|---|---|
| Hero A (centred, Earth centre-low) | [2006:16](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2006-16) | [2006:48](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2006-48) |
| Hero B (left headline, Earth off the right edge) | [2006:32](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2006-32) | [2006:64](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2006-64) |
| Zoom do Crne Gore | [2007:50](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2007-50) | [2007:75](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2007-75) |
| Kako radi (tilted panel) | [2007:100](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2007-100) | [2007:139](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2007-139) |
| Funkcionalnosti (option bar) | [2007:191](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2007-191) | [2007:249](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2007-249) |
| Kultura | [2008:170](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2008-170) | [2008:239](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2008-239) |
| Opština | [2008:286](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2008-286) | [2008:398](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2008-398) |
| Izbor načina | [2008:487](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2008-487) | [2008:531](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2008-531) |
| Oblaci (curtain) | [2009:308](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2009-308) | [2009:315](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2009-315) |
| Rezultat | [2009:322](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2009-322) | [2009:392](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2009-392) |
| Popup | [2009:450](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2009-450) | [2009:502](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2009-502) |

Local components added on Screens (left of the frames): `Top bar/Desktop` 2006:2, `Top bar/Phone` 2006:9,
`Crop tile` 2007:46 (text property "Naziv"). Everything else is an instance of the Components page.

Imagery in the frames is a low-resolution preview (a few KB each, embedded in the build script, no extra call),
named on its layer:
- Earth: our orthographic render of NASA Blue Marble (day) and Black Marble (night) with no cloud layer (Gate 1b).
  The spike stills `earth-hero-*.webp` carry clouds, so they were not used for the hero.
- Montenegro: the spike still `earth-montenegro-desktop.webp` (Copernicus Sentinel-2 mosaic, Natural Earth outline).
- Curtain: crop of the NASA Blue Marble cloud texture `earth_clouds_4k.jpg` (public domain), left and right.
- Rezultat: real scores of `web/public/data/suitability/vinova_loza/podgorica` (20 m), coloured with the brief ramp
  (bins 60-64, 65-69, 70-74, 75-79, 80+; below 60 "nije pogodno" with hatch; no data empty), outline from
  `boundaries.json`. The bins are a design proposal.
- Opština map: the 23 opštine of `web/public/data/boundaries.json` (geoBoundaries, ODbL) as editable vectors.
- Crop photos: not licensed yet; tiles show "fotografija: čeka licencu".

## Screens v2 (Gate 2 round 1, 2026-10-30, after Vasilije's feedback; not yet approved)

Source: `design/brief.md` "Decisions at Gate 2, round 1". New frames sit in their own columns (desktop x 4300, phone
x 5900) on the same rows as the frames they replace. Replaced frames keep their content and carry a "(zamijenjeno)"
suffix; Hero B carries "(verworfen)". Nothing was deleted. Shots: `design/figma-shots/task4-r2/` (and the superseded
fix round 1 in `design/figma-shots/task4-fix/`).

| Screen | Desktop 1440 | Phone 390 | Replaces |
|---|---|---|---|
| Hero A v2 (Nunito, sharp Earth, stars) | [2019:484](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2019-484) | [2019:500](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2019-500) | Hero A, Hero B |
| Opcije (Funkcionalnosti + Kultura) | [2019:516](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2019-516) | [2019:577](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2019-577) | Funkcionalnosti, Kultura |
| Opština v2 | [2020:565](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2020-565) | [2020:664](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2020-664) | Opština |
| Izbor načina v2 | [2020:766](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2020-766) | [2020:796](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2020-796) | Izbor načina |
| Oblaci v2 | [2020:830](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2020-830) | [2020:841](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2020-841) | Oblaci |
| Rezultat v2 (large terrain map) | [2022:703](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2022-703) | [2022:801](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2022-801) | Rezultat |
| Popup v2 | [2022:885](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2022-885) | [2022:1009](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2022-1009) | Popup |
| Popup v2, nije pogodno (kanjon) | [2022:1119](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2022-1119) | [2022:1215](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2022-1215) | canyon popup of fix round 1 |
| Rezultat, nema rezultata (fix round 1; text now Nunito, but the black background is not yet moved to the v2 look) | [2013:419](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2013-419) | [2013:470](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2013-470) | new state |
| Font test (Host Grotesk, Rubik, Nunito, Outfit, Figtree) | [2019:473](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2019-473) | | |

Unchanged and still current: Zoom do Crne Gore, Kako radi (fix round 1 changes to them were not made; see critique).

Decisions taken in this round:
- **Font:** variable `font/sans` changed from Host Grotesk to **Nunito** (OFL), so all 19 text styles and every
  frame follow; mono stays JetBrains Mono. Nunito was the roundest of the four candidates; all four render
  š č ć ž đ Š Č Ć Ž Đ in Figma. The top-bar wordmark is Nunito Medium.
- **Result ramp:** primitives `color/ramp/1..5` = `#3E5FB0`, `#1C9E98`, `#3DBB6E`, `#9ED93E`, `#F6EC6A` (livelier,
  viridis-type, lightness rises at every step). dataviz validator (dark, on `#05090F`): CVD separation PASS (worst
  adjacent ΔE 8.3 protan), contrast PASS; normal-vision floor 12.1 between steps 2 and 3 (below 15: carried by the
  lightness step, zone outlines and the legend); the lightness-band and chroma checks apply to categorical palettes
  only. Unsuitable stays dark with a `--sky` hatch.
- **Phone option bar:** two lines (Pametna poljoprivreda | Solarni potencijal / Monitoring kvaliteta vode | Poslovna
  lokacija | Ekološka svijest), no separator at the break, label **12 px**: the largest size at which both lines fit
  358 px (16 down to 12 tested). This is below the 16 px body floor; see critique.
- **Images** (uploaded once with upload_assets, generated by script, each at most 300 KB): hero and flow-scene
  backgrounds (orthographic render of NASA Blue Marble + Black Marble, no clouds, procedural white and yellow star
  dots), cloud curtain (NASA Blue Marble cloud texture at native resolution, blue-white), Podgorica terrain base
  (Copernicus Sentinel-2 mosaic colour times a hillshade of the Copernicus DEM 20 m grid) and the zones overlay
  (real vinova loza scores, 20 m, outlined). They sit in an asset strip left of the frames (x -3400).

## Screens v3 (Gate 2 round 2, 2026-10-31; not yet approved)

Source: `design/brief.md` "Decisions at Gate 2, round 2". Columns: desktop x 7500, phone x 9100. Replaced v2 frames
were renamed "(zamijenjeno)"; nothing was deleted. Shots: `design/figma-shots/task4-r3/`.

**The variables changed globally**, so every older frame (v1, v2) now also shows the new palette:
`color/night` #02070A, `color/night-2` #0B1822, `color/sky` = electric blue #0297DE (secondary text, links,
separators), `color/leaf` = cantaloupe #FC734D (key action, selected state, highlight), `color/ramp/1..5` =
#2A5DA8 #0F86C8 #3FA9DA #FC8A63 #FED0B5. Contrast on #02070A: ink 17.31, blue 6.25, cantaloupe 7.42, night text on
cantaloupe 7.42 (ink on blue is only 2.77, so blue is never a text background). Ramp, dataviz validator (dark,
#02070A): CVD separation PASS, contrast vs surface PASS, lightness rises at every step; normal-vision floor 10.5
between steps 2 and 3 (below 15: carried by lightness, outlines and legend).

| Screen | Desktop 1440 | Phone 390 |
|---|---|---|
| Hero A v3 | [2032:1087](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1087) | [2032:1103](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1103) |
| Zoom v3 (sharp Montenegro) | [2032:1119](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1119) | [2032:1144](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1144) |
| Kako radi v3 (glass panel) | [2032:1169](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1169) | [2032:1215](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1215) |
| Opcije v3 (glass crop tiles) | [2032:1243](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1243) | [2032:1329](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2032-1329) |
| Opština v3 | [2033:1284](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1284) | [2033:1431](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1431) |
| Izbor načina v3 (vineyard background) | [2033:1567](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1567) | [2033:1646](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1646) |
| Oblaci v3 | [2033:1715](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1715) | [2033:1726](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1726) |
| Rezultat v3 | [2033:1736](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1736) | [2033:1798](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1798) |
| Popup v3 | [2033:1860](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1860) | [2033:1950](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-1950) |
| Popup v3, nije pogodno (kanjon) | [2033:2040](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-2040) | [2033:2102](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-2102) |
| Rezultat, nema rezultata v3 | [2033:2164](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-2164) | [2033:2248](https://www.figma.com/design/TdJXJkcQxKiJUKggVzuqFl/?node-id=2033-2248) |

New local components: `Top band v3/Desktop` 2032:977 and `Top band v3/Phone` 2032:1008 (locked band after
"Počni": solid midnight, 1 px electric-blue line, option bar; phone bar on three lines at 16 px),
`Crop tile glass` 2032:1040 (blurred crop photo, --night 42% glass, 1 px light edge, radius 2, background blur).
Satellite x per step: Opcije 180 / 24, Opština 700 / 170, Izbor načina 1220 / 316 (desktop / phone).

Note for the build: translucent paints bound to a colour variable lost their opacity in the plugin API, so glass
fills are raw translucent colours (ink 9%, night 74%) and the tile glass uses node opacity. In code these are
CSS `color-mix()` / `rgb(from var(--night) r g b / 0.74)` on the tokens.

## Call log (new account)

Budget: 20 MCP calls per month on this View seat; Task 4 implementer cap 14, controller reserve 6. Every Figma MCP
call except `whoami` and `create_new_file` counts, errors included.

- 0/14 (2026-10-30, session restart): honest tally from the implementer's own transcript: no Figma MCP call made yet.
- 1/14 (2026-10-30): create_session on TdJXJkcQxKiJUKggVzuqFl. OK, session ec0ffde6-f6db-439d-8206-d8e7d5f81dc8.
- 2/14 (2026-10-30): use_figma read-only discovery. OK: pages Page 1/Foundations/Components; 108 variables, 19 text styles, 12 component sets/components; ids identical to the old file.
- 3/14 (2026-10-30): use_figma build Hero A/B. ERROR before any node was made: "The Starter plan only comes with 3 pages" (createPage). Fix: rename the empty "Page 1" (0 children) to "Screens" instead of creating a page.
- 4/14 (2026-10-30): use_figma build. OK: renamed empty "Page 1" (0:1) to "Screens"; top bar components 2006:2, 2006:9; Hero A D 2006:16, Hero B D 2006:32, Hero A P 2006:48, Hero B P 2006:64; inline screenshots checked (double arrow on button, Hero B line 2 centred: fix next call).
- 5/14 (2026-10-30): use_figma build. OK: hero fixes (label "Počni", Hero B left-aligned); Crop tile component 2007:46; Zoom D 2007:50, Zoom P 2007:75, Kako radi D 2007:100, Kako radi P 2007:139, Funkcionalnosti D 2007:191, Funkcionalnosti P 2007:249. Inline shots: tile photo collapsed, satellite overlaps h1 (fix next call).
- 6/14 (2026-10-30): use_figma build. OK: tile/satellite fixes; Kultura D 2008:170, Kultura P 2008:239, Opština D 2008:286 (real 23-opština map from boundaries.json), Opština P 2008:398, Izbor načina D 2008:487, Izbor načina P 2008:531. Only 5 inline shots return per call (Izbor P unseen). Podgorica leaf fill too large (fix next call).
- 7/14 (2026-10-30): use_figma build. OK with one error: Oblaci D 2009:308, Oblaci P 2009:315, Rezultat D 2009:322 (real Podgorica vinova loza scores), Rezultat P 2009:392, Popup D 2009:450, Popup P 2009:502; Podgorica selection changed to sky 35% + leaf 2 px edge. Error inside the call: curtain JPEG grayscale "Image type is unsupported" (fix: RGB JPEG). Popup header row collapsed; legend caption in link style.
- 8/14 (2026-10-30): use_figma fixes + checks. OK: RGB cloud curtain on Oblaci D/P, popup header row, legend caption style, 16 phone tile captions; inline shots of Oblaci D/P, Funkcionalnosti P, Izbor P, Popup D. Building stopped here (8 used, 6 of the implementer cap unused).
- 9/14 (2026-10-30, fix round 1): use_figma. OK: Oblaci phone new blue-white cloud crop + 4-step list on a 70% --night scrim; "Procjena iz satelitskih snimaka i digitalnog modela terena." on Rezultat D/P; chips OCJENA · PROCJENA / SNIMCI I TEREN · STVARNI PODACI (Rezultat), SATELITSKI SNIMCI · STVARNI PODACI (Popup); "11.855"; Popup phone map visible; Izbor no pre-selection; source lines in body style. Inside-call error: desktop cloud image "Invalid base64 string" (old crop stays; retry next call). Rezultat phone chip row overlaps map (fix next call).
- 10/14 (2026-10-30, fix round 1): use_figma. OK: new frames "Rezultat, nema rezultata" D 2013:419 / P 2013:470 (Vinova loza, Žabljak, nearest Pljevlja, real data), "Popup, nije pogodno (kanjon)" D 2013:521 / P 2013:548; Rezultat phone overlap fixed. Inside-call error again: desktop cloud base64 invalid (hand-copied base64 is unreliable; next call reuses the phone cloud image already in the file). Canyon marker outside the hatch (fix next call).
- 11/14 (2026-10-30, fix round 1): use_figma. OK: Crop tile is now typographic (h2 name + mono region line "sjever" / "primorje" / "sjever i primorje" / USKORO; no box, no photo placeholder), 28 instances updated; phone option bar rebuilt on two lines (row 1 Pametna poljoprivreda | Solarni potencijal, row 2 Monitoring kvaliteta vode | Poslovna lokacija | Ekološka svijest, no separator at the break), label size 12 px (the largest size where both lines fit 358 px), pinned under the top bar on Kultura P, Opština P, Izbor načina P; desktop curtain uses the blue-white cloud image; canyon marker moved into the hatch.
- Tally check (2026-10-30, after the 5-hour limit reset): 11 calls used on this account; no call was made after call 11. Fix round 1 is superseded by Gate 2 round 1 (design/brief.md). Round-2 cap: 5 more calls (16 at most).
- 12/16 (2026-10-30, Gate 2 round 1): upload_assets count 8 on page Screens (0:1): sharp Earth+stars hero D/P, Earth+stars scene D/P, cloud curtain D/P, Podgorica terrain base, zones overlay (all generated by script, each <= 300 KB, POSTed with curl).
- 13/16 (2026-10-30, Gate 2 round 1): use_figma. OK: font specimen 2019:473 (Rubik, Nunito, Outfit, Figtree all render š č ć ž đ Š Č Ć Ž Đ; all available in Figma); asset strip named; Hero A v2 D 2019:484 / P 2019:500 (sharp Earth + white/yellow stars); Opcije D 2019:516 / P 2019:577 (black option band, space scene, satellite, typographic crop list); replaced frames renamed (zamijenjeno) / Hero B (verworfen). Phone Opcije band too short (fix next call).
- 14/16 (2026-10-30, Gate 2 round 1): use_figma. OK: Opcije phone band fixed; Opština v2 D 2020:565 / P 2020:664, Izbor načina v2 D 2020:766 / P 2020:796 (space scene under a black option band), Oblaci v2 D 2020:830 / P 2020:841 (sharp NASA clouds at native resolution). Inside-call error (first time): font/sans switch to Nunito needs all fonts in the file loaded ("unloaded font Noto Sans Medium ..."); retry next call with a load-and-retry loop.
- 15/16 (2026-10-30, Gate 2 round 1): use_figma. OK: font/sans = Nunito (load-and-retry worked; all 19 text styles now Nunito + JetBrains Mono); primitives color/ramp/1..5 set to the livelier ramp #3E5FB0 #1C9E98 #3DBB6E #9ED93E #F6EC6A; old Rezultat/Popup/canyon frames renamed (zamijenjeno). Inside-call error (first time): 6 new map frames half-built, "Can only set layoutPositioning = ABSOLUTE if the parent node has layoutMode !== NONE"; rebuild next call without absolute positioning.
- 16/16 (2026-10-30, Gate 2 round 1): use_figma. OK: rebuilt Rezultat v2 D 2022:703 / P 2022:801, Popup v2 D 2022:885 / P 2022:1009, Popup v2 nije pogodno (kanjon) D 2022:1119 / P 2022:1215 (large terrain map, zones outlined, zoom + / -, layer switch, legend, livelier ramp, honest labels). Round cap reached; no further calls.
- Tally check (2026-10-31, Gate 2 round 2 start): 16 calls used on this account; none after call 16. Round-2 cap: 4 calls (17-20), the last on this account.
- 17/20 (2026-10-31, Gate 2 round 2): upload_assets count 20: 9 script images (v3 hero D/P, scene D/P with smaller secondary Earth, curtain D/P in the new palette, sharp Montenegro D/P from our Sentinel-2 mosaic at native resolution, zones overlay in the new ramp) + 11 user-supplied photos (crops, vineyard, Montenegro landscapes).
- 18/20 (2026-10-31, Gate 2 round 2): use_figma. OK: palette in variables (night #02070A, night-2 #0B1822, sky = electric blue #0297DE, leaf role = cantaloupe #FC734D, ramp #2A5DA8 #0F86C8 #3FA9DA #FC8A63 #FED0B5); components Top band v3/Desktop 2032:977, Top band v3/Phone 2032:1008 (3 lines at 16 px), Crop tile glass 2032:1040; frames Hero A v3 D 2032:1087 / P 2032:1103, Zoom v3 D 2032:1119 / P 2032:1144, Kako radi v3 D 2032:1169 / P 2032:1215, Opcije v3 D 2032:1243 / P 2032:1329. Inside-call errors (first time): phone tiles moved a child inside an instance ("cannot be overridden in an instance"); glass and tile overlay rendered opaque (paint opacity on variable-bound fills was lost).
- 19/20 (2026-10-31, Gate 2 round 2): use_figma. OK, no errors: glass made translucent (raw translucent fills + background blur; variable-bound paints lose their opacity), tile overlay via node opacity, phone tiles rebuilt; Opština v3 D 2033:1284 / P 2033:1431 (glass list, satellite at x 700 / 170), Izbor načina v3 D 2033:1567 / P 2033:1646 (vineyard photo background, glass choices, satellite x 1220 / 316), Oblaci v3 D 2033:1715 / P 2033:1726, Rezultat v3 D 2033:1736 / P 2033:1798, Popup v3 D 2033:1860 / P 2033:1950, Popup v3 kanjon D 2033:2040 / P 2033:2102, Rezultat nema rezultata v3 D 2033:2164 / P 2033:2248.
- 20/20 (2026-10-31, Gate 2 round 2): use_figma, last call. OK: translucent selection fills on the v3 maps (Podgorica, Pljevlja), source line moved on the v3 result maps; verification shots. THIS ACCOUNT'S MONTHLY FIGMA MCP BUDGET IS EXHAUSTED (20 of 20); every further call needs the new account and a duplicate of this file.

## Round 3 (new account, file `c7sXKuhDvDkeoen0rP1v7H`, 2026-10-31)

Seat check: `whoami` shows "Vasilije Šćepanović's team", Starter plan, seat View (same as before: 20 MCP calls per month).
Session `469f1512-b938-4d89-a5a9-d50005addd03`. Changes were made in place on the duplicate; the old account keeps v3 untouched.

| Screen (v4) | Desktop 1440 | Phone 390 |
|---|---|---|
| Opština, Središnji region (Podgorica, `paisajes4`) | 2033:1284 | 2033:1431 |
| Opština, Primorski region (Budva, `paisajes`) | 4006:1900 | 4006:2038 |
| Opština, Sjeverni region (Kolašin, `paisajes5`) | 4006:2154 | 4006:2292 |
| Rezultat (`paisajes4`, blur 22, GEO icon) | 2033:1736 | 2033:1798 |
| Popup (map 1376 x 1029, card 560 px, GEO icon) | 2033:1860 | 2033:1950 |
| Popup, nije pogodno (kanjon; `paisajes5`) | 2033:2040 | 2033:2102 |
| Rezultat, nema rezultata (`paisajes3`) | 2033:2164 | 2033:2248 |
| GEO Savjetnik, otvoren (new) | 4008:2062 | 4008:2183 |

New component `GEO/Ikona (Savjetnik)` 4007:2058 (56 px glass circle, cantaloupe 1.5 px ring, text "GEO"). Satellite: 24 px on desktop
frames, removed from phone frames (motion.md section 13). Uploaded photos: `montenegro_paisajes5` hash 92d311ca, `montenegro_paisajes4` hash 7c2432d6.
Known leftovers: the open desktop panel covers the layer switch and zoom buttons at the map's top-left while open (it is an
overlay); the Izvori line on Rezultat desktop touches the map's top edge (carried over from v3).

### Call log

Budget 20; 14 used, 6 left.
- 1 create_session. 2-3 use_figma read-only discovery (frame trees, styles, components, image hashes).
- 4 upload_assets (2 photos, POSTed with curl; sizes matched to identify the hashes).
- 5 use_figma: Opština three states D/P (clones), blur and scrim on Rezultat and nema rezultata (phone nema-rezultata photo corrected from `paisajes2` to `paisajes3`).
- 6 use_figma: Popup D map and card resize, GEO component and icons on Popup D/P. 7 fix: popup card is auto-layout, children set to fill the 560 px width, factor bars rescaled.
- 8 use_figma: canyon popup D/P, scrim 0.62 on Opština. 9 get_screenshot: failed (transport dropped, still counted).
- 10 use_figma: GEO panel frames D/P. 11 use_figma: panel shrink, satellite 24 px and removed on phone. 12 get_screenshot: Popup/panel D.
- 13 use_figma: lower-case list items in GEO answers, four inline checks. 14 use_figma: GEO icon on Rezultat D/P.
- Lesson: inline `node.screenshot()` is returned only when the result is stored in a variable and small (about 650 px or less); large ones are dropped.

### Round 3b (2026-10-31, later): GEO panel tweak and Poslovna lokacija screens

Budget after this block: 17 of 20 used, 3 left (this account's month). More design needs another Figma account.
- 15 use_figma: GEO panel gets topic tabs (Ova pretraga, Kultura, Bolesti i štetočine, Zemljište i voda, Podrške) and the source becomes a small bracketed footnote "(izvor: ...)"; the scope line was removed; desktop panel now 460 x 669 px.
- 16 upload_assets: hexagon drawing of REAL kafić scores for central Podgorica (H3 res 9, 544 cells; our scoring module, `web/scripts/location-design-data.ts`) as editable SVG vectors, node 4021:2135.
- 17 use_figma (an earlier attempt failed on a duplicate parameter name and still counted): Poslovna lokacija v1 screens.

| Screen | Desktop | Phone |
|---|---|---|
| Poslovna lokacija, rezultat v1 (Kafić, Podgorica, top 3 with breakdown) | 4023:2135 | 4023:2254 |
| Poslovna lokacija, izbor tipa v1 (six types) | 4023:2374 | not drawn |

Known leftovers: on the desktop result the left text panel ends at y 981 and the GEO icon overlaps its last rows (needs shorter text or a collapsed rank 1); the option bar does not underline "Poslovna lokacija" yet (instance override); no phone "izbor tipa". Numbers on the result screen are real output of the scoring module for rank 1 to 3.

### Round 3c (2026-10-31, later): Ekološka svijest slides

Budget after this block: 19 of 20 used (17 + the failed call 18 + call 19), 1 left. Nothing more is drawn until a new account is connected.
- 18 use_figma: failed (`get_characters` on a removed node, "The node with id ... does not exist"); still counted. Cause: text nodes were collected before `remove()` and read afterwards.
- 19 use_figma: Poslovna lokacija result panel shortened (subtitle removed, transit and offices merged on one line; panel now ends at y 854, frame resized) and four Ekološka svijest slides drawn (slides 1, 4, 6, 10 of 10) from `design/ekoloska-svijest-content.md`.

| Screen | Desktop 1440 |
|---|---|
| Ekološka svijest, slajd 1 (Ekološka država) | 4025:2293 |
| Ekološka svijest, slajd 4 (Njive i livade) | 4025:2335 |
| Ekološka svijest, slajd 6 (Klima i maslina) | 4025:2381 |
| Ekološka svijest, slajd 10 (Izvori) | 4025:2424 |

Known leftovers: slajd 1 sits on the same Earth scene as the other slides (no per-slide scene change yet); the option bar still does not underline the active section; GEO icon may still graze the last row of the Poslovna panel; slides 2, 3, 5, 7, 8, 9 and all phone versions are not drawn.

### Account change (2026-10-31, evening)

Vasilije reconnected the Figma MCP with a new account: `figma.webdesigner1@gmail.com` (View seat, Starter). The copied file keeps
the same file key `c7sXKuhDvDkeoen0rP1v7H` and all node ids (checked: 116 top-level frames on Screens, components intact).
Budget on this account: 20 per month; used so far: 2 (create_session, one read-only use_figma, session `52c5e09d-6196-48dc-b46c-293779e2f17c`).
Old account scepanovic7001: 19 of 20 used, no longer connected.

### Round 4 (2026-10-31, evening): new worlds (account figma.webdesigner1)

Budget on this account: about 13 of 20 used (create_session, 2 reads, 1 failed createPage because the Starter plan allows only 3
pages, 3 failed scripts that were fixed and re-run, 3 upload_assets, 3 successful build calls), about 7 left.
Lessons: Starter plan = 3 pages only (no new page; new frames live on Screens at x = 25000); vectorPaths accept only M, L, C, Z (no S);
`setRangeFontName` takes {family, style} only; a failed script leaves its partial frames, so the retry removes them first.
Nav order changed in the Top band component 2032:977 (Poslovna lokacija is now second) and all instances follow.
Photo hashes: kotor-dusk 7030b117, kotor-oldtown 1a19040d, podgorica 6e32dc24, solar sunset 0bb03af1, sinjajevina 7be7a49c,
lovcen 376b666a, piva 68761dd5, skadar meander 0c5bd2cc, crno f736b4f1, durmitor meadow 40342aef, biogradska 6dc91964,
prokletije 86073f02, sedlo 8d2d8af9, pond b091c777. Map of Podgorica 59d09a23. GEO PNGs: agri 9adebcb8, poslovna 206e2004,
solarni a0d9447d, voda 482ac436, ekoloska ee585302.

| Screen | Desktop 1440 |
|---|---|
| Poslovna lokacija v2 (deep blue, white, bubblegum pink; real surroundings map) | 4043:2650 |
| Solarni potencijal v1 (plum, burgundy, rose) | 4039:2413 |
| Monitoring vode v1 (near-black, aqua, teal) | 4039:2476 |
| Ekološka svijest v2, slajd 1 / 4 / 5 / 6 (forest, cream, burgundy; photos, no Earth) | 4041:2467 / 4041:2514 / 4041:2562 / 4041:2627 |

Not drawn yet: phone versions, Ekološka slides 2, 3, 7 to 10, Poslovna izbor tipa, Solarni and Voda detail screens, Poslovna v2 phone.
Known flaws: the nav band is still the dark agriculture strip with no per-world colour; the active-item underline is not visible; the
Solarni panel row is only a sketch; the Voda marquee is cropped on purpose.

### Round 6 (2026-11-01, night): Ascend + Marcus Vane motion previews as key-state frames (account figma.webdesigner1)

Calls this round: create_session, upload_assets (7 bare background renders in one call), use_figma (build, ok), 2 get_screenshot
(Ekološka slide 5, Početna 2), use_figma (fix panel overflow and clipped last bar). Total on this account: about 19 of 20 used,
about 1 left. Do not spend it until Vasilije has approved the previews in a real browser.
Session id 3ab7e1a6-7f1d-47bd-8f45-3a95e4f4d6d5. Frames live on Screens at x = 32460 and up, 1440x900, 1540 px apart.
Backgrounds are renders of the HTML previews (`design/previews/pocetna.html?at=N&bare`, `ekoloska-drvo.html?at=N&bare`), text, nav,
buttons, panels and the chart sheet are editable Figma layers on top.

| Frame | Node |
|---|---|
| Pametna poljoprivreda, početna 1 od 3 (planeta nisko) | 4051:2602 |
| Pametna poljoprivreda, početna 2 od 3 (planeta lijevo) | 4051:2603 |
| Pametna poljoprivreda, početna 3 od 3 (zoom na Evropu) | 4051:2604 |
| Ekološka svijest v4, slajd 1 (mrtvo drvo) | 4051:2605 |
| Ekološka svijest v4, slajd 5 (drvo ozdravlja, temperaturni stubovi) | 4051:2606 |
| Ekološka svijest v4, slajd 10 (zdravo drvo, izvori) | 4051:2607 |
| Ekološka svijest v4, prijelaz (lišće prekriva ekran) | 4051:2608 |

Fonts: Epilogue (Početna), Fraunces + Newsreader (Ekološka). Frames are static key states: the planet rise, leaf blow-away, letter
reveals, preloader and marquee exist only in the HTML previews, specified in motion.md section 15.
Known flaws: GEO satellite is baked into the background render of Početna (not a separate layer); slide 10 marquee is plain text, not
animated; no phone versions; the leaf frame has only a caption on top.

### Round 7 (2026-11-01): last call on account figma.webdesigner1
- 20/20 used. use_figma (session 3ab7e1a6): the three round 6 Početna frames (4051:2602 to 2604) renamed "(zamijenjeno, vidi Hero A v3)" and one note text 4057:2602 placed above them. The valid Početna design is Hero A v3 (2032:1087), Zoom v3 (2032:1119), Kako radi v3 (2032:1169), Opcije v3 (2032:1243).
- Accounts and budgets: A (first, file nfq4TiVD..., 20 of 20), B scepanovic7001 (19 of 20, 1 left, month counted from 2026-10-30/31), C figma.webdesigner1 (20 of 20). Whether the count resets on the calendar month (2026-11-01) is unverified.

## Round 8 (2026-11-01): section screens on figma.webdesigner2

- Account `figma.webdesigner2` (View seat, Starter), file key `VAcJkP4oJC6rinPmn4gCSz` ("GeoSavjet design"). Calls used: about 10 of 20
  (create_session 1, use_figma 3, get_screenshot 6). About 10 left on this account. webdesigner1: 0 left, scepanovic7001: about 1 left.
- Drawn as editable skeletons in the shared palette (Nunito, JetBrains Mono, Fraunces for Ekološka), 1440x900, no screenshots of the real pages inside:
  - Poslovna lokacija: Hero `4061:2602`, Alat `4061:2732` (controls left, map right)
  - Solarni potencijal: Hero `4061:2878`, Alat `4061:2971` (map left, controls right)
  - Monitoring vode: Hero `4061:3352` (water bands), Karta `4061:3375`
  - Ekološka svijest: Slajd 1 `4061:3419`, Slajd 5 `4061:3446`
- Screenshots reviewed for Poslovna Alat, Solarni Alat, Voda Hero, Ekološka Slajd 1; Voda Hero and Solarni slider labels were fixed.
  Not reviewed: Poslovna/Solarni Hero, Voda Karta, Ekološka Slajd 5. Phone versions not drawn.
- The real pages in `web/` are the source of truth; these frames are a layout skeleton for Vasilije's review.

- 2026-11-20: whoami (free) on figma.webdesigner2 to tell the owner which account is connected; owner plans to switch account.

# GeoSavjet motion spec

Status: design Task 5, written 2026-10-30. Not yet approved by Vasilije (Gate 2 covers the look; the
questions at the end are the motion choices only he can make). Source of every beat: `design/brief.md`
(Gate 1 and Gate 1b), `CLAUDE.md` section 1, `PRODUCT.md`, `design/critique-screens.md`, the Figma
screens listed in `design/figma.md`, and the Earth test in `design/spikes/earth-scroll/` (its durations,
easings and scroll lengths were tried there and are reused here unless a change is stated).

Figma: no motion was set in Figma (plan Task 5 step 2). The Figma MCP budget is reserved by the
controller, so this spec is text only. Terms below follow the `figma-use-motion` vocabulary (easing
type `EASE_OUT` / `EASE_IN_AND_OUT` with a custom cubic-bezier, spring, timeline duration in seconds,
`TRANSLATION_X/Y`, `SCALE_XY`, `ROTATION`, `OPACITY`) so a later Figma pass can copy the values 1:1.

Skills applied: `animate`, `animation-performance`, `animation-vocabulary`, `emil-design-eng`,
`apple-design`, `find-animation-opportunities` (read-only sweep of the spike and `web/`),
`improve-animations` (audit of the spike's motion code), `impeccable` (`animate` reference, motion thesis).
`figma-use-motion` was read for terminology only; no Figma call was made.

## 1. Motion thesis

- **Focal moment (one):** the descent. Scroll drives the camera from orbit to Montenegro: the Earth
  turns the Balkans into daylight, closes in, the chips name the data at each depth, and the country
  outline draws itself. This is the one authored sequence on the page; it explains what the tool looks
  at ("Od orbite do opštine") and it is the thing Vasilije asked for (the Webflow page, Grab and Go).
- **Second authored moment:** the cloud curtain. It is a waiting screen, so it is ruled by the real work:
  it never lasts longer than the analysis and its progress never runs ahead of it.
- **Continuity:** option content swaps, step-to-step scrolling in the flow, the result map flying from the
  country to the opština, the popup growing from the clicked point.
- **Feedback:** button press, option press, crop tile press, curtain cancel.
- **Everything else is still.** The flow is Operate mode (people read data and decide), so motion there
  is short and never decorates data.

## 2. Tokens

Extend the spike's existing `--ease-out` (`design/spikes/earth-scroll/src/style.css:18`); do not add a
parallel set. All values come from the `animate` / `emil-design-eng` tables.

```css
:root {
  --ease-out:    cubic-bezier(0.23, 1, 0.32, 1);    /* entrances, exits, feedback */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);   /* things that move on screen from A to B */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);    /* phone bottom sheet */
  --ease-hover:  ease;                               /* colour change on hover only */

  --dur-press:   140ms;  /* :active scale */
  --dur-exit:    160ms;  /* anything leaving: chips, popup, content out */
  --dur-hover:   150ms;  /* colour on hover */
  --dur-ui:      240ms;  /* routine state change: content in, indicator, label roll */
  --dur-sheet:   300ms;  /* phone popup sheet in */
  --dur-reveal:  500ms;  /* one-time scroll reveal (phone Kako radi, crop grid) */
  --dur-focal:   600ms;  /* hero entrance (authored focal entrance, 500 to 800 ms band) */
}
```

JS side (GSAP, Lenis, MapLibre take functions, not CSS strings): register the same curves once with
GSAP `CustomEase` (free under the GSAP standard licence since 3.13, already recorded in `design/ASSETS.md`):
`CustomEase.create("outStrong", "0.23,1,0.32,1")`, `CustomEase.create("ioStrong", "0.77,0,0.175,1")`,
and pass `gsap.parseEase("ioStrong")` wherever a library asks for an easing function. One source of truth.

Rules that hold everywhere:

- Animate `transform` and `opacity` only. Two named exceptions, both on tiny areas and never per scroll
  frame: the curtain's progress ring (`stroke-dashoffset` on a 136 px SVG, section 7.8) and the WebGL
  canvases (Earth, MapLibre), which draw their own frames.
- Never `transition: all`. Never `scale(0)`; entrances start at `scale(0.97)` + `opacity: 0` at most.
- Exit faster than enter (`--dur-exit` against `--dur-ui` or more).
- Hover motion only inside `@media (hover: hover) and (pointer: fine)`.
- Dynamic UI uses CSS transitions or WAAPI (they retarget from the current value); `@keyframes` only for
  the one-time hero entrance.
- Scroll-scrubbed motion maps scroll 1:1 (`ease: "none"`): scroll is the visitor's hand (`apple-design`,
  direct manipulation), and Lenis already supplies the inertia. Exception: the Earth camera keeps the
  spike's tested smoothstep and in-out-cubic ranges inside `earth.js` (`apply()`), because those shape a
  camera path, not a UI element.
- `will-change: transform` only on the satellite (it moves constantly) and on the curtain layers while
  they animate (set just before, removed on `finish`). Nowhere else.

## 3. Modes and how the page picks one

| Mode | When | What runs |
|---|---|---|
| **live** | WebGL2 available, context created with `failIfMajorPerformanceCaveat: true`, no reduced motion, no `?still`, no session flag `geosavjet-still` | three.js Earth, Lenis, GSAP ScrollTrigger, cursor satellite |
| **still** | Any of: no WebGL2; context creation fails the performance caveat (software GL); texture or shader error; slow GPU detected (section 5); `webglcontextlost`; `navigator.connection.saveData` | Still renders (`earth-hero-*`, `earth-montenegro-*`), native scroll, IntersectionObserver swaps, everything visible. three, GSAP and Lenis are never downloaded (dynamic imports) |
| **reduced** | `prefers-reduced-motion: reduce` | Same as still, plus every per-beat reduced fallback below |

- The mode is read at load and re-read on `matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change")`.
  Switching to reduce mid-session: `lenis.destroy()`, `ScrollTrigger.getAll().forEach(t => t.kill(true))`,
  `earth.stop()`, show the still for the current progress (below 0.5 the hero still, above it the
  Montenegro still), park the satellite. Switching back to motion keeps still mode until the next page load
  (no surprise re-animation of a page the visitor is reading).
- Once still mode is entered for a technical reason, write `sessionStorage["geosavjet-still"] = "1"` (in
  `try/catch`; storage can throw). The page must render correctly when storage is unavailable.
- Content is visible in the default CSS state. Live mode hides entrance targets only after the
  `is-live` class is set, so a failed script never leaves a blank page (the spike's live-failure fix,
  commit 43971d1, stays).

## 4. Smooth scroll and ScrollTrigger

**Lenis** (1.3.27, MIT) only in live mode.

```js
const lenis = new Lenis({
  lerp: 0.09,            // tested in the spike: calm, not floaty
  smoothWheel: true,
  syncTouch: false,      // phones keep native touch scrolling and momentum; never hijack touch
  wheelMultiplier: 1,
  anchors: { offset: -barHeight },   // in-page links land under the sticky option bar, not behind it
  autoRaf: false,
  prevent: (node) => node.closest("[data-lenis-prevent]") !== null,
});
lenis.on("scroll", ScrollTrigger.update);
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);
```

- `data-lenis-prevent` on: the opština map, the opština list, the result map, the popup and phone sheet
  (they scroll or zoom themselves).
- `lenis.stop()` while the curtain is closed; `lenis.start()` when it opens. Nothing scrolls under it.
- Programmatic jumps (top-bar links, hero button, step-to-step in the flow) use
  `lenis.scrollTo(target, { duration, easing: gsap.parseEase("ioStrong") })` with
  `duration = clamp(0.6, 0.35 * distance / innerHeight, 1.6)` seconds. Any wheel, touch or key input
  during the jump cancels it (Lenis default); the visitor always wins.
- Focus follows the jump: after `scrollTo` resolves, move focus to the target heading (`tabindex="-1"`),
  `preventScroll: true`. A pinned beat never traps focus.

**ScrollTrigger** (GSAP 3.15.0 standard licence) reads progress; it does not pin.

- Pinning uses CSS `position: sticky` (as in the spike), so there is no pin-spacer reflow. ScrollTrigger
  only reports progress.
- `ScrollTrigger.config({ ignoreMobileResize: true })`: the phone address bar showing or hiding must not
  trigger a refresh. Sticky heights use `100svh`.
- `ScrollTrigger.refresh()` after `document.fonts.ready`, and on `resize` debounced 150 ms (the spike
  refreshes on every resize event: carry-forward fix). `earth.resize()` is debounced the same way.
- `scrub: true` everywhere (no numeric scrub lag): Lenis already smooths; a second smoother makes the
  page feel late.
- Triggers: (1) the descent, `start: 0` to the end of the zoom section, feeds `earth.setProgress(p)` and
  the chip thresholds; (2) hero text leave; (3) zoom text enter; (4) Kako radi progress; (5) Funkcionalnosti
  scrim and option bar entrance. Five triggers, no more.

## 5. WebGL Earth: budget and fallbacks

**No clouds on the Earth** (Gate 1b). Remove the cloud mesh, the cloud shadow term and the cloud drift
(`earth.js:154-158`, `:69-70`, `:235-237`, `:268-270`), and stop loading `earth_clouds_4k.jpg` for the
Earth (2.2 MB and about 32 MB of GPU memory saved). The texture is still used, as a pre-cut image, by
the curtain (section 7.8). Faint borders, limb haze and the scrim under the headline stay (Gate 1b, 3).

**Texture tiers**

| Tier | When | Day / night | Montenegro patch | DPR cap | Sphere segments | Anisotropy |
|---|---|---|---|---|---|---|
| Desktop | `min(screen.width, screen.height) * devicePixelRatio >= 1600` and `pointer: fine` | 4096 x 2048 | full (about 2900 x 2400) | 2, stepping to 1.5 and 1 | 192 x 96 | 8 |
| Phone | otherwise | 2048 x 1024 | half size (about 1450 x 1200) | 1.5, stepping to 1 | 128 x 64 | 4 |

Texture budget on the GPU: desktop at most 160 MB, phone at most 48 MB. Download: desktop about 3.3 MB,
phone at most 1.5 MB, both after first paint, behind the hero still (68 KB desktop, 70 KB phone).

**Render loop**

- Hero idle spin: `0.03 rad/s` (about 3.5 minutes per turn, spike). At this speed the limb moves about
  0.16 px per frame, so the idle spin renders at **30 fps** (skip every other rAF); it looks identical and
  halves GPU work while the visitor reads. During scroll: every frame.
- Render on demand once scrolling starts: a frame is drawn only when progress changed (spike `dirty` flag).
  With no clouds there is nothing else that moves, so the canvas is idle whenever the page is still.
- `earth.stop()` when the tab is hidden, when the curtain closes, and when the result section is on
  screen (MapLibre needs the GPU there). `earth.start()` again only when the visitor scrolls back above
  the flow.

**Slow-GPU auto-still**

- The spike's guard (45 frames averaging more than 24 ms step the DPR down 2, 1.5, 1) stays.
- New: if the DPR is already 1 and the next 45 rendered frames still average more than 33 ms, switch to
  still mode: the still for the current progress is shown under the canvas, the canvas fades out
  (`opacity` 1 to 0, 400 ms, `--ease-out`), then `earth.stop()`, `lenis.destroy()`, ScrollTriggers killed,
  IntersectionObserver swaps take over, `sessionStorage` flag set. Idle gaps over 100 ms are not counted
  (spike rule).
- Measured only while frames are actually rendering (hero spin or scroll), never during texture upload
  (skip the first 20 frames after `onReady`).

**Context loss**

- `canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); toStill(); })`: the still is
  shown at once (no fade: the canvas is already blank), the loop stops, the session flag is set.
- No automatic return to live mode after `webglcontextrestored` (re-uploading 4K textures mid-scroll
  would stall); the next page load decides again.

**Performance budget (whole page)**

| Item | Budget |
|---|---|
| Frame interval during the descent | p95 at most 20 ms on a normal laptop (integrated GPU, 60 Hz), at most 25 ms on a mid-range phone. On 120 Hz screens 8 ms is the ideal; the auto-still rule above is the floor |
| JS per frame (Lenis + ScrollTrigger + `earth.apply` + satellite) | at most 2 ms |
| Long tasks while scrolling | none over 50 ms (fonts, textures and JSON parse finish before the first scroll or run in a worker) |
| Composited layers | Earth canvas, 2 scrims, sticky option bar band, satellite; plus 3 curtain layers only while the curtain is up |
| Live-mode JS | three about 139 KB, gsap + ScrollTrigger about 44 KB, Lenis about 5 KB (spike numbers); loaded only in live mode |
| Blur | none animated anywhere |

These numbers must be checked on real hardware (headless SwiftShader gave 2 to 4 fps in Task 2 and says
nothing). Record with the DevTools Performance panel on a normal laptop and over remote debugging on a
mid-range Android phone and an iPhone.

## 6. Cursor satellite (whole page)

What: the pixel Landsat 8 sprite (NASA 3D Resources, `sprites/landsat8-24.png`, 13 yaw frames of 24 px).
Purpose: delight on a Persuade surface, decided by Vasilije (Gate 1, decision 2). Allowed because it is
on the scroll story only and never sits on data.

| Field | Spec |
|---|---|
| Size | 24 CSS px (cursor size; the spike's 48 px was bigger than the cursor, review finding). Integer device scaling only: 24 px at DPR 1, 48 device px at DPR 2, `image-rendering: pixelated`. See question 2 |
| Trigger | Appears on the first scroll past 4 px, once a mouse pointer has moved (`pointerType === "mouse"`). Fades in `opacity` 0 to 1, 240 ms `--ease-out` |
| Follow | `position: fixed`, `transform: translate3d(x, y, 0)` only. Offset 16 px right, 18 px down from the pointer tip. Critically damped first-order smoothing per frame: `k = 1 - Math.exp(-dt / 0.085)`, `x += (tx - x) * k` (time constant 85 ms, 95% settled in about 255 ms; spike value). `dt` capped at 50 ms. No bounce |
| Bank | Yaw frame from smoothed horizontal velocity (`vx = vx * 0.8 + v * 0.2`, frame `round(6 + clamp(vx / 140, -6, 6))`). The frame is chosen by translating the sprite strip inside a 24 px `overflow: hidden` box (`transform: translateX(-f * 24px)`), not by `background-position` (that repaints) |
| No per-frame allocation | No `querySelectorAll`, no `getBoundingClientRect`, no arrays inside the tick. The primary button rectangles are cached in a preallocated `Float64Array` and refreshed on Lenis `scroll` end, on `resize` (debounced) and by a `ResizeObserver`. The only per-frame allocation is the one transform string; skip the write when the move is under 0.1 px |
| Sleep | The rAF loop stops when settled (distance under 0.3 px, speed under 5 px/s, straight frame) and wakes on `pointermove` (spike behaviour) |
| Avoid | Never over the primary button's label: if the target box overlaps a cached button rectangle, the target moves to the button's right edge + 10 px. `pointer-events: none`, `aria-hidden="true"` |
| Hidden | Fades out (`opacity` to 0, 160 ms `--ease-out`) when: an analysis starts (before the curtain moves, so it is gone when the clouds arrive); the pointer leaves the window; the pointer is over any map (opština map, result map). It stays hidden on the result section and returns only when the visitor scrolls back above the flow (see question 3) |
| Touch / phone | No cursor: the sprite sits still beside the selected option in the option bar and moves with the page (in flow, no animation). When the selected option changes it jumps to the new one (no travel) |
| Reduced / still mode | Same parked still sprite. No follow, no bank |
| Interruption | None needed: the target updates every `pointermove`; smoothing always starts from the current position |

## 7. Beats

Each beat lists: what moves, trigger, property, duration, easing, stagger, interruption, reduced motion,
phone, budget.

### 7.1 Hero (one screen)

| What | Trigger | Property | Duration / easing | Notes |
|---|---|---|---|---|
| Earth spin | Always while at the top, live mode | three.js `rotation.y` | `0.03 rad/s`, constant (linear) | Freezes at the current angle on the first scroll; the descent then turns from that angle (spike `startSpin`). 30 fps while idle |
| Earth canvas over the still poster | Textures ready (`onReady`) | canvas `opacity` 0 to 1 | 900 ms `--ease-out` | The still is the same render, so the swap is nearly invisible; the still gets `visibility: hidden` after 900 ms |
| Headline line 1, line 2, lede, button | `document.fonts.ready` or 600 ms, whichever comes first, once per load | `opacity` 0 to 1, `translateY(14px)` to 0 | 600 ms `--ease-out`, stagger 70 ms (0, 70, 140, 210) | The one `@keyframes` on the page (runs once, never re-triggered). Interaction is never blocked: the button is clickable during its entrance |
| Hero text leaving | Scroll, `start: "top top"`, `end: "55% top"` | `translateY(0 to -18vh)`, `opacity` 1 to 0 | Scrubbed, `ease: "none"` | Reverses exactly when scrolling back |
| Button hover | `:hover` (fine pointer) and `:focus-visible` | label roll `translateY(-110%)` / `translateY(0)`; arrow `translateX(4px)` | label 240 ms, arrow 220 ms, `--ease-out` | Transitions, so a quick in-out retargets mid-way |
| Button press | `:active` | `scale(0.97)` | 140 ms `--ease-out` | Feedback on pointer-down, not on release |
| "Počni" click | click / Enter | Lenis `scrollTo("#funkcionalnosti")` | duration by distance (section 4), `ioStrong` | Fast-forwards through the descent: the Earth scrubs with it, so the visitor sees where they went. See question 5 |

Reduced / still: hero still image, all text visible at once, no entrance. The button keeps no movement
(no label roll, no arrow travel, no press scale); hover and focus show the 2 px focus ring / colour state
only.
Phone: same; Earth 110vw across, clipped by the fixed stage. Press feedback on touch is `:active` only;
hover roll never fires on touch (gated).
Budget: idle hero at 30 fps; entrance is compositor-only CSS.

### 7.2 Zoom to Montenegro (pinned)

- **Length:** the zoom section is shortened from `250vh` to **`200vh`** (spike review: the headline stayed
  about 3 screens). With the hero this gives about two screens of descent. Same on phone; re-check on a
  device.
- **Earth camera:** scroll progress `p` (0 at the page top, 1 at the end of the zoom section) drives the
  spike's tested ranges in `earth.js` `apply()`: turn toward Montenegro `inOutCubic(range(p, 0.02, 0.72))`,
  descend `smooth(range(p, 0.08, 0.97))` with exponential distance, sun from night side to day
  `range(p, 0.1, 0.7)`, haze fades `range(p, 0.55, 0.9)`, borders fade in to 0.42 `range(p, 0.55, 0.78)`,
  outline draws itself (dash length) `range(p, 0.86, 0.985)`. Cloud ranges are deleted (no clouds).
- **Zoom text** (h1 "Od orbite / do opštine.", line "Podaci sa satelita, analiza na mreži od 20 metara."):
  scrubbed, trigger `start: "top 45%"`, `end: "top top"`; scrim `opacity` 0 to 1 from 0; h1 `opacity`
  0 to 1 + `translateY(28px)` to 0 from 0.1; line `translateY(20px)` from 0.25. `ease: "none"` (scrub).
- **Chips** ("SENTINEL-2 · 10 m izvorno", "COPERNICUS DEM · 30 m izvorno", "ESA WORLDCOVER · 10 m izvorno",
  "ANALIZA · 20 m"): class toggled when `p` crosses 0.50, 0.62, 0.74, 0.86 (both directions). CSS
  transition `opacity` + `translateY(8px)` to 0: enter 260 ms, leave 160 ms, `--ease-out`. The scroll
  thresholds are the stagger. The "SNIMAK, OBRAĐEN" label on the close-up (critique) appears with the
  last chip, same transition.
- **Interruption:** everything is scrubbed or a class toggle with transitions, so reversing the scroll
  reverses it from wherever it is.
- **Reduced / still:** one Montenegro still with the outline; h1, line and chips static and visible;
  the scrim switches on without a fade (IntersectionObserver, spike `stillMode`).
- **Phone:** same section; Montenegro sits above the text block (spike layout); the scrim mask is vertical
  only. The lower-left scrim edge seen at p 0.5 (review) is a look fix for the build, not motion.
- **Budget:** one draw per changed scroll frame; no DOM layout reads in `onUpdate`.

### 7.3 Kako radi (tilted panel)

Desktop, pinned with CSS sticky; section height `250vh` (a 100svh sticky child gives 1.5 screens of
scroll, as the brief says).

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Panel straightens | Section progress 0 to 0.4 | `rotate(4deg) scale(0.92)` to `rotate(0) scale(1)`, `transform-origin: 50% 50%` | Scrubbed, `ease: "none"` |
| Panel content: crop grid, then opština map, then result popup | Progress crosses 1/3 and 2/3 (class toggle) | Outgoing `opacity` 1 to 0; incoming `opacity` 0 to 1 + `translateY(8px)` to 0 | out 160 ms, in 240 ms, `--ease-out`; incoming starts 60 ms after outgoing |
| Beat text (3 x h2 + line) | none | not animated: all three are always visible; the active beat's h2 is `--ink`, the others `--sky`, switched instantly | |

The panel is a flattened image of real interface parts (a static picture, `aria-hidden`), so the swap is
three `<img>` layers stacked, only opacity changes.
Interruption: scrubbed tilt reverses with the scroll; content swaps are transitions and retarget.
Reduced / still: the panel flat (no tilt), the three panels shown under their beats, no swap.
Phone: not pinned. Each beat is its own block with its panel below, revealed once when 25% of it is in
view (IntersectionObserver, `once`): `opacity` 0 to 1 + `translateY(16px)` to 0, 500 ms `--ease-out`;
no tilt on phone (a tilted panel at 390 px loses its edges).
Budget: three image layers, transforms only.

### 7.4 Funkcionalnosti and the option bar

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Funkcionalnosti scrim (85% `--night`) | Scroll, `start: "top 95%"`, `end: "top 35%"` | `opacity` | Scrubbed, `ease: "none"` |
| Option bar entrance | Scroll, `start: "top 75%"`, `end: "top 25%"` | `opacity`, `translateY(36px)` to 0 | Scrubbed, `ease: "none"` |
| Stuck band | Bar reaches the top (cached sentinel with IntersectionObserver, not `getBoundingClientRect` on every scroll as in the spike) | `opacity` of a `--night` `::before` band 0 to 1 | 160 ms `--ease-out` (the spike transitions `background-color`; changed to opacity, compositor-only) |
| Selected underline (2 px `--leaf`) | Click / Enter on an active option | One indicator element: `translateX` + `scaleX` to the new option's box (`transform-origin: 0 50%`) | 240 ms `--ease-out` (the visitor's own action; ease-out answers at once). If the new option is on another wrapped row (phone), no slide: old indicator `opacity` out 160 ms, new one in 240 ms |
| Content under the bar | Option change | Outgoing `opacity` to 0; incoming `opacity` 0 to 1 + `translateY(8px)` to 0 | out 160 ms, in 240 ms, `--ease-out`; transitions, so fast double clicks retarget |
| Option press | `:active` on active options | `scale(0.98)` | 140 ms `--ease-out` |
| Option hover | `:hover` (fine pointer) | colour `--ink` to `--sky` | 150 ms `ease` |
| USKORO options | none | not animated: no hover, no press (`aria-disabled`) | |

Reduced: the scrim and bar appear without scrub (IntersectionObserver class); the indicator jumps;
content swaps instantly (brief); hover colour stays (it is not movement).
Phone: wraps to two lines (brief; Vasilije's open choice in the critique: wrap or one sideways-scrolling
row). If he picks the sideways row: native horizontal scroll with `scroll-snap-type: x proximity`, the
selected option is scrolled into view with `scrollIntoView({ inline: "nearest", behavior: "smooth" })`
(instant under reduced motion), and the indicator always slides.
Budget: two triggers, a 2 px indicator, opacity band.

### 7.5 Kultura ("Šta želite saditi?")

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Tiles enter as a list | First time 25% of the grid is in view (once per page load) | `opacity` 0 to 1, `translateY(12px)` to 0 | 500 ms `--ease-out`, stagger 40 ms in reading order (8 tiles, last starts at 280 ms). Never blocks clicks |
| Tile press | `:active` | `scale(0.98)` | 140 ms `--ease-out` |
| Tile hover | `:hover` (fine pointer) | name colour to `--sky` | 150 ms `ease` |
| Selected | Click / Enter | 2 px `--leaf` edge on, instantly | not animated |
| Go to Opština | 120 ms after the selection (the press and the selected edge register first) | Lenis `scrollTo("#opstina")` | duration by distance, `ioStrong` |
| "USKORO" tile | none | not animated | |

Reduced: tiles visible at once; the scroll to Opština is an instant jump with focus moved to its heading.
Phone: two tiles wide, same values; tap feedback is `:active` only.

### 7.6 Opština ("U kojoj opštini?")

- Map (MapLibre, 23 opštine) and list. Hover on a polygon (fine pointer): fill opacity via
  `feature-state` with MapLibre's paint transition `fill-opacity-transition: { duration: 150 }`.
  List row hover: colour 150 ms `ease`.
- Selecting (map or list): `--sky` 35% fill + 2 px `--leaf` edge, instantly. The map does not zoom here:
  the whole country stays visible for orientation. Then, after 120 ms, Lenis `scrollTo("#izbor")`.
- "Promijeni kulturu" (back link): Lenis `scrollTo("#kultura")`, same duration rule.
- Not animated: list order, list filtering, the map's own pan/zoom (MapLibre defaults).
- Reduced: MapLibre `fill-opacity-transition` 0; jumps instant. Phone: map above the list; no hover;
  the satellite is hidden over the map.

### 7.7 Izbor načina ("Šta vam treba?")

- Two choices, "Imam svoju parcelu" and "Pronađi mi najbolja područja". Press `scale(0.98)` 140 ms
  `--ease-out`; hover colour 150 ms `ease`. Choosing one starts the search (section 7.8) on the same press.
- When the visitor reaches this step, the curtain images are fetched and decoded in advance
  (`img.decode()`), so the curtain never waits for its own pictures.
- Reduced and phone: as above without hover.

### 7.8 Cloud curtain (search transition)

Material: two pre-cut crops of the NASA Blue Marble cloud texture (public domain, `design/ASSETS.md`),
baked at build time to WebP with alpha (cloud brightness to alpha, colour `--ink`), so there is no
runtime blend mode. Two **different** crops for left and right (a mirrored copy, as in `web/src/ui/curtain.ts`,
reads as a Rorschach blot). Desktop 2 x about 1600 x 1800 px, at most 350 KB each; phone 2 x 800 x 1700 px,
at most 120 KB each. The inner edge of each crop is feathered so a closed curtain leaves a centre plate:
at least 30% of the width on desktop, at least 160 px on phone, where cloud alpha stays under 0.15.
The step text sits on a 70% `--night` plate (critique P1: the phone label sat on white cloud).

**Honesty rules (binding)**

1. The work starts first, on the same click: fetch, decode, zone labelling, overlay paint, and MapLibre
   loading the opština view. "Ready" means: data decoded, overlay painted, and the map `idle` at the target
   view with its tiles loaded. That is the real work the curtain hides.
2. If the work is ready within 120 ms (cached result), there is no curtain at all.
3. Otherwise the curtain closes. The curtain never adds time: there is no minimum display time.
   The prototype's `wait(1300)` (`web/src/main.ts:42`) is removed.
4. If the work finishes while the curtain is still closing, the curtain reverses at once from where it is
   (WAAPI `animation.reverse()` or a new animation from the computed transform), it does not finish
   closing first.
5. Progress shows only real, finished stages; it never creeps on a timer and never moves backwards.

| Stage (step text) | Ring value set when |
|---|---|
| "Učitavamo podatke" | 0 at start; while downloading, `0.6 * loaded / total` from the response stream when `Content-Length` is known, otherwise it stays at 0 until the download ends, then 0.6 |
| "Povezujemo područja" | 0.75 when decoding and zone labelling are done |
| "Crtamo mapu" | 0.9 when the overlay is painted |
| "Spremno" | 1 when the map is `idle` at the target view |

**Motion**

| What | Property | Duration / easing |
|---|---|---|
| Satellite leaves | `opacity` to 0 | 160 ms `--ease-out`, at click |
| Lenis stops, Earth loop stops | none | at click |
| Left cloud closes | `translateX(-100%)` to 0 | 1000 ms `--ease-out` (strong ease-out: most of the travel lands in the first 400 ms, so it reads as closed quickly and settles for the rest; inside the 1 to 2 s Gate 1b asked for) |
| Right cloud closes | `translateX(100%)` to 0 | same, same start (no stagger: theatre curtains meet together) |
| Planet + ring + step text appear | `opacity` 0 to 1, planet `scale(0.97)` to 1 | 240 ms `--ease-out`, starting 300 ms after the clouds start |
| Ring fill | `stroke-dashoffset` on the 136 px SVG ring (named exception, tiny paint area, at most 5 changes) | each change 240 ms `--ease-out`; monotonic |
| Step text change | swap text, no animation | `aria-live="polite"`; ring has `role="progressbar"` with `aria-valuenow` |
| Curtain opens | clouds `translateX` back to `-100%` / `100%`; planet group `opacity` to 0 | 700 ms `--ease-in-out` (they move across the screen); planet out 160 ms |
| Start of opening | when the ring's last 240 ms transition to 1 ends, never later | |

Driver: WAAPI (`element.animate`) on transform and opacity only, never rAF. The main thread is busy
decoding exactly now, so the curtain must run on the compositor (`animation-performance`: motion during
heavy work goes to CSS/WAAPI). `will-change: transform` on the two cloud layers only while they animate.

**Interruption and cancel**

- An "Odustani" text link (`--sky`) is in the curtain from the start and takes focus. Escape does the same.
  It aborts the fetch (`AbortController`), then opens the curtain from its current position (700 ms
  `--ease-in-out`), restarts Lenis and returns the visitor to Izbor načina. (Critique: "no way back from
  the curtain".)
- After 8 s without the next stage, the step text adds "Sporija veza, još učitavamo." (true, not a fake
  progress move). At 30 s the existing error path applies ("Nešto nije u redu s učitavanjem podataka.
  Pokušajte ponovo."), and the curtain opens on the error message.
- Double click on a choice while the curtain runs: ignored (the search is already running).

**Reduced motion:** no sliding. A still overlay (`--night` 92%, the still small Earth image, the step text,
a plain progress bar) fades in with `opacity` 200 ms `ease` and out with 160 ms. Same honesty rules
(no overlay if ready within 120 ms; no minimum time). Progress bar fill is a `scaleX` on a 2 px bar,
`transform-origin: 0 50%`, set without transition.

**Phone:** same motion with the phone crops; the centre plate is at least 160 px wide; the planet is 96 px.
**Budget:** three compositor layers for at most a few seconds, no blur, no blend modes, images decoded
before the click.

### 7.9 Result map zoom

- Behind the closed curtain the map loads the target view (tiles cached), then is set to the Montenegro
  overview with `jumpTo` (low-zoom tiles are few and cheap). This loading is part of "ready" (7.8, rule 1).
- When the curtain is 50% open (350 ms into its 700 ms), the map flies to the opština:
  `map.fitBounds(bounds, { padding, duration: 1400, easing: gsap.parseEase("ioStrong"), essential: false })`
  (desktop); `duration: 1000` on phone. Purpose: spatial consistency (where in Montenegro the answer is).
- The suitability overlay (ramp, hatch for "nije pogodno") is already painted and visible during the
  flight; it does not fade in separately.
- Interruption: any wheel, drag, pinch or keyboard pan stops the flight where it is (MapLibre default).
  A click on the map during the flight stops it and opens the popup.
- No result ("nema rezultata"): the same flight, then the summary offers "Pogledaj opštinu {X}", which
  starts a new search with the curtain.
- Reduced: `essential: false` makes MapLibre skip the flight under reduced motion; the map jumps to the
  opština.
- Not animated: summary text, chips (PROCJENA, ANALIZA · 20 m), legend, counts. They are data.
- Budget: the Earth canvas is stopped and hidden (`visibility: hidden`) while the result section is on
  screen, so MapLibre has the GPU.

### 7.10 Popup (desktop) and sheet (phone)

Desktop, MapLibre popup anchored at the clicked point. MapLibre writes `transform` on the popup container
every frame, so the motion goes on the inner `.maplibregl-popup-content`:

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Open | Click on a cell | `opacity` 0 to 1, `scale(0.97)` to 1; `transform-origin` at the tip, from the anchor class (`maplibregl-popup-anchor-bottom` gives `50% 100%`, `-top` gives `50% 0`, `-left` gives `0 50%`, and so on) | 180 ms `--ease-out` |
| Close | "Zatvori", Escape, click outside | `opacity` to 0 | 120 ms `--ease-out`, then remove |
| Another cell clicked while open | | content replaced and popup moved instantly, no re-entrance | not animated (frequency: many clicks per session) |
| Factor bars, confidence, "Šta satelit ne vidi" | | not animated (data the visitor is reading) | |

Phone: the popup is a bottom sheet (the Figma phone frame puts it at the bottom; see question 4).

| What | Property | Duration / easing |
|---|---|---|
| Sheet in | `translateY(100%)` to 0 | 300 ms `--ease-drawer` |
| Sheet out ("Zatvori", tap on the map above it) | `translateY` to 100% | 200 ms `--ease-drawer` |
| Drag down on the handle | follows the finger 1:1 (pointer capture, grab offset kept); upward drag gets rubber-band resistance `(o * h * 0.55) / (h + 0.55 * abs(o))` | live |
| Release | dismiss if velocity over 0.11 px/ms or distance over 30% of the sheet; else back to 0 from the current position, 240 ms `--ease-drawer` | |

Reduced: the popup and sheet appear and leave with `opacity` only (120 ms in, 120 ms out); no scale, no
slide; drag still works (it is direct manipulation, not decoration).

### 7.11 Small things on every screen

- Text links (`--sky`): hover underline colour only, 150 ms `ease`. No movement.
- Focus ring: appears instantly (never animated; keyboard users see it at once).
- Top-bar links: Lenis jump (section 4). The top bar itself does not hide or show on scroll.

## 8. Deliberately NOT animated

| Thing | Why not |
|---|---|
| Clouds on the Earth, cloud drift | Gate 1b: no clouds in hero or zoom |
| Any number ticker on counts, scores, hectares | Data being read; a rolling number delays the answer |
| Factor bars growing in the popup | Same: data |
| Map legend, ramp swatches | Same |
| Overlay fade-in on the result map | The answer should be there the moment the map is visible |
| Hover zoom on crop photos, card lifts, magnetic buttons | Generic decoration, no purpose; the brief bans the dashboard look |
| Parallax on text blocks | The Earth is the only depth layer; text that drifts is harder to read |
| A drifting or breathing loop in the curtain | Would suggest progress that is not happening |
| Idle float or pulse on the satellite, the Earth or buttons | Slow loops are vestibular triggers and add nothing (`apple-design`) |
| Typewriter or per-letter headline reveal | The headline is Vasilije's words; it should read in one look |
| Top bar hide/show on scroll | Wayfinding: it stays put |
| Focus ring, keyboard navigation in lists | Keyboard actions are never animated |
| USKORO options and tile | Not interactive |
| Step text in the curtain | Changes are announced, not performed |
| Page-load spinner or skeleton shimmer | The still poster is the loading state |

## 9. Audit of the existing motion code

`improve-animations` (audit, read-only) over `design/spikes/earth-scroll/src/*` and `style.css`, plus the
curtain in `web/src/` (it is the code the rebuild will start from). Ordered by leverage. The spike is
throwaway; these are requirements for the rebuild, not edits to the spike.

| # | Severity | Location | Before | After | Why |
|---|---|---|---|---|---|
| 1 | HIGH | `web/src/main.ts:42` | `wait(1300)` minimum curtain time | No minimum; ready = real work done (7.8) | The curtain must not outlast the work |
| 2 | HIGH | `design/spikes/earth-scroll/src/satellite.js:23,44-46` | `querySelectorAll(".btn")` + `getBoundingClientRect()` every tick | Rects cached in a `Float64Array`, refreshed on scroll end / resize / `ResizeObserver` | Layout read and allocation every frame |
| 3 | HIGH | `earth.js:154-158, 235-237, 268-270` | Cloud mesh, cloud shadow, cloud drift | Removed | Gate 1b; also lets the canvas go idle |
| 4 | HIGH | `earth.js:115`, no listener | No `failIfMajorPerformanceCaveat`, no `webglcontextlost` | Both added; still mode on failure (section 5) | A software-GL or lost context leaves a frozen or black stage |
| 5 | HIGH | `earth.js:250-260` | Weak-GPU guard only lowers DPR | Auto-still after DPR 1 still averages over 33 ms | Weak laptops must get the still page (brief) |
| 6 | MEDIUM | `style.css:189` | Reduced motion sets every `transition-duration: 0ms !important; animation: none` | Per-component reduced variants that keep short opacity fades | Reduced motion means gentler, not zero; the popup and curtain still need a calm fade |
| 7 | MEDIUM | `main.js:8` | `prefers-reduced-motion` read once | `change` listener (section 3) | Setting changed mid-visit is ignored |
| 8 | MEDIUM | `main.js:127` | `resize` not debounced; no `ignoreMobileResize` | Debounce 150 ms; `ScrollTrigger.config({ ignoreMobileResize: true })` | Refresh storms on phones when the address bar moves |
| 9 | MEDIUM | `style.css:122` | `.zoom { height: 250vh }` | `200vh` | The zoom headline stayed about 3 screens |
| 10 | MEDIUM | `web/src/ui/curtain.ts:13` | Reduced motion still slides, with `duration: 1` | Still overlay with a 200 ms opacity fade (7.8) | A 1 ms slide is a hard cut, and still motion |
| 11 | MEDIUM | `web/src/ui/curtain.ts:25` | Right cloud is the left one mirrored (`scaleX(-1)`) | Two different crops | Mirror symmetry looks fake |
| 12 | LOW | `satellite.js:11`, `style.css:166-167` | Frames switched with `background-position` | Sprite strip translated inside a 24 px box | Composite instead of paint |
| 13 | LOW | `satellite.js:5` | 48 px | 24 CSS px | Brief: about the size of a cursor |
| 14 | LOW | `style.css:141-142`, `main.js:38` | Stuck bar: `background-color` transition, `getBoundingClientRect` on every scroll | `opacity` on a band, IntersectionObserver sentinel | Compositor-only, no layout read per scroll |
| 15 | LOW | `web/src/ui/curtain.ts:26,37` | Planet fade with default linear easing | 240 ms `--ease-out` in, 160 ms out | Entrances ease out; exit faster |
| 16 | LOW | `web/src/ui/curtain.ts:30` | Ring jumps between values | 240 ms `--ease-out`, monotonic | Legible progress without faking it |

Already right in the spike (kept as is): render on demand; text entrance on fonts-ready instead of
waiting for 6 MB of textures; 70 ms hero stagger at 600 ms; chips enter 260 ms / leave 160 ms; button
label roll 240 ms, arrow 220 ms, press 0.97; option press 0.98; satellite sleep loop; live-mode failure
falls back to still mode; GSAP, three and Lenis loaded only in live mode.

**Missed opportunities** (`find-animation-opportunities`, read-only, all passed the gate of frequency,
purpose, speed and function):

| # | Location | Today | Purpose | Frequency | Proposed motion |
|---|---|---|---|---|---|
| 1 | `web/src/ui/result.ts:123` | `fitBounds(..., { animate: false })`: the map teleports | Spatial consistency | Once per search | Flight 1400 ms `ioStrong`, interruptible (7.9) |
| 2 | Spike `main.js:28` option content | `hidden` swap, content teleports | Preventing a jarring change | Occasional | Crossfade 160 / 240 ms (7.4) |
| 3 | Spike `style.css:152` underline | Pseudo-element per option, jumps | State indication | Occasional | One sliding indicator, 240 ms (7.4) |
| 4 | Curtain | No way out | Feedback / control | Rare | "Odustani" opens the curtain from its current position (7.8) |
| 5 | Phone popup | Not designed as a sheet | Spatial consistency | Occasional | Sheet with drag-to-dismiss (7.10) |

Rejected candidates: number ticker on the result count (data being read); factor bars growing (data);
hover zoom on crop photos (decoration, template look); parallax on the Kako radi text (hurts reading);
a drifting cloud loop while waiting (implies progress that is not happening).

## 10. Beat to skill

| Beat / piece | Skill that governs it |
|---|---|
| Motion thesis, what is focal, what stays still | `impeccable` (animate reference) |
| Tokens, easing and duration choices, stagger | `animate`, `emil-design-eng` |
| Hero Earth spin, descent, render loop, texture tiers, auto-still, context loss | `animation-performance` |
| Lenis feel, scrub mapping 1:1, programmatic jumps that yield to input | `apple-design` (direct manipulation, interruptibility) |
| Hero entrance and button roll / press | `emil-design-eng` |
| Zoom chips, scrim, text | `animate` |
| Kako radi tilted panel | `animate` (technique named with `animation-vocabulary`: 3D tilt, scroll-driven animation, crossfade) |
| Option bar indicator and content swap | `emil-design-eng` (tab indicator, transitions over keyframes) |
| Crop grid stagger, press | `emil-design-eng` |
| Cursor satellite | `apple-design` (critically damped, starts from the current value) + `animation-performance` (no per-frame allocation, composite only) |
| Cloud curtain | `animation-performance` (compositor while the main thread decodes) + `emil-design-eng` (perceived performance, honesty) |
| Result map flight | `apple-design` (spatial consistency, interruptible) |
| Popup and phone sheet | `emil-design-eng` (origin-aware, exit faster) + `apple-design` (drag, velocity, rubber-band) |
| Reduced motion everywhere | `apple-design` section 14 + `animate` step 7 |
| Naming of every effect in this file | `animation-vocabulary` |
| Audit of existing code, missed and rejected candidates | `improve-animations`, `find-animation-opportunities` |
| Figma terms (for a later Figma pass) | `figma-use-motion` (read only) |

## 11. Checklist the UI build must pass

- [ ] Only `transform` and `opacity` animate in CSS/WAAPI, except the curtain ring `stroke-dashoffset`.
      Grep finds no `transition: all`, no `scale(0)`, no `ease-in` (other than `ease-in-out`).
- [ ] All curves come from the four tokens / two CustomEase names; no other cubic-bezier in the code.
- [ ] Hover motion is inside `(hover: hover) and (pointer: fine)`.
- [ ] Reduced motion: every beat in section 7 shows its listed fallback; switching the OS setting mid-visit
      goes to still mode without a reload.
- [ ] Still mode works with WebGL disabled, with `?still`, and after forcing `WEBGL_lose_context`; no text
      stays at opacity 0 in any mode.
- [ ] No clouds on the Earth in hero and zoom; `earth_clouds_4k.jpg` is not loaded by the Earth.
- [ ] Zoom section is `200vh`; Kako radi `250vh` on desktop, not pinned on phone.
- [ ] Phone tier loads 2K textures and the half-size Montenegro patch (check the Network panel at 390 px).
- [ ] Satellite: 24 CSS px, follows with the 85 ms smoothing, never covers the primary button label,
      hidden over maps and from the moment an analysis starts, parked on touch and under reduced motion.
      A Performance recording of 5 s of mouse movement shows no layout in the satellite tick and no
      growing heap.
- [ ] Curtain: no curtain when the result is cached (under 120 ms); with throttled network the curtain
      opens within one 240 ms ring transition of "Spremno"; the ring never moves backwards and never moves
      without a finished stage; "Odustani" and Escape work; no `wait(...)` minimum exists.
- [ ] Curtain stays smooth while data decodes (recording shows the cloud transforms on the compositor,
      no dropped frames from long tasks).
- [ ] Result map flight can be stopped by wheel, drag and pinch; reduced motion jumps.
- [ ] Popup grows from its tip; a second click replaces it without re-animating; phone sheet dismisses
      by flick (over 0.11 px/ms) or 30% drag.
- [ ] Lenis is off on touch (`syncTouch: false`); maps, lists and the sheet scroll themselves
      (`data-lenis-prevent`); the curtain stops Lenis.
- [ ] Focus moves to the target heading after every programmatic jump; no pinned section traps focus.
- [ ] Performance budget (section 5) recorded on a normal laptop, a mid-range Android phone and an iPhone;
      numbers written into the build report. Auto-still triggers on a throttled or weak GPU.
- [ ] Every motion played at 4x slow (DevTools Animations panel) and checked again the next day.

## 12. Questions for Vasilije (motion choices only he can make)

1. **Curtain on fast loads.** Honest rule (default): the curtain lasts exactly as long as the real work,
   so on a fast connection it may half-close and open again, and a cached result shows no curtain at all.
   Alternative: always let it close fully (1 s) even when the data is already there. That would be a
   show, not a wait, and the screen would say "Učitavamo podatke" for work that is done. Keep the honest
   rule?
2. **Satellite size.** 24 px (the size of a cursor, as the brief says) or 48 px (the Earth test, easier to
   see)?
3. **Satellite after the result.** It disappears when the analysis starts. Should it come back when you
   scroll up above the flow (default), or stay gone for the rest of the visit?
4. **Phone popup.** A bottom sheet you can swipe down (default, matches the Figma phone frame), or a
   full-screen panel with only a "Zatvori" button?
5. **"Počni" button.** Fly through the zoom to Funkcionalnosti in about 1.5 s, so the Earth plays fast
   (default), or jump straight there with no scroll?

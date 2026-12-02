# GeoSavjet motion spec

Status: design Task 5, written 2026-10-30, fix round 1 applied the same day (review
`.superpowers/sdd/2026-10-29-design-phase/task-5-review.md`, controller rulings C1, I1 to I7, cuts, minors).
Not yet approved by Vasilije (Gate 2 covers the look; section 12 lists the motion choices only he can make).
Sources: `design/brief.md` (Gate 1 and Gate 1b), `CLAUDE.md` section 1, `PRODUCT.md`,
`design/archive/critique-screens.md`, the Figma screens in `design/figma.md`, and the Earth test in
`design/spikes/earth-scroll/`. Its tested values are reused unless listed in "Changes from the spike" below.

Figma: no motion was set in Figma (plan Task 5 step 2); the Figma MCP budget is reserved by the
controller, so this spec is text only. Terms follow the `figma-use-motion` vocabulary (easing type
`EASE_OUT` / `EASE_IN_AND_OUT` with a custom cubic-bezier, timeline duration in seconds, `TRANSLATION_X/Y`,
`SCALE_XY`, `ROTATION`, `OPACITY`) so a later Figma pass can copy the values 1:1.

Skills applied: `animate`, `animation-performance`, `animation-vocabulary` (effect names in sections 7
and 10), `emil-design-eng`, `apple-design`, `find-animation-opportunities` (read-only sweep of the spike
and `web/`), `improve-animations` (audit of the spike's motion code; delivered as a findings table, not as
separate executable plans, because this is a spec), `impeccable` (`animate` reference, motion thesis).
`figma-use-motion` was read for terminology only; no Figma call was made.

## Changes from the spike's tested values (must be re-tested in the build)

| Spike value | This spec | Why | Re-test |
|---|---|---|---|
| Zoom section `250vh` (`style.css:122`) | `200vh` | Spike review: the zoom headline stayed about 3 screens | Yes: camera ranges and chip thresholds were tuned at 250vh (section 7.2) |
| Scrubbed zoom text and option bar easing `power2.out` (`main.js:113-114, 119-121`) | `ease: "none"` | Scroll maps 1:1 to the visitor's hand; Lenis already adds the inertia | Yes: feel-check against the spike side by side |
| Satellite fade-out 280 ms (`style.css:172`) | 160 ms | Exit faster than enter (enter stays 240 ms) | Feel-check only |
| Satellite 48 px (`satellite.js:5`) | 24 CSS px, snapped by DPR (section 6) | Brief: about the size of a cursor | Question 2 |
| Weak-GPU guard: DPR steps only, gap between rendered frames (`earth.js:250-260`) | One guard on rAF callback-to-callback time; steps DPR, then switches to still | Weak laptops must get the still page (brief) | Yes, on a weak laptop |
| Earth with clouds (`earth.js:154-158`, `:69-70`, `:235`, `:237`, `:268-270`) | No clouds | Gate 1b | Look check |
| Curtain (`web/src/ui/curtain.ts`): 750 ms slides, mirrored right cloud, 1300 ms minimum (`web/src/main.ts:42`) | Section 7.8 | Honesty rules, two different crops | Yes |

## 1. Motion thesis

- **Focal moment (one):** the descent. Scroll drives the camera from orbit to Montenegro: the Earth
  turns the Balkans into daylight, closes in, the chips name the data at each depth, and the country
  outline draws itself. This is the one authored sequence on the page; it explains what the tool looks
  at ("Od orbite do opštine") and it is what Vasilije asked for (the Webflow page, Grab and Go).
- **Second authored moment:** the cloud curtain. It is a waiting screen: it adds no waiting beyond its
  own close-and-open animation, and its progress only moves when a real stage has finished.
- **Continuity:** option content swaps, step-to-step scrolling in the flow, the result map flying from the
  country to the opština, the popup growing from the clicked point.
- **Feedback:** button press, option press, crop tile press, curtain cancel.
- **Everything else is still.** The flow is Operate mode (people read data and decide), so motion there
  is short (under 300 ms) and never decorates data.

## 2. Tokens

Extend the spike's existing `--ease-out` (`design/spikes/earth-scroll/src/style.css:18`); do not add a
parallel set. Curves come from the `animate` / `emil-design-eng` tables.

```css
:root {
  /* curves */
  --ease-out:    cubic-bezier(0.23, 1, 0.32, 1);    /* entrances, exits, feedback, cancel */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);   /* things that move across the screen from A to B */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);    /* phone bottom sheet */
  --ease-hover:  ease;                               /* colour change on hover only */

  /* UI durations */
  --dur-press:       140ms;  /* :active scale */
  --dur-hover:       150ms;  /* colour on hover */
  --dur-exit:        160ms;  /* anything leaving: chips, content out, satellite out, planet out */
  --dur-popup-in:    180ms;
  --dur-popup-out:   120ms;
  --dur-arrow:       220ms;  /* button arrow nudge */
  --dur-ui:          240ms;  /* routine state change: content in, indicator, label roll, ring step, satellite in */
  --dur-chip-in:     260ms;
  --dur-sheet-in:    300ms;
  --dur-sheet-out:   200ms;
  --dur-cancel:      300ms;  /* curtain "Odustani" */
  --dur-reveal:      300ms;  /* crop grid entrance (Operate mode) */

  /* story durations (Persuade mode, longer by design) */
  --dur-story:       500ms;  /* phone Kako radi reveal */
  --dur-focal:       600ms;  /* hero entrance */
  --dur-canvas:      900ms;  /* Earth canvas over its still poster */
  --dur-still-swap:  400ms;  /* canvas fade-out when auto-still triggers */
  --dur-curtain-in:  1000ms; /* clouds close */
  --dur-curtain-out: 700ms;  /* clouds open */
  --dur-flight:      1400ms; /* result map flight, desktop; 1000ms on phone */
}
```

JS side (GSAP, Lenis and MapLibre take functions, not CSS strings): register the same curves once with
GSAP `CustomEase` (free under the GSAP standard licence since 3.13, recorded in `design/ASSETS.md`):
`CustomEase.create("outStrong", "0.23,1,0.32,1")`, `CustomEase.create("ioStrong", "0.77,0,0.175,1")`, and
pass `gsap.parseEase("ioStrong")` wherever a library asks for an easing function. Durations are read from
the CSS tokens (`getComputedStyle(root)`) once at load, not typed again in JS.

Rules that hold everywhere:

- Animate `transform` and `opacity` only. Two named exceptions: the curtain's progress ring
  (`stroke-dashoffset` on a 136 px SVG, four steps, section 7.8) and the WebGL canvases (Earth, MapLibre),
  which draw their own frames.
- Never `transition: all`. Never `scale(0)`; entrances start at `scale(0.97)` + `opacity: 0` at most.
- Exit faster than enter.
- Hover motion only inside `@media (hover: hover) and (pointer: fine)`.
- Dynamic UI uses CSS transitions or WAAPI (they retarget from the current value). `@keyframes` only for
  the one-time hero entrance. An element that is inserted and must animate in (popup content, sheet)
  uses WAAPI `element.animate()` or `@starting-style`, never a transition that needs a forced reflow.
- Scroll-scrubbed motion maps scroll 1:1 (`ease: "none"`): scroll is the visitor's hand (`apple-design`,
  direct manipulation), and Lenis supplies the inertia. Exception: the Earth camera keeps the spike's
  smoothstep and in-out-cubic ranges inside `earth.js` `apply()`, because they shape a camera path.
- `will-change: transform` only on the satellite (it moves constantly) and on the curtain layers while
  they animate (set just before, removed on `finish`). Nowhere else.

## 3. Modes and how the page picks one

| Mode | When | What runs |
|---|---|---|
| **live** | WebGL2 available, context created with `failIfMajorPerformanceCaveat: true`, no reduced motion, no `?still`, no session flag `geosavjet-still` | three.js Earth, Lenis, GSAP ScrollTrigger, cursor satellite |
| **still** | Any of: no WebGL2; the context fails the performance caveat (software GL); texture or shader error; the frame-time guard switches (section 5); `webglcontextlost`; `navigator.connection.saveData` | Still renders (`earth-hero-*`, `earth-montenegro-*`), native scroll, IntersectionObserver swaps, everything visible. three, GSAP and Lenis are never downloaded (dynamic imports) |
| **reduced** | `prefers-reduced-motion: reduce` | Same as still, plus each beat's reduced fallback (section 7) |

- `prefers-reduced-motion` is read once at load. A change during the visit applies on the next load.
  (CSS rules inside `@media (prefers-reduced-motion: reduce)` still react at once; only the JS mode waits.)
- Once still mode is entered for a technical reason, write `sessionStorage["geosavjet-still"] = "1"` in
  `try/catch` (storage can throw). The page renders correctly without storage.
- Content is visible in the default CSS state. Live mode hides entrance targets only after the `is-live`
  class is set, so a failed script never leaves a blank page (the spike's fix, commit 43971d1, stays).

## 4. Smooth scroll and ScrollTrigger

**Lenis** (1.3.27, MIT) only in live mode.

```js
const lenis = new Lenis({
  lerp: 0.09,            // tested in the spike: calm, not floaty
  smoothWheel: true,
  syncTouch: false,      // phones keep native touch scrolling and momentum; never hijack touch
  wheelMultiplier: 1,
  anchors: { offset: -barHeight },   // in-page links land under the sticky option bar
  autoRaf: false,
  prevent: (node) => node.closest("[data-lenis-prevent]") !== null,
});
lenis.on("scroll", ScrollTrigger.update);
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);
```

- `data-lenis-prevent` on: the opština map, the opština list, the result map, the popup and phone sheet.
- `lenis.stop()` while the curtain is up; `lenis.start()` when it has opened.
- Programmatic jumps (top-bar links, hero button, steps in the flow, back links) use
  `lenis.scrollTo(target, { duration, easing: gsap.parseEase("ioStrong") })` with
  `duration = clamp(0.6, 0.35 * distance / innerHeight, 1.6)` seconds.
- The visitor always wins: wheel and keys cancel a Lenis jump. Touch with `syncTouch: false` is not handled
  by Lenis, so a `touchstart` listener (passive) cancels the jump with
  `lenis.scrollTo(scrollY, { immediate: true })`. Verify on a real phone.
- Under reduced or still mode every jump is instant (`scrollIntoView({ behavior: "auto" })`).
- Focus follows every jump: when it resolves, focus moves to the target heading (`tabindex="-1"`,
  `preventScroll: true`). A pinned beat never traps focus.

**ScrollTrigger** (GSAP 3.15.0 standard licence) reads progress; it does not pin.

- Pinning uses CSS `position: sticky` (as in the spike): no pin-spacer reflow.
- `ScrollTrigger.config({ ignoreMobileResize: true })`: the phone address bar must not trigger a refresh.
  Sticky heights use `100svh`.
- `ScrollTrigger.refresh()` after `document.fonts.ready` and on `resize` debounced 150 ms (the spike
  refreshes on every resize event). `earth.resize()` is debounced the same way.
- `scrub: true` everywhere (no numeric scrub lag): Lenis already smooths.
- Six triggers, no more: (1) the descent, `start: 0` to the end of the zoom section, feeds
  `earth.setProgress(p)` and the chip thresholds; (2) hero text leave; (3) zoom text enter; (4) Kako radi
  progress; (5) Funkcionalnosti scrim; (6) option bar entrance.

## 5. WebGL Earth: budget and fallbacks

**No clouds on the Earth** (Gate 1b). Remove the cloud mesh, the cloud shadow term and the cloud drift
(`earth.js:154-158`, `:69-70`, `:235`, `:237`, `:268-270`; line 236 is exposure and stays), and stop loading
`earth_clouds_4k.jpg` for the Earth (2.2 MB download; a 4096 x 2048 RGBA texture with mipmaps is about
45 MB of GPU memory). The texture is still used, as pre-cut images, by the curtain (section 7.8). Faint
borders, limb haze and the scrim under the headline stay (Gate 1b, 3).

**Texture tiers (two)**

The tier is chosen once, after the WebGL context exists, from device capability and the viewport
together:

```js
const high =
  matchMedia("(pointer: fine)").matches &&
  renderer.capabilities.maxTextureSize >= 4096 &&
  Math.max(innerWidth, innerHeight) * devicePixelRatio >= 1800 &&
  (navigator.deviceMemory === undefined || navigator.deviceMemory >= 4);
```

| Tier | Typical devices | Day / night | Montenegro patch | DPR cap | Sphere segments | Anisotropy |
|---|---|---|---|---|---|---|
| High | 1920 x 1080 monitor at DPR 1 (1920), 1536 x 864 laptop at DPR 1.25 (1920), MacBook at DPR 2 | 4096 x 2048 | full (about 2900 x 2400) | 2 | 192 x 96 | 8 |
| Low | phones and tablets (coarse pointer), small or weak laptops | 2048 x 1024 | half size (about 1450 x 1200) | 1.5 | 128 x 64 | 4 |

GPU memory: High about 160 MB, Low about 60 MB (estimates; measure on the device). Download: High about
3.3 MB, Low at most 1.5 MB, both after first paint, behind the hero still (68 KB desktop, 70 KB phone).

**Render loop**

- Hero idle spin: `0.03 rad/s` (about 3.5 minutes per turn, spike), rendered every frame.
- Once scrolling starts the spin freezes and frames render on demand: only when progress changed (spike
  `dirty` flag). With no clouds nothing else moves, so the canvas is idle whenever the page is still.
- `earth.stop()` when the tab is hidden, when the curtain closes, and while the result section is on
  screen (MapLibre needs the GPU). `earth.start()` again when the visitor scrolls back above the Kultura
  section.

**Frame-time guard (one)**

- Measured from rAF callback to rAF callback, only across consecutive callbacks that each rendered a frame;
  any callback that did not render, or any gap over 100 ms, resets the window. The first 20 frames after
  `onReady` are skipped (texture upload).
- Window: 45 such intervals. If their mean is over 24 ms (the spike's tested threshold): step the DPR down
  one level (2 to 1.5 to 1). If the DPR is already 1, switch to still mode: the still for the current
  progress is placed under the canvas, the canvas fades out (`opacity` 1 to 0, `--dur-still-swap`,
  `--ease-out`), then `earth.stop()`, `lenis.destroy()`, ScrollTriggers killed, IntersectionObserver swaps
  take over, session flag set.

**Context loss**

- `canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); toStill(); })`: the still is
  shown at once (no fade: the canvas is already blank), the loop stops, the session flag is set.
- No automatic return to live mode after `webglcontextrestored`; the next page load decides.

**Performance budget (whole page)**

| Item | Budget |
|---|---|
| Frame interval during the descent | p95 at most 20 ms on a normal laptop (integrated GPU, 60 Hz), at most 25 ms on a mid-range phone. The guard above is the floor |
| Heaviest case to test | "Počni" (and top-bar links) fast-forwarding the whole descent in 1.6 s |
| JS per frame (Lenis + ScrollTrigger + `earth.apply` + satellite) | at most 2 ms |
| Long tasks while scrolling | none over 50 ms (fonts, textures and JSON parse finish before the first scroll or run in a worker) |
| Composited layers | Earth canvas, 2 scrims, sticky option bar band, satellite; plus 3 curtain layers only while the curtain is up |
| Live-mode JS | three about 139 KB, gsap + ScrollTrigger about 44 KB, Lenis about 5 KB (spike numbers); loaded only in live mode |
| Blur | none animated anywhere |

All numbers must be checked on real hardware (headless SwiftShader gave 2 to 4 fps in Task 2 and says
nothing): DevTools Performance panel on a normal laptop, remote debugging on a mid-range Android phone and
an iPhone.

## 6. Cursor satellite (whole page)

What: the pixel Landsat 8 sprite (NASA 3D Resources, `sprites/landsat8-24.png`, 13 yaw frames of 24 px).
Purpose: delight on a Persuade surface, decided by Vasilije (Gate 1, decision 2). Allowed because it lives
on the scroll story and never sits on data.

| Field | Spec |
|---|---|
| Size | About 24 CSS px, snapped so every sprite pixel is a whole number of device pixels: `size = 24 * Math.max(1, Math.round(devicePixelRatio)) / devicePixelRatio` CSS px (DPR 1 and 2: 24; DPR 1.25: 19.2; DPR 1.5: 32; DPR 3: 24). `image-rendering: pixelated`. See question 2 |
| Trigger | Appears on the first scroll past 4 px, once a mouse pointer has moved (`pointerType === "mouse"`). `opacity` 0 to 1, `--dur-ui`, `--ease-out` |
| Follow | `position: fixed`, `transform: translate3d(x, y, 0)` only. Offset 16 px right, 18 px down from the pointer tip. First-order exponential smoothing, no overshoot: `k = 1 - Math.exp(-dt / 0.085)`, `x += (tx - x) * k` (time constant 85 ms, 95% settled in about 255 ms; spike value). `dt` capped at 50 ms |
| Bank | Yaw frame from smoothed horizontal velocity (`vx = vx * 0.8 + v * 0.2`, frame `round(6 + clamp(vx / 140, -6, 6))`). The frame is chosen by translating the sprite strip inside an `overflow: hidden` box (`transform: translateX(-f * size)`), not by `background-position` (that repaints) |
| No per-frame layout reads | No `querySelectorAll` or `getBoundingClientRect` inside the tick. There is one primary button per screen: an IntersectionObserver tells which one is on screen, and its rectangle is cached in four plain numbers, refreshed on Lenis scroll end and on `resize` (debounced). The only per-frame allocation is the transform string; skip the write when the move is under 0.1 px |
| Sleep | The rAF loop stops when settled (distance under 0.3 px, speed under 5 px/s, straight frame) and wakes on `pointermove` (spike behaviour) |
| Avoid | Never over the primary button's label: if the target box overlaps the cached rectangle, the target moves to the button's right edge + 10 px. `pointer-events: none`, `aria-hidden="true"` |
| Hidden | `opacity` to 0, `--dur-exit`, `--ease-out`, when: an analysis starts (before the clouds move); the pointer leaves the window; the pointer is over a map (opština map, result map). It stays hidden on the result section and returns when the visitor scrolls back above the Kultura section (question 3) |
| Touch / phone | No cursor: the sprite sits still beside the selected option in the option bar and moves with the page (in flow). When the selected option changes it jumps to the new one (no travel) |
| Reduced / still mode | The same parked still sprite. No follow, no bank |
| Interruption | None needed: the target updates on every `pointermove`; smoothing always starts from the current position |

## 7. Beats

### 7.0 Purpose and reduced motion per beat

| Beat | Purpose (one word from `animate`) | Reduced-motion version |
|---|---|---|
| 7.1 Hero | Explanation (Earth), feedback (button) | Hero still, text visible at once, no button movement |
| 7.2 Zoom | Explanation (the focal descent) | Montenegro still with outline; text and chips static |
| 7.3 Kako radi | Explanation | Three flat panels under their beats, no tilt, no swap |
| 7.4 Option bar | State indication, preventing a jarring change | Indicator jumps, content swaps instantly |
| 7.5 Kultura | Feedback; one-time list entrance | Tiles visible at once; instant jump to Opština |
| 7.6 Opština | Feedback, state indication | No polygon fade; instant jumps |
| 7.7 Izbor načina | Feedback | No hover; press colour only |
| 7.8 Curtain | State indication (real progress) | Still overlay with a plain bar, opacity fade only |
| 7.9 Result flight | Spatial consistency | Map jumps to the opština |
| 7.10 Popup / sheet | Spatial consistency (origin), preventing a jarring change | Opacity only |
| 6 Satellite | Delight (Gate 1 decision) | Parked still sprite |

Each beat below lists what moves, trigger, property, duration, easing, stagger, interruption, reduced
motion, phone and budget.

### 7.1 Hero (one screen)

| What | Trigger | Property | Duration / easing | Notes |
|---|---|---|---|---|
| Earth spin | Always while at the top, live mode | three.js `rotation.y` | `0.03 rad/s`, constant (linear) | Freezes on the first scroll; the descent turns from that angle (spike `startSpin`) |
| Earth canvas over the still poster | Textures ready (`onReady`) | canvas `opacity` 0 to 1 | `--dur-canvas`, `--ease-out` | The still is the same render; it gets `visibility: hidden` afterwards |
| Headline line 1, line 2, lede, button | `document.fonts.ready` or 600 ms, whichever is first, once per load | `opacity` 0 to 1, `translateY(14px)` to 0 | `--dur-focal`, `--ease-out`, stagger 70 ms (0, 70, 140, 210) | The one `@keyframes` on the page. The button is clickable during its entrance |
| Hero text leaving | Scroll, `start: "top top"`, `end: "55% top"` | `translateY(0 to -18vh)`, `opacity` 1 to 0 | Scrubbed, `ease: "none"` | Reverses exactly when scrolling back |
| Button hover / focus | `:hover` (fine pointer), `:focus-visible` | label roll `translateY(-110%)` / `translateY(0)`; arrow `translateX(4px)` | label `--dur-ui`, arrow `--dur-arrow`, `--ease-out` | Transitions: a quick in-out retargets |
| Button press | `:active` | `scale(0.97)` | `--dur-press`, `--ease-out` | On pointer-down |
| "Počni" | click / Enter | Lenis `scrollTo("#funkcionalnosti")` | 1.6 s (the formula gives 0.35 x 5.5 screens = 1.9 s, clamped to 1.6 s: hero 100vh + zoom 200vh + Kako radi 250vh), `ioStrong` | Fast-forwards the whole descent; the heaviest render case (section 5). Question 5 |

Interruption: wheel, keys or touch cancel the "Počni" jump. Reduced / still: hero still, all text visible
at once, no entrance, no label roll, no arrow travel, no press scale; focus shows the 2 px focus ring;
"Počni" jumps instantly with focus on the Funkcionalnosti heading.
Phone: same; Earth 110vw across, clipped by the fixed stage; hover roll never fires on touch (gated).
Budget: one Earth draw per frame while spinning; entrance is compositor-only CSS.

### 7.2 Zoom to Montenegro (pinned)

- **Length:** `200vh` (was `250vh`). The descent progress `p` runs from the page top to
  `zoom.offsetTop + zoom.offsetHeight - innerHeight` = 100vh + 200vh - 100vh = **200vh of scroll** (was
  250vh). The pinned part (sticky) is now **1 screen** of scroll (was 1.5; the brief says about 1.5).
  Flag: if 1 screen feels rushed on a device, go back to 225vh, not 250vh.
- **Earth camera** (ranges are fractions of `p`, unchanged from `earth.js` `apply()`; each now spans 20%
  less scroll): turn toward Montenegro `inOutCubic(range(p, 0.02, 0.72))` = scroll 4 to 144vh; descend
  `smooth(range(p, 0.08, 0.97))` = 16 to 194vh; sun from night to day `range(p, 0.1, 0.7)` = 20 to 140vh;
  haze fades `range(p, 0.55, 0.9)` = 110 to 180vh; borders fade in to 0.42 `range(p, 0.55, 0.78)` = 110 to
  156vh; outline draws itself `range(p, 0.86, 0.985)` = 172 to 197vh. Cloud ranges are deleted.
- **Zoom text** (h1 "Od orbite / do opštine.", line "Podaci sa satelita, analiza na mreži od 20 metara."):
  scrubbed, `start: "top 45%"`, `end: "top top"` (scroll 55 to 100vh, unchanged); scrim `opacity` 0 to 1
  from 0; h1 `opacity` 0 to 1 + `translateY(28px)` to 0 from 0.1; line `translateY(20px)` from 0.25;
  `ease: "none"` (spike: `power2.out`, see Changes).
- **Chips** ("SENTINEL-2 · 10 m izvorno", "COPERNICUS DEM · 30 m izvorno", "ESA WORLDCOVER · 10 m izvorno",
  "ANALIZA · 20 m"): class toggled when `p` crosses 0.50, 0.62, 0.74, 0.86 (both directions) = scroll 100,
  124, 148, 172vh (were 125, 155, 185, 215vh). Transition `opacity` + `translateY(8px)` to 0: enter
  `--dur-chip-in`, leave `--dur-exit`, `--ease-out`. The thresholds are the stagger. The "SNIMAK, OBRAĐEN"
  label on the close-up appears with the last chip.
- **Re-test at 200vh:** every range and threshold above, at 1440 x 900 and 390 x 844: the first chip should
  still appear after the zoom headline is readable, and the outline should finish before the pin ends.
- **Interruption:** everything is scrubbed or a class toggle with transitions; reversing the scroll
  reverses it from wherever it is.
- **Reduced / still:** one Montenegro still with the outline; h1, line and chips static; the scrim switches
  on without a fade (IntersectionObserver, spike `stillMode`).
- **Phone:** same section; Montenegro sits above the text block; the scrim mask is vertical only.
- **Budget:** one draw per changed scroll frame; no DOM layout reads in `onUpdate`.

### 7.3 Kako radi (tilted panel)

Desktop: pinned with CSS sticky; section height `250vh` (1.5 screens of pinned scroll, as the brief says).

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Panel straightens (3D tilt) | Section progress 0 to 0.4 | `rotate(4deg) scale(0.92)` to `rotate(0) scale(1)`, `transform-origin: 50% 50%` | Scrubbed, `ease: "none"` |
| Panel content crossfade: crop grid, opština map, result popup | Progress crosses 1/3 and 2/3 (class toggle) | Outgoing `opacity` 1 to 0; incoming `opacity` 0 to 1 + `translateY(8px)` to 0 | out `--dur-exit`, in `--dur-ui`, `--ease-out`; incoming starts 60 ms after outgoing |
| Beat text (3 x h2 + line) | none | not animated: all three always visible; the active beat's h2 is `--ink`, the others `--sky`, switched instantly | |

The panel is three stacked `<img>` layers of real interface parts (`aria-hidden`); only opacity changes.
Interruption: the tilt reverses with the scroll; swaps are transitions and retarget.
Reduced / still: the panel flat, the three panels shown under their beats, no swap.
Phone: not pinned. Each beat is its own block with its panel below, revealed once when 25% of it is in
view (IntersectionObserver, `once`): `opacity` 0 to 1 + `translateY(16px)` to 0, `--dur-story`,
`--ease-out`; no tilt.
Budget: three image layers, transforms only.

### 7.4 Funkcionalnosti and the option bar

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Funkcionalnosti scrim (85% `--night`) | Scroll, `start: "top 95%"`, `end: "top 35%"` | `opacity` | Scrubbed, `ease: "none"` |
| Option bar entrance | Scroll, `start: "top 75%"`, `end: "top 25%"` | `opacity`, `translateY(36px)` to 0 | Scrubbed, `ease: "none"` (spike: `power2.out`) |
| Stuck band | IntersectionObserver sentinel at the bar's top (the spike calls `getBoundingClientRect` on every scroll) | `opacity` of a `--night` `::before` band 0 to 1 | `--dur-exit`, `--ease-out` (the spike transitions `background-color`) |
| Selected underline (2 px `--leaf`) | Click / Enter on an active option | One indicator element: `translateX` + `scaleX` to the new option's box (`transform-origin: 0 50%`) | `--dur-ui`, `--ease-out` (the visitor's own action; ease-out answers at once). On another wrapped row (phone): no slide, old out `--dur-exit`, new in `--dur-ui` (opacity) |
| Content under the bar | Option change | Outgoing `opacity` to 0; incoming `opacity` 0 to 1 + `translateY(8px)` to 0 | out `--dur-exit`, in `--dur-ui`, `--ease-out`. The content area keeps the height of its tallest panel (`min-height`, measured once at load and on resize), so the page below does not jump |
| Option press | `:active` on active options | `scale(0.98)` | `--dur-press`, `--ease-out` |
| Option hover | `:hover` (fine pointer) | colour `--ink` to `--sky` | `--dur-hover`, `ease` |
| USKORO options | none | not animated (`aria-disabled`) | |

Interruption: transitions, so fast double clicks retarget. Reduced: scrim and bar appear without scrub
(IntersectionObserver class); the indicator jumps; content swaps instantly (brief); hover colour stays.
Phone: wraps to two lines (brief; Vasilije's open look choice in the critique: wrap, or one row that
scrolls sideways). If he picks the sideways row: native horizontal scroll with
`scroll-snap-type: x proximity`, the selected option scrolled into view with
`scrollIntoView({ inline: "nearest", behavior: "smooth" })` (instant under reduced motion).
Budget: two triggers, a 2 px indicator, an opacity band.

### 7.5 Kultura ("Šta želite saditi?")

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Tiles enter as a list (stagger) | First time 25% of the grid is in view (once per page load) | `opacity` 0 to 1, `translateY(12px)` to 0 | `--dur-reveal` (300 ms), `--ease-out`, stagger 40 ms in reading order (8 tiles, last starts at 280 ms). Never blocks clicks |
| Tile press | `:active` | `scale(0.98)` | `--dur-press`, `--ease-out` |
| Tile hover | `:hover` (fine pointer) | name colour to `--sky` | `--dur-hover`, `ease` |
| Selected | Click / Enter | 2 px `--leaf` edge on, instantly | not animated |
| Go to Opština | 120 ms after the selection (press and selected edge register first) | Lenis `scrollTo("#opstina")` | duration rule (section 4), `ioStrong` |
| "USKORO" tile | none | not animated | |

Interruption: a click during the entrance works at once (the tile jumps to its final state); the auto
scroll is cancelled by any wheel, key or touch; choosing another crop before the scroll ends retargets the
same jump. Back from later steps ("Promijeni kulturu") scrolls here with the same rule.
Reduced: tiles visible at once; instant jump to Opština, focus on its heading.
Phone: two tiles wide, same values; tap feedback is `:active` only.
Budget: 8 small transform/opacity layers for at most 580 ms, once.

### 7.6 Opština ("U kojoj opštini?")

- Map (MapLibre, 23 opštine) and list. Polygon hover (fine pointer): fill opacity via `feature-state` with
  MapLibre's paint transition `fill-opacity-transition: { duration: 150 }`. List row hover: colour
  `--dur-hover`, `ease`.
- Selecting (map or list): `--sky` 35% fill + 2 px `--leaf` edge, instantly. The map does not zoom here
  (the whole country stays visible). After 120 ms, Lenis `scrollTo("#izbor")`.
- "Promijeni kulturu" (back link): Lenis `scrollTo("#kultura")`, same rule.
- Interruption: hover transitions retarget; the auto scroll is cancelled by input; a second selection
  before the scroll ends retargets it.
- Not animated: list order, list filtering, the map's own pan/zoom (MapLibre defaults).
- Reduced: `fill-opacity-transition` 0; jumps instant. Phone: map above the list; no hover; the satellite
  is hidden over the map.
- Budget: MapLibre paint transitions on 23 polygons; no CSS animation.

### 7.7 Izbor načina ("Šta vam treba?")

- Two choices, "Imam svoju parcelu" and "Pronađi mi najbolja područja". Press `scale(0.98)` `--dur-press`
  `--ease-out`; hover colour `--dur-hover` `ease`. Choosing one starts the search (section 7.8) on the
  same press and sets `aria-busy="true"` on the choice (instant feedback during the first 400 ms).
- "Promijeni opštinu" (back link): Lenis `scrollTo("#opstina")`, same rule.
- When the visitor reaches this step, the curtain images are fetched and decoded (`img.decode()`), so the
  curtain never waits for its own pictures.
- Interruption: a second press while a search runs is ignored. Reduced and phone: as above without hover.
- Budget: two press transitions; image decode happens before the click.

### 7.8 Cloud curtain (search transition)

Material: two pre-cut crops of the NASA Blue Marble cloud texture (public domain, `design/ASSETS.md`),
baked at build time to WebP with alpha (cloud brightness to alpha, colour `--ink`), so no runtime blend
mode. Two **different** crops left and right (the prototype mirrors one with `scaleX(-1)`, which reads as
a Rorschach blot). Desktop 2 x about 1600 x 1800 px, at most 350 KB each; phone 2 x 800 x 1700 px, at
most 120 KB each. The inner edge of each crop is feathered so a closed curtain leaves a centre plate: at
least 30% of the width on desktop, at least 160 px on phone, where cloud alpha stays under 0.15. The step
text sits on a 70% `--night` plate (critique P1: the phone label sat on white cloud).

**"Ready" (the real work)** starts on the click, in this order:

1. Data downloaded, decoded and zones labelled.
2. Overlay painted on the map.
3. Map moved to the opština with `fitBounds(target, { animate: false })` and waited to `idle` (its tiles
   are now cached).
4. Map moved to the Montenegro overview with `jumpTo(overview)` and waited to `idle` again.

Ready = step 4 done. The map then sits on a loaded overview, and the flight in 7.9 ends on cached tiles.

**Honesty rules (binding; hybrid, question 1 option a)**

1. If ready comes within 400 ms, there is no curtain at all (the press state is the feedback).
2. Otherwise, at 400 ms the curtain commits to a full close (`--dur-curtain-in`, 1000 ms). It never
   reverses mid-close.
3. The curtain opens as soon as both are true: the close has finished and the work is ready. There is no
   minimum display time; the prototype's `wait(1300)` (`web/src/main.ts:42`) is removed. The most it adds
   beyond the work is the rest of its own close (under 1 s, when the work ends just after 400 ms).
4. The ring moves only when a real stage finishes; never on a timer, never backwards.

| Stage finished | Ring | Step text after it |
|---|---|---|
| (start) | 0 | "Učitavamo podatke" |
| 1. data decoded, zones labelled | 0.25 | "Povezujemo područja" |
| 2. overlay painted | 0.5 | "Crtamo mapu" |
| 3. target view idle | 0.75 | "Crtamo mapu" |
| 4. overview idle (ready) | 1 | "Spremno" |

Four steps only; no progress inside a stage (with gzip or brotli the byte count does not match
`Content-Length`).

**Motion**

| What | Property | Duration / easing |
|---|---|---|
| Satellite leaves | `opacity` to 0 | `--dur-exit`, `--ease-out`, at click |
| At 400 ms (not ready): Lenis stops, Earth loop stops, the page behind gets `inert` | none | |
| Left and right clouds close together (no stagger) | `translateX(-100%)` and `translateX(100%)` to 0 | `--dur-curtain-in` (1000 ms), `--ease-out`: about 90% of the travel is done by 400 ms, so it reads as closed quickly and settles for the rest |
| Planet + ring + step text + "Odustani" appear | `opacity` 0 to 1, planet `scale(0.97)` to 1 | `--dur-ui`, `--ease-out`, starting 300 ms after the clouds start |
| Ring step | `stroke-dashoffset` (named exception: 136 px SVG, four changes) | `--dur-ui`, `--ease-out`; the step to 1 uses `--dur-exit` |
| Step text | swapped, not animated | `aria-live="polite"`; ring `role="progressbar"` with `aria-valuenow` |
| Curtain opens | clouds back to `-100%` / `100%`; planet group `opacity` to 0 | clouds `--dur-curtain-out` (700 ms) `--ease-in-out` (they cross the screen); planet group out `--dur-exit`, starting with the clouds |

Driver: WAAPI (`element.animate`) on transform and opacity, never rAF: the main thread is busy decoding
exactly now, so the clouds must run on the compositor (`animation-performance`). `will-change: transform`
on the two cloud layers only while they animate. The ring is paint on the main thread and may lag a little
while decoding; it only moves at stage ends, so this is accepted.

**Focus:** when the curtain appears, focus moves to "Odustani". When it opens on a result, `inert` is
removed and focus moves to the result heading; after cancel or error, to the Izbor načina heading.

**Interruption and cancel**

- "Odustani" (`--sky` text link) and Escape: abort the work (`AbortController`), then open the curtain
  from its current position in `--dur-cancel` (300 ms) `--ease-out` (a user action answers at once),
  restart Lenis, return focus to Izbor načina.
- After 8 s without the next stage, the step text adds "Sporija veza, još učitavamo." At 30 s the existing
  error path applies ("Nešto nije u redu s učitavanjem podataka. Pokušajte ponovo.") and the curtain opens
  on the error.
- A second press on a choice while the search runs is ignored.

**Reduced motion:** no sliding. A still overlay (`--night` 92%, the still small Earth image, step text, a
2 px progress bar) fades in with `opacity` 200 ms `ease` and out with `--dur-exit`. Same 400 ms rule, no
minimum, opens as soon as ready. The bar is `scaleX` on a 2 px element (`transform-origin: 0 50%`), set
without transition, four steps.

**Phone:** same motion with the phone crops; centre plate at least 160 px; planet 96 px.
**Budget:** three compositor layers for the curtain's lifetime, no blur, no blend modes, images decoded
before the click.

### 7.9 Result map zoom

- The map is already on the loaded overview (7.8 ready, step 4). When the clouds are halfway open (350 ms
  into 700 ms), the map flies to the opština:
  `map.fitBounds(bounds, { padding, duration: 1400, easing: gsap.parseEase("ioStrong"), essential: false })`
  on desktop, `duration: 1000` on phone. Purpose: spatial consistency (where in Montenegro the answer is).
- The suitability overlay (ramp, hatch for "nije pogodno") is visible during the flight; it does not fade
  in separately.
- Interruption: any wheel, drag, pinch or keyboard pan stops the flight where it is (MapLibre default). A
  click on the map during the flight stops it and opens the popup.
- No result ("nema rezultata"): the same flight, then "Pogledaj opštinu {X}" starts a new search with the
  curtain.
- Return path: "Promijeni kulturu" / "Promijeni opštinu" on the result scroll up with the Lenis rule. The
  map instance is kept and reused by the next search. The Earth restarts only when the visitor scrolls
  above the Kultura section.
- Reduced: `essential: false` makes MapLibre skip the flight; the map jumps.
- Not animated: summary text, chips (PROCJENA, ANALIZA · 20 m), legend, counts. They are data.
- Budget: the Earth canvas is stopped and `visibility: hidden` while the result section is on screen.

### 7.10 Popup (desktop) and sheet (phone)

Desktop: MapLibre popup anchored at the clicked point. MapLibre writes `transform` on the popup container
every frame, so the motion goes on the inner `.maplibregl-popup-content`, with WAAPI (it is a new node):

| What | Trigger | Property | Duration / easing |
|---|---|---|---|
| Open (origin-aware scale in) | Click on a cell | `opacity` 0 to 1, `scale(0.97)` to 1; `transform-origin` at the tip from the anchor class (`-anchor-bottom` gives `50% 100%`, `-top` gives `50% 0`, `-left` gives `0 50%`, and so on) | `--dur-popup-in`, `--ease-out` |
| Close | "Zatvori", Escape, click outside | `opacity` to 0 | `--dur-popup-out`, `--ease-out`, then remove |
| Another cell clicked while open | | content replaced and popup moved instantly | not animated (many clicks per session) |
| Factor bars, confidence, "Šta satelit ne vidi" | | not animated (data) | |

Phone: the popup is a bottom sheet (the Figma phone frame puts it at the bottom; question 4).

| What | Property | Duration / easing |
|---|---|---|
| Sheet in | `translateY(100%)` to 0 (WAAPI) | `--dur-sheet-in`, `--ease-drawer` |
| Sheet out ("Zatvori", tap on the map above it) | `translateY` to 100% | `--dur-sheet-out`, `--ease-drawer` |
| Swipe down on the handle (simple) | The sheet follows the finger downward only (`translateY`); upward drag is ignored | live |
| Release | Past 30% of the sheet height: close (`--dur-sheet-out`); otherwise back to 0 from where it is (`--dur-sheet-out`, `--ease-drawer`) | |

"Zatvori" is always present; the swipe is a shortcut, not the only way out.
Reduced: popup and sheet appear and leave with `opacity` only (`--dur-popup-out` in and out); the swipe
still works (direct manipulation, not decoration).

### 7.11 Small things on every screen

- Text links (`--sky`): hover colour only, `--dur-hover` `ease`. No movement.
- Focus ring: appears instantly (keyboard users see it at once).
- Top-bar links: Lenis jump (section 4). The top bar does not hide or show on scroll.

## 8. Deliberately NOT animated

| Thing | Why not |
|---|---|
| Clouds on the Earth, cloud drift | Gate 1b: no clouds in hero or zoom |
| Number ticker on counts, scores, hectares | Data being read; a rolling number delays the answer |
| Factor bars growing in the popup | Same: data |
| Map legend, ramp swatches | Same |
| Overlay fade-in on the result map | The answer should be there the moment the map is visible |
| Hover zoom on crop photos, card lifts, magnetic buttons | Generic decoration; the brief bans the dashboard look |
| Parallax on text blocks | The Earth is the only depth layer; drifting text is harder to read |
| A drifting or breathing loop in the curtain | Would suggest progress that is not happening |
| Progress inside a curtain stage | Would not be exact; only finished stages move the ring |
| Idle float or pulse on the satellite, the Earth or buttons | Slow loops are vestibular triggers and add nothing (`apple-design`) |
| Typewriter or per-letter headline reveal | The headline is Vasilije's words; it should read in one look |
| Top bar hide/show on scroll | Wayfinding: it stays put |
| Focus ring, keyboard navigation in lists | Keyboard actions are never animated |
| USKORO options and tile | Not interactive |
| Step text in the curtain | Changes are announced, not performed |
| Page-load spinner or skeleton shimmer | The still poster is the loading state |

## 9. Audit of the existing motion code

`improve-animations` (audit, read-only) over `design/spikes/earth-scroll/src/*` and `style.css`, plus the
curtain in `web/src/`. Ordered by leverage. The spike is throwaway; these are requirements for the
rebuild, not edits to the spike.

| # | Severity | Location | Before | After | Why |
|---|---|---|---|---|---|
| 1 | HIGH | `web/src/main.ts:42` | `wait(1300)` minimum curtain time | No minimum; 400 ms rule and full close (7.8) | The curtain must not invent waiting |
| 2 | HIGH | `design/spikes/earth-scroll/src/satellite.js:23,44-46` | `querySelectorAll(".btn")` + `getBoundingClientRect()` every tick | One cached rectangle of the on-screen primary button (section 6) | Layout read and allocation every frame |
| 3 | HIGH | `earth.js:154-158, 69-70, 235, 237, 268-270` | Cloud mesh, cloud shadow, cloud drift | Removed | Gate 1b; also lets the canvas go idle |
| 4 | HIGH | `earth.js:115`, no listener | No `failIfMajorPerformanceCaveat`, no `webglcontextlost` | Both added; still mode on failure | A software-GL or lost context leaves a frozen or black stage |
| 5 | HIGH | `earth.js:250-260` | Guard on the gap between rendered frames, DPR steps only | One guard on rAF callback-to-callback time over consecutive rendered frames; DPR steps, then still (section 5) | Weak laptops must get the still page; idle gaps must not count |
| 6 | MEDIUM | `style.css:189` | Reduced motion sets every `transition-duration: 0ms !important; animation: none` | Per-component reduced variants that keep short opacity fades | Reduced motion means gentler, not zero |
| 7 | MEDIUM | `main.js:127` | `resize` not debounced; no `ignoreMobileResize` | Debounce 150 ms; `ScrollTrigger.config({ ignoreMobileResize: true })` | Refresh storms on phones when the address bar moves |
| 8 | MEDIUM | `style.css:122` | `.zoom { height: 250vh }` | `200vh`, ranges re-tested (7.2) | The zoom headline stayed about 3 screens |
| 9 | MEDIUM | `main.js:113-114, 119-121` | Scrubbed text and bar with `power2.out` | `ease: "none"` | Scroll maps 1:1; re-test feel |
| 10 | MEDIUM | `web/src/ui/curtain.ts:13` | Reduced motion still slides, with `duration: 1` | Still overlay with a 200 ms opacity fade (7.8) | A 1 ms slide is a hard cut, and still motion |
| 11 | MEDIUM | `web/src/ui/curtain.ts:25` | Right cloud is the left one mirrored (`scaleX(-1)`) | Two different crops | Mirror symmetry looks fake |
| 12 | LOW | `satellite.js:11`, `style.css:166-167` | Frames switched with `background-position` | Sprite strip translated inside an `overflow: hidden` box | Composite instead of paint |
| 13 | LOW | `satellite.js:5`, `style.css:172` | 48 px; fade-out 280 ms | About 24 CSS px snapped by DPR; fade-out 160 ms | Cursor size; exit faster than enter |
| 14 | LOW | `style.css:141-142`, `main.js:38` | Stuck bar: `background-color` transition, `getBoundingClientRect` on every scroll | `opacity` on a band, IntersectionObserver sentinel | Compositor-only, no layout read per scroll |
| 15 | LOW | `web/src/ui/curtain.ts:26,37` | Planet fade with default linear easing | `--dur-ui` `--ease-out` in, `--dur-exit` out | Entrances ease out; exit faster |
| 16 | LOW | `web/src/ui/curtain.ts:30` | Ring jumps between values | Four stage steps, `--dur-ui` `--ease-out`, monotonic | Legible progress without faking it |

Already right in the spike (kept): render on demand; text entrance on fonts-ready instead of waiting for
the textures; 70 ms hero stagger at 600 ms; chips 260 / 160 ms; button label roll 240 ms, arrow 220 ms,
press 0.97; option press 0.98; satellite sleep loop; live-mode failure falls back to still mode; GSAP,
three and Lenis loaded only in live mode. Reduced motion read once at load (`main.js:8`) is kept by
controller ruling.

**Missed opportunities** (`find-animation-opportunities`, read-only; each passed frequency, purpose, speed
and function):

| # | Location | Today | Purpose | Frequency | Proposed motion |
|---|---|---|---|---|---|
| 1 | `web/src/ui/result.ts:123` | `fitBounds(..., { animate: false })`: the map teleports | Spatial consistency | Once per search | Flight 1400 ms `ioStrong`, interruptible (7.9) |
| 2 | Spike `main.js:28` option content | `hidden` swap, content teleports | Preventing a jarring change | Occasional | Crossfade 160 / 240 ms (7.4) |
| 3 | Spike `style.css:152` underline | Pseudo-element per option, jumps | State indication | Occasional | One sliding indicator, 240 ms (7.4) |
| 4 | Curtain | No way out | Feedback / control | Rare | "Odustani" opens the curtain in 300 ms ease-out (7.8) |
| 5 | Phone popup | Not designed as a sheet | Spatial consistency | Occasional | Sheet with "Zatvori" and a simple swipe down (7.10) |

Rejected candidates: number ticker on the result count (data); factor bars growing (data); hover zoom on
crop photos (decoration, template look); parallax on the Kako radi text (hurts reading); a drifting cloud
loop while waiting (implies progress that is not happening); 30 fps idle Earth (saved little and broke the
frame-time guard).

## 10. Beat to skill

| Beat / piece | Skill that governs it |
|---|---|
| Motion thesis, what is focal, what stays still | `impeccable` (animate reference) |
| Tokens, easing and duration choices, stagger | `animate`, `emil-design-eng` |
| Hero Earth spin, descent, render loop, texture tiers, frame-time guard, context loss | `animation-performance` |
| Lenis feel, scrub mapping 1:1, programmatic jumps that yield to input | `apple-design` (direct manipulation, interruptibility) |
| Hero entrance and button roll / press | `emil-design-eng` |
| Zoom chips, scrim, text | `animate` |
| Kako radi tilted panel (3D tilt, scroll-driven animation, crossfade) | `animate`, terms from `animation-vocabulary` |
| Option bar indicator and content swap | `emil-design-eng` (tab indicator, transitions over keyframes) |
| Crop grid stagger, press | `emil-design-eng` |
| Cursor satellite | `apple-design` (starts from the current value, no overshoot) + `animation-performance` (no layout reads per frame, composite only) |
| Cloud curtain | `animation-performance` (compositor while the main thread decodes) + `emil-design-eng` (perceived performance, honesty, cancel ease-out) |
| Result map flight | `apple-design` (spatial consistency, interruptible) |
| Popup and phone sheet | `emil-design-eng` (origin-aware, exit faster) + `apple-design` (direct manipulation on the swipe) |
| Reduced motion everywhere | `apple-design` (section 14, reduced motion) + `animate` (step 7) |
| Effect names in sections 7 and 10 (stagger, crossfade, 3D tilt, origin-aware, scroll-driven) | `animation-vocabulary` |
| Audit of existing code, missed and rejected candidates | `improve-animations`, `find-animation-opportunities` |
| Figma terms (for a later Figma pass) | `figma-use-motion` (read only) |

## 11. Checklist the UI build must pass

- [ ] Only `transform` and `opacity` animate in CSS/WAAPI, except the curtain ring `stroke-dashoffset`.
      Grep finds no `transition: all`, no `scale(0)`, no `ease-in` (other than `ease-in-out`).
- [ ] All curves and durations come from the tokens in section 2 and the two CustomEase names; no other
      cubic-bezier or hand-typed duration in the code.
- [ ] Hover motion is inside `(hover: hover) and (pointer: fine)`.
- [ ] Reduced motion (read at load): every beat shows its fallback from 7.0.
- [ ] Still mode works with WebGL disabled, with `?still`, and after forcing `WEBGL_lose_context`; no text
      stays at opacity 0 in any mode.
- [ ] No clouds on the Earth in hero and zoom; `earth_clouds_4k.jpg` is not loaded by the Earth.
- [ ] Zoom section `200vh`, its ranges and chip thresholds re-tested at 1440 x 900 and 390 x 844; Kako
      radi `250vh` on desktop, not pinned on phone.
- [ ] Tier check: a 1920 x 1080 monitor at DPR 1 gets High; a phone gets Low (Network panel).
- [ ] Frame-time guard: a healthy laptop never steps down while the hero spins; a throttled or weak GPU
      steps the DPR and then switches to still.
- [ ] Satellite: about 24 CSS px snapped by DPR, 85 ms smoothing, never on the primary button label,
      hidden over maps and from the moment an analysis starts, parked on touch and under reduced motion.
      A 5 s recording of mouse movement shows no layout in the satellite tick.
- [ ] Curtain: no curtain when ready within 400 ms; otherwise a full 1000 ms close, never reversed
      mid-close; opens as soon as the close is done and the work is ready; the ring moves only at the four
      stage ends; "Odustani" and Escape open it in 300 ms ease-out; focus and `inert` as in 7.8; no
      `wait(...)` minimum exists.
- [ ] Curtain stays smooth while data decodes (the cloud transforms run on the compositor).
- [ ] Result flight starts from a loaded overview, ends on cached tiles, stops on wheel, drag and pinch;
      reduced motion jumps.
- [ ] Popup grows from its tip; a second click replaces it without re-animating; the phone sheet closes
      with "Zatvori" and with a swipe past 30%.
- [ ] Lenis is off on touch (`syncTouch: false`); a touch cancels a programmatic jump (checked on a real
      phone); maps, lists and the sheet scroll themselves (`data-lenis-prevent`); the curtain stops Lenis.
- [ ] Focus moves to the target heading after every programmatic jump; no pinned section traps focus.
- [ ] Performance budget (section 5) recorded on a normal laptop, a mid-range Android phone and an iPhone,
      including the 1.6 s "Počni" fast-forward; numbers in the build report.
- [ ] Every motion played at 4x slow (DevTools Animations panel) and checked again the next day.

## 12. Questions for Vasilije (motion choices only he can make)

1. **Cloud curtain timing.** Which do you want?
   (a) **Hybrid (default):** if the answer is ready in under 0.4 s, no clouds; otherwise the clouds close
   fully in 1 s and open as soon as the work is done. The progress ring moves only when a real step ends.
   (b) **Strictly real time:** the clouds start closing at once and open the moment the work is done, so
   on a fast connection they may close only halfway.
   (c) **Always theatre:** the clouds always close fully and stay for 1 to 2 s, even when the answer was
   already there.
2. **Satellite size.** About 24 px (the size of a cursor, as the brief says; default) or about 48 px (the
   Earth test, easier to see)?
3. **Satellite after the result.** It disappears when the analysis starts. Should it come back when you
   scroll up above the crop choice (default), or stay gone for the rest of the visit?
4. **Phone popup.** A bottom sheet with "Zatvori" that you can also swipe down (default, matches the Figma
   phone frame), or a full-screen panel with only "Zatvori"?
5. **"Počni" button.** Fly through the whole zoom and Kako radi to Funkcionalnosti in 1.6 s, so the Earth
   plays fast (default), or jump straight there with no scroll?

## 13. Gate 2 round 3 answers (Vasilije, 2026-10-31); these replace the defaults in section 12

1. **Curtain on fast loads:** hybrid (default). No curtain under 0.4 s; otherwise a full close, with the ring filling as real steps finish.
2. **Satellite size:** 24 px (cursor size). The 48 px instance in the Figma frames is a drawing size and is changed to 24 px.
3. **Satellite after the result:** it comes back when the visitor scrolls up, to follow the search around, and disappears again
   when they go down to search; it may reappear later. **On phones there is no satellite at all** (this replaces the round 2
   rule that it travels left to right on touch screens). The phone frames lose their satellite.
4. **Phone popup:** a full-screen panel with "Zatvori" (no swipe-down sheet). Sections 7 and 11 that mention a sheet or a
   swipe past 30% are replaced by: the panel covers the screen, "Zatvori" closes it, focus returns to the clicked area.
5. **"Počni":** fly through the zoom in about 1 s (not 1.6 s). The fast-forward budget in section 5 and the checklist use 1 s.
6. **GEO panel** (new beat): desktop, the glass panel grows from the GEO icon (scale 0.9 to 1 and fade, 180 ms ease-out,
   transform and opacity only, origin bottom-left); phone, the full-screen panel fades in over 160 ms. Reduced motion: no
   movement, instant. Closing with "Zatvori" or Escape returns focus to the icon.

## 14. Ekološka svijest scroll story (Vasilije, 2026-10-31)

Answers: (1) free, continuous scroll, no snap; (2) background traveller = the same Earth as the landing page, which
approaches, becomes the Montenegro outline, then shows the data layer of the current slide (njive, voda, šuma);
(3) phone: same story and same sequence, but lighter ("it doesn't have to be heavily animated on the phone").
Claude's reading of 3: phone keeps the same background sequence with fewer, cheaper effects (opacity and transform
only, no parallax, no blur, shorter distances); if he meant a different thing, change this line.

Rules:
- One scroll-driven timeline for the whole page (progress 0 to 1), scrubbed by scroll position (Lenis already in the
  app). Slides are 100 to 140 vh tall; text sits in front and moves slightly slower than the background.
- Seamless: no hard cuts. Each slide's background state interpolates into the next over the last 30% of the slide
  (Earth zoom to outline, outline to layer, layer to next layer by cross-fade of opacity). Text enters at 15% and
  leaves at 85% of its slide (opacity + 12 px translate).
- Background sequence: 1 Earth near; 2 grid of cells forms on the outline; 3 outline stays, tags appear; 4 cropland
  cells lit; 5 temperature decade bars draw (scaleX, 120 ms stagger); 6 drop line and runoff arrow; 7 Skadar still
  (low and high water cross-fade); 8 tree cover layer; 9 result map crop; 10 Earth returns, still.
- Performance: transform and opacity only; layers pre-rendered as images or one canvas; one active layer in front
  and one in preparation; pause when the tab is hidden. Desktop target 60 fps on a normal laptop.
- Phone: same order; replace the 3D-like Earth zoom with a 2D scale + fade, no satellite, no parallax, shorter
  travel; layers swap by cross-fade.
- Reduced motion: no scrubbing; each slide shows its final state, background swaps by instant cut.
- Progress: a thin line at the bottom fills 1/10 per slide (already in the Figma slides).

### 14a. Amendment (Vasilije, 2026-10-31, later): no Earth on Ekološka svijest

The travelling background object is no longer the Earth. It is a sequence of Montenegro photographs (nature, water,
cities) that cross-fade with scroll, each with a slow push-in (scale 1.00 to 1.06, transform only), with the data
layers (njive, voda, šuma) appearing on top at the right moments. Everything else in section 14 stands (free scroll,
seamless 30% overlap between slides, lighter on phones, reduced motion = instant swap). Other sections (Poslovna
lokacija, Solarni potencijal, Monitoring vode) get their own motion, defined with their previews; see design/archive/brief-v5.md.

## 15. Welcome planet and Ekološka Marcus-style details (Vasilije, 2026-11-01)

Source of the motion language: Ascend (scroll-driven WebGL planet) and Marcus Vane (preloader, letter reveals, marquee, small details).
We take the motion only, not the look. Both live as previews in design/previews (pocetna.html, ekoloska-drvo.html), Lenis smooth scroll.

Pametna poljoprivreda welcome (p = scroll progress 0..1 over three screens):
- Planet stops (x, y, scale): p0 (0, -5.3, 2.15), p.45 (-3.0, .35, 1.0), p1 (3.4, .05, 2.3). Linear interpolation between stops, eased by Lenis.
- Entrance: planet floats up 1.9 s ease-out on load. Spin continues slowly; at p = 1 Montenegro faces the camera and the marker pings.
- GEO orbits on a ring, hidden when behind the planet. Eyes follow the pointer. No GEO on phone.
- Text per screen fades and moves 24 px with the scroll window; buttons are square, no hover animation except a 160 ms colour change.

Ekološka svijest:
- Preloader 0 to 100 % over 2 s, then the sheet wipes up 600 ms ease-in-out. Skipped when prefers-reduced-motion is set.
- Headings reveal letter by letter, 18 ms stagger, 500 ms each, ease-out, once per slide.
- Between slides about 900 leaves cover the screen (window p in [k + .22, k + .78]): arrive, hold, then blow downwind. Leaf colour follows tree health.
- Slide 10 marquee: 40 s per loop, linear, pauses under reduced-motion.
- Scroll cue "Skroluj dalje" fades out after the first scroll.
Reduced motion: replace all of the above by static key states (the Figma frames).

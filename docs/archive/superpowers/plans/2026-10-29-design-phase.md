# GeoSavjet Design Phase Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task (fresh implementer + fresh reviewer per task). Steps use checkbox (`- [ ]`) syntax.

**Goal:** An approved Figma design (desktop + phone), a motion spec and a licence-checked list of libraries and assets for the GeoSavjet one-page flow, before any UI code is written.

**Architecture:** Reference-led and borrowed, not hand-drawn. We copy interaction *technique* from the sites the user likes, never their files: a spinning photoreal Earth behind huge type that zooms as you scroll (user's Webflow page, built on a BYQ Supply template with a Spline scene), and scroll-linked reveals (grabandgo.pt: Lenis + Lottie). Our Earth, clouds and fonts come from licensed third-party sources. The existing working flow (crop, municipality, mode, curtain, result, popup) is then re-skinned in Figma first.

**Tech Stack:** Figma MCP (figma-use, figma-generate-library, figma-generate-design, figma-use-motion). Throwaway spikes only: Vite, three, gsap + ScrollTrigger, lenis. Final app later: Vite + TypeScript + MapLibre (already in `web/`).

**Spec:** `CLAUDE.md` section 1 (design and flow) plus the user's feedback of 2026-10-29, which Task 1 copies verbatim into `design/brief.md`.

## Global Constraints

- Palette: blue, green and black. No grey boxes.
- NO rounded "AI-looking" boxes. Corner radius 0 to 2 px. No card grids with shadows or glow. Buttons and chips like the references: small caps, monospace chips, one bright accent button.
- All user-facing text is Bosnian, Latin script, ijekavica. Chosen fonts must render š č ć ž đ.
- Do not draw the Earth, planet or clouds ourselves. Use third-party licensed assets and libraries. Every asset and library goes into `design/ASSETS.md` with URL, licence, attribution text and the date verified. Anything unlicensed is rejected.
- Do not copy code, art, text, fonts or Spline scenes from the reference sites. The BYQ template belongs to someone else.
- Type scale: at least 1.25x between body and the next heading step (Impeccable flagged a flat hierarchy on the placeholder page).
- Honest labels (stvarni podaci / procjena / demo). Never call a formula "AI". Free tools only. Nothing synced to OneDrive.
- Every UI task runs the `design-taste-frontend` and `impeccable` skills. Every motion task also runs `emil-design-eng` and `animate`. Say which skills were used in the task report.
- No UI code in `web/` before the gate in Task 6. Spikes live in `design/spikes/`, are throwaway and are never imported by `web/`.
- Never delete or overwrite anything without telling Vasilije first.

## Review Focus

- Reduced motion and weak laptops: the hero Earth must fall back to a still image and the page must stay usable.
- Phone width (390 px): headline legible over the Earth, scroll-linked sections do not overflow sideways.
- Bosnian strings: long words and diacritics do not break layouts or fonts.
- Licence record: no asset or library without a written licence line.
- Map colour ramp (blue to green to light) stays readable and colour-blind safe on the new dark background.

---

### Task 1: Design brief

**Files:**
- Create: `design/brief.md`

**Interfaces:**
- Produces sections later tasks read: `## Look rules`, `## Scroll story`, `## Reference takeaways`, `## Libraries and assets shortlist`, `## Vasilije's words (verbatim)`.

- [ ] **Step 1:** Implementer invokes `design-taste-frontend` and `impeccable` (shape), reads `CLAUDE.md` section 1 and this plan's Global Constraints.
- [ ] **Step 2: Write `design/brief.md`.** Look rules: named type sizes (ratio at least 1.25), three colour tokens with usage, button and chip style, radius rule. Scroll story as numbered beats: (1) hero: spinning Earth behind a huge two-tone headline and one animated button; (2) scroll zooms the Earth toward Montenegro; (3) "Kako radi": three beats (kultura, mjesto, rezultat) revealed by scroll; (4) "Funkcionalnosti" as a list with Pametna poljoprivreda active and Solar, Voda, Poslovna lokacija, Ekologija marked "uskoro"; (5) opening a functionality starts the existing flow (crop, municipality, mode, cloud curtain, result). Reference takeaways table: site, what we take (technique), what we do not take.
- [ ] **Step 3:** Run `impeccable` critique on the look rules. Expected: contrast table and type ratios pass.
- [ ] **Step 4:** Fresh reviewer maps each line of "Vasilije's words" to a brief section. Expected: no line unmapped.
- [ ] **Step 5: Gate 1.** Show Vasilije the brief in chat (short summary plus path). Wait for OK or changes.

### Task 2: Spike: Earth, scroll zoom, clouds, licences

**Files:**
- Create: `design/spikes/earth-scroll/` (throwaway Vite project), `design/ASSETS.md`

**Interfaces:**
- Consumes: Task 1 `## Libraries and assets shortlist`.
- Produces: `design/ASSETS.md` (table: asset or library, URL, licence, attribution, verified on) and screenshots in `design/spikes/earth-scroll/shots/`.

- [ ] **Step 1:** Find and verify licences for: Earth day and night-light textures (NASA Visible Earth or similar), an animated cloud source made by someone else, one display font and one monospace font (both with š č ć ž đ), and the GSAP/ScrollTrigger, Lenis and three licences. Record each in `design/ASSETS.md`. Reject anything unclear.
- [ ] **Step 2:** Build the sandbox: three.js Earth with day/night blend and slow spin; Lenis + ScrollTrigger zoom toward lat 42.8, lon 19.3 as the page scrolls; headline fades. `prefers-reduced-motion` shows a still image.
- [ ] **Step 3: Verify.** Use headless Chrome screenshots at scroll 0, 50 and 100 percent. Expected: Earth visible and rotated between shots, zoom visible. Report frame cost honestly (headless software GL is not representative) and the bundle size.
- [ ] **Step 4:** Run `animate`, `animation-performance` and `emil-design-eng` over the sandbox; list findings in the task report.

### Task 3: Figma foundations

**Files:**
- Create: Figma file "GeoSavjet" (link recorded in `design/figma.md`)

**Interfaces:**
- Consumes: Task 1 look rules, Task 2 chosen fonts.
- Produces: Figma variables (colour, type scale, spacing), text styles, components: primary button, chip, link, section header.

- [ ] **Step 1:** Load `figma-use` and `figma-create-new-file`, run `whoami`, create the file. If no Figma team or plan is available, stop and tell Vasilije.
- [ ] **Step 2:** With `figma-generate-library`, create variables and the components above. Corner radius variable is 0 to 2 px.
- [ ] **Step 3: Verify** with `get_variable_defs` and `get_screenshot`. Expected: tokens match the brief; type ratios at least 1.25; contrast of text on every background at least 4.5:1.
- [ ] **Step 4:** Run `impeccable` critique on the screenshot; fix material findings.

### Task 4: Figma screens, desktop and phone

**Files:**
- Modify: the Figma file; record frame links in `design/figma.md`

**Interfaces:**
- Consumes: Task 3 components and variables.
- Produces frames: Hero, Zoom state, Kako radi, Funkcionalnosti, Kultura, Opština, Izbor načina, Oblaci (curtain), Rezultat, Popup. Each at 1440 and 390 px wide.

- [ ] **Step 1:** Using `figma-generate-design`, build each frame from library components only, with real Bosnian text from `web/src/explain/templates.ts` and the prototype in `web/`.
- [ ] **Step 2: Verify** with `get_screenshot` for every frame. Expected: no frame uses a raw hex colour, a rounded card, grey box or emoji.
- [ ] **Step 3:** Run `design-taste-frontend` look-and-fix loop and `impeccable` critique per frame; fix material findings.
- [ ] **Step 4:** Fresh reviewer compares screenshots against the brief and Global Constraints.

### Task 5: Motion spec

**Files:**
- Create: `design/motion.md`; motion set on Figma frames via `figma-use-motion`

**Interfaces:**
- Produces: for each motion (hero spin, scroll zoom, reveal, button hover, curtain, popup) the trigger, duration, easing, what animates (transform and opacity only) and the reduced-motion version.

- [ ] **Step 1:** Write the spec using `emil-design-eng` and `animate` decisions (purpose first, few motions, calm).
- [ ] **Step 2:** Set matching motion in Figma where supported.
- [ ] **Step 3:** Run `review-animations` over the spec. Expected: every motion has a purpose and a reduced-motion fallback.

### Task 6: Gate: Vasilije approves the screens

- [ ] **Step 1:** Give Vasilije the Figma link and a one-line description per frame. Do not start UI code.
- [ ] **Step 2:** Record approved and rejected frames in `design/APPROVED.md`. Rejected frames go back to Task 4.
- [ ] **Step 3:** When all frames are approved, write the next plan (rebuild the UI layer from the designs, then Impeccable audit with `break-ui`).

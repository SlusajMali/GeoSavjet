# Product

<!-- impeccable:product-schema 1 -->

Status: written 2026-10-30 by design Task 3 with the `impeccable` init flow. The init interview did
NOT take place: the owner (Vasilije) was away, and the writing agent had no way to ask him. Every fact
below is taken only from `CLAUDE.md` section 1 (project brief) and `design/brief.md` (Gate 1 answered
by Vasilije on 2026-10-29). Lines marked **Assumption** are inferences, not his words. Vasilije must
review this file and confirm or correct each assumption.

## Platform

web

(Mobile web counts as web. Source: CLAUDE.md section 2, "Vite + plain TypeScript, MapLibre GL JS",
static site in v1; design/brief.md designs for 390 px phones and 1440 px desktops.)

## Users

- Primary: non-technical people in Montenegro who want to know where a crop grows best: farmers,
  landowners and people thinking about planting vinova loza, maslina or fruit trees (jabuka, šljiva,
  kruška, dunja in the north; breskva on the coast). Source: CLAUDE.md section 1 ("For non-technical
  users. Long-term focus is Montenegrin agriculture").
- Second audience (later segment): managers and businesspeople choosing a business location (kafić,
  restoran, apoteka, market, dostavna baza, škola). One audience, one function: "Poslovna lokacija".
  Source: CLAUDE.md section 1 and brief decision 5.
- **Assumption:** most farmers and landowners reach the site on a phone; the brief designs phone and
  desktop with equal care, so neither is secondary.
- **Assumption:** the class-project context (CLAUDE.md: the vector segment is "for a class project")
  means teachers and classmates will also see the site as a showcase.

## Product Purpose

GeoSavjet answers "where" questions for Montenegro with real geographic data, a transparent weighted
model and an explanation that states its confidence and what it cannot see. A human makes the final
decision. Success for the raster segment: a visitor picks a crop and an opština and sees the suitable
areas, the reasons, how sure the estimate is, and what the satellite cannot see, or an honest "nema
rezultata" with the nearest opština that could work. Source: CLAUDE.md section 1.

## Positioning

- Real open data (Copernicus DEM 30 m, ESA WorldCover 10 m, Sentinel-2 NDVI, OSM, WorldPop/GHSL,
  MONSTAT) run through a transparent weighted model whose weights live in one file an agronomist can
  edit, with the limits of the data stated on screen. Source: CLAUDE.md sections 1 and 2.
- It states unsuitability plainly: a place like the canyon (no sun, trapped cold air, inaccessible) is
  reported as "nije pogodno" with its reasons, not softened. Source: Vasilije's canyon words in
  design/brief.md.
- **Assumption:** no comparable free, Bosnian-language, Montenegro-specific suitability tool is known
  to the project; this has not been researched.

## Operating Context

- One long page: hero with the photoreal Earth, scroll story (zoom to Montenegro, Kako radi), an option
  bar of functionalities, then the working flow (kultura, opština, izbor načina, cloud curtain, rezultat
  map with popup). No "Next" buttons. Source: design/brief.md scroll story; CLAUDE.md user flow.
- v1 runs the analysis in the browser on prepared files; a FastAPI + Supabase backend comes later.
  Source: CLAUDE.md section 2.
- Must work on a normal laptop; a weak laptop gets a still Earth and every step still works. Source:
  design/brief.md.

## Capabilities and Constraints

- Active at launch: Pametna poljoprivreda (raster crop suitability) and Ekološka svijest (hint screen,
  text only). "Uskoro": Solarni potencijal, Monitoring kvaliteta vode, Poslovna lokacija. Added part by
  part, each checked with Vasilije first. Source: brief Beat 4 and decisions 4 and 5.
- All user-facing text is Bosnian, Latin script, ijekavica, formal "vi" in prose. The hero headline
  "A đe raste / najbolje?" is Vasilije's deliberate colloquial voice and is never "corrected".
- Honest labels on data: "stvarni podaci", "procjena", "demo". The weighted model is never called
  "AI". Crop weights are "privremene težine, čeka potvrdu agronoma" until an agronomist confirms them.
- Straight-line distance is labelled "vazdušna udaljenost, ne po putu".
- Analysis grid shown to visitors: 20 m ("ANALIZA · 20 m"). Source: design/brief.md.
- No land-owner lookup or buyer/seller matching (Montenegrin personal-data law); at most a plain link
  to the cadastre (Uprava za nekretnine).
- Free tools and free tiers only. No API keys in the frontend.
- Every Earth, satellite, cloud and photo asset is licensed and recorded in `design/ASSETS.md`;
  nothing is shipped without an open licence.
- Undecided: the Ekološka svijest text (drafted later, Vasilije edits it); the later Claude API + RAG
  layer (must quote sources, never invent products or doses).

## Brand Commitments

- Name: GeoSavjet.
- Vasilije's binding words: no rounded "AI boxes", no grey boxes, no neon, glow or emoji, no rounded
  card grids, no template look; a full Earth spinning behind the text with animated buttons, zooming
  as you scroll to the functionalities; a memorable scroll that shows how to use the site. He approves
  every look in Figma before UI code. Source: design/brief.md "Vasilije's words".
- The visual rules themselves (colours, type, shapes) live in `design/brief.md`, not here.

## Evidence on Hand

- Data layers built 2026-10-29: terrain, landcover, NDVI 2025 and 2026, climate (CLAUDE.md section 4).
- Licensed imagery, models, fonts and libraries: `design/ASSETS.md`.
- Earth and scroll spike with screenshots: `design/spikes/earth-scroll/` (`shots/`).
- None exist, and none may be invented: testimonials, user counts, agronomist endorsement (weights are
  still unconfirmed), accuracy benchmarks, partner logos.

## Product Principles

1. Honest before impressive: confidence, limits and "what the satellite cannot see" are part of every
   answer; unsuitable is said plainly.
2. A human decides: the site advises with reasons, it never decides for the visitor.
3. Show how it works: the scroll story teaches the method before the visitor uses it.
4. Grow part by part: new functions arrive one at a time, labelled "uskoro" until Vasilije approves
   them.
5. **Assumption:** plain Bosnian for non-specialists; technical terms (NDVI, DEM) appear only as data
   source labels, not as explanations.

## Accessibility & Inclusion

- Text contrast at least 4.5:1 (WCAG 2 AA) on every background; computed in design/brief.md.
- Map ramp readable without colour (lightness rises at every step; "nije pogodno" also hatched);
  colour-blind safe (CLAUDE.md).
- Reduced-motion version of every beat; keyboard reachable; 44 px touch targets; nothing overflows
  sideways at 390 px. Source: design/brief.md.
- **Assumption:** WCAG 2.2 AA is the target standard; the project has not named one.

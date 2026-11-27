# Product

<!-- impeccable:product-schema 1 -->

## Platform

Web, including mobile web. Static site in v1 (Vite, TypeScript, MapLibre GL JS). Designed for 390 px phones and 1440 px desktops.

## Users

- **Primary:** non-technical people in Montenegro who want to know where a crop grows best: farmers, landowners, and people planting vinova loza, maslina or fruit trees (jabuka, šljiva, kruška, dunja in the north; breskva on the coast).
- **Later:** managers and businesspeople choosing a business location ("Poslovna lokacija": kafić, restoran, apoteka, market, dostavna baza, škola).

## Purpose

GeoSavjet answers "where" questions for Montenegro with real geographic data, a transparent weighted model, and an explanation of its confidence and limits. A human makes the final decision.

A visitor picks a crop and a municipality, then sees the suitable areas, the reasons, how sure the estimate is, and what the satellite cannot see. If nothing fits, the site says so and names the nearest municipality that could work.

## Positioning

- Open data (Copernicus DEM 30 m, ESA WorldCover 10 m, Sentinel-2 NDVI, OpenStreetMap, WorldPop/GHSL, MONSTAT) run through a weighted model. Weights live in one file an agronomist can edit.
- Unsuitable places are reported as "nije pogodno", with reasons. A canyon with no sun, trapped cold air and no access is not softened.

## Operating context

- One long page: hero, scroll story (zoom to Montenegro, "Kako radi"), option bar, then the flow. No "Next" buttons.
- Analysis runs in the browser on prepared files. A FastAPI and Supabase backend follows later.
- Must work on a normal laptop. On a weak one, the Earth stays still and every step still works.

## Capabilities and constraints

- Live: Pametna poljoprivreda (with Moja parcela), Poslovna lokacija, Solarni potencijal, Monitoring kvaliteta vode, Ekološka svijest.
- User-facing text is Bosnian, Latin script, ijekavica, formal "vi". Montenegrin words, never Croatian ("vazduh", not "zrak"). The hero headline "A đe raste / najbolje?" is a deliberate colloquial choice; do not correct it.
- Data is labelled "stvarni podaci", "procjena" or "demo". Each panel has one "Kako znamo" link for sources, confidence and limits. The model is never called "AI".
- Crop weights stay "privremene težine, čeka potvrdu agronoma" until an agronomist confirms them.
- Straight-line distance is labelled "vazdušna udaljenost, ne po putu".
- Analysis grid: 20 m ("ANALIZA · 20 m").
- No land-owner lookup or buyer/seller matching (Montenegrin personal-data law). A plain link to the cadastre (Uprava za nekretnine) is allowed.
- Free tools and free tiers only. No API keys in the frontend.
- Every asset (imagery, models, fonts, libraries) is licensed and listed in `design/ASSETS.md`.
- The GEO assistant must quote sources and never invent products or doses.

## Brand

- Name: GeoSavjet.
- A full Earth behind the text, zooming as you scroll. The scroll teaches the method.
- Avoid: rounded "AI boxes", grey boxes, neon, glow, emoji, rounded card grids, template look.
- Colour, type and shape rules live in `design/brief.md`. The owner approves each look before UI code.

## Evidence on hand

- Data layers: terrain, landcover, NDVI 2025 and 2026, climate.
- Licensed assets: `design/ASSETS.md`. Earth and scroll spike screenshots: `design/spikes/earth-scroll/shots/`.
- Not available, and not to be invented: testimonials, user counts, agronomist endorsement, accuracy benchmarks, partner logos.

## Principles

1. **Honest before impressive.** Confidence, limits and "what the satellite cannot see" appear in every answer. Unsuitable is said plainly.
2. **A human decides.** The site advises with reasons and never decides for the visitor.
3. **Show how it works.** The scroll story teaches the method before the visitor uses it.
4. **Grow part by part.** New functions stay "uskoro" until approved.
5. **Plain Bosnian.** Technical terms (NDVI, DEM) appear only as data source labels.

## Accessibility

- Text contrast at least 4.5:1 on every background (WCAG 2 AA), computed in `design/brief.md`.
- Map colour ramp readable without colour: lightness rises at each step, and "nije pogodno" is also hatched. Colour-blind safe.
- Reduced-motion version of every beat. Keyboard reachable. 44 px touch targets. No sideways overflow at 390 px.

## Open questions

- Most users reach the site on a phone. Not confirmed.
- The site doubles as a class-project showcase. Not confirmed.
- No comparable free, Bosnian-language, Montenegro-specific suitability tool is known. Not researched.
- WCAG 2.2 AA is the target. Not yet named by the owner.

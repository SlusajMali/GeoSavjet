# GeoSavjet: segments and order

Status: agreed with the user on 2026-10-29. Details of each segment get their own design document.

## Why these segments
GeoSavjet is also a class project on smart-city / sustainability themes (list given by the user:
carbon footprint, smart waste, energy optimisation, air and water monitoring, sustainable mobility,
ecological awareness and education, smart agriculture). We build only what real, open data can
support honestly.

## Segments
1. **Pametna poljoprivreda (raster, first).** Crop suitability, crop-first and ground-first.
   Design: `docs/superpowers/specs/2026-10-29-crop-suitability-design.md`. Plan: `docs/archive/superpowers/plans/2026-10-29-crop-suitability.md`.
2. **Solarni potencijal (second).** Which ground gets the most sun, from slope and sun direction
   we already have. Separate part of the web app, not inside the farmer flow. Decided by the user
   (2026-10-29): a map of the whole country with a "dobra / srednja / slaba izloženost" rating per
   area; a click shows the number and the reason (slope and direction); an area finder lists the
   best spots. Not roof-level. Honest limits: it ignores shadows from nearby mountains and clouds,
   so it is "procjena izloženosti suncu", not kilowatt-hours. A throwaway test on Podgorica gave
   a south slope of 30 deg = 1.23x flat ground, east = 0.91, north = 0.53.
3. **Monitoring kvaliteta vode (third).** Satellite indicators for lakes and rivers (surface
   water extent, turbidity). Lives inside the farmer part of the app. Always labelled
   "indikator sa satelita, nije zvanično mjerenje".
4. **Poslovna lokacija (vector, class segment).** Business location with OSM and population data
   (kafić, restoran, apoteka, market, dostavna baza, škola).
5. **Ekološka svijest i edukacija (runs through everything).** A separate analysis part of the app
   that reads both raster and vector layers and explains, in plain Bosnian, what can be seen in the
   data and why (for example why forest is not cleared for orchards, why south slopes are warmer).
   Short "zašto" explainers also appear in every result popup.

## Left out (no usable open data)
Carbon footprint, waste management, sustainable mobility. Air quality (satellite nitrogen
dioxide, about 5 km resolution) is possible later but not planned.

## Rules that apply to every segment
Every number is labelled stvarni podaci, procjena or demo. No formula is called AI. Every result
says what the data cannot see. Weights and ranges live in config files.

# Design previews (static HTML, design only, not app code)

Fixed 1440 x 900 pages that show how each section world looks and moves. Open the `.html` files in a browser.
`ekoloska.html` scrolls (the slide transitions are real); add `?at=5` to jump to slide 6.

- `*.src.html` are the sources. `python build_previews.py` inlines the GEO satellite (`../geo-character/geo-sat.svg`) and writes `*.html`.
- `python build_images.py` builds the toned photos in `img/` from `C:\geosavjet-data\raw\photos-web` (credits: `../photo-credits-web.md`). `img/` and `shots/` are not in Git.
- `./render.sh page [w h] [query] [outname]` saves a screenshot to `shots/` with headless Edge.
- Map image comes from `C:\geosavjet-data\raw\poslovna-map\render_dark.py` (real OSM data, dark blue variant).

## Emil Kowalski pass (emil-design-eng), 2026-10-31
- One easing for everything that enters or presses: `cubic-bezier(.23,1,.32,1)`. Press = `scale(.97)` in 140 ms. Entrances 600 ms with 30 to 80 ms stagger.
- Entrance uses `backwards` fill, so `:active` press feedback is not blocked by a finished animation.
- Hover styles only for real pointers (`@media (hover:hover) and (pointer:fine)`); keyboard focus shows the same friendly GEO state.
- Nav items: opacity only, 100 ms. Voda chart read-out under the pointer has no animation (used often).
- Ekološka: text inside a slide staggers in (70 ms steps); outgoing panels blur up to 3 px while crossfading; reduced motion drops push-in, rise and blur.
- GEO: wings 280 ms, dish wiggle 450 ms, press 120 ms, mouth swap 120 ms; the idle float no longer changes speed on hover (that made it jump).

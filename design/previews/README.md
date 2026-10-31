# Design previews (static HTML, design only, not app code)

Fixed 1440 x 900 pages that show how each section world looks and moves. Open the `.html` files in a browser.
`ekoloska.html` scrolls (the slide transitions are real); add `?at=5` to jump to slide 6.

- `*.src.html` are the sources. `python build_previews.py` inlines the GEO satellite (`../geo-character/geo-sat.svg`) and writes `*.html`.
- `python build_images.py` builds the toned photos in `img/` from `C:\geosavjet-data\raw\photos-web` (credits: `../photo-credits-web.md`). `img/` and `shots/` are not in Git.
- `./render.sh page [w h] [query] [outname]` saves a screenshot to `shots/` with headless Edge.
- Map image comes from `C:\geosavjet-data\raw\poslovna-map\render_dark.py` (real OSM data, dark blue variant).

"""Regional detail patches (Europe, Mediterranean, N Africa) for the landing planet.
Sources: NASA Blue Marble Next Generation (21600x10800) and Black Marble 2016 (13500x6750), full-globe plate carree.
Output: web/public/tex/earth_day_eu.webp, earth_night_eu.webp. Bounds must match PATCH in web/src/site/planet.ts."""
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
SRC = "C:/geosavjet-data/design-assets/nasa/"
OUT = "web/public/tex/"
LON0, LON1, LAT0, LAT1 = -12, 42, 28, 58

def crop(name, w, h, out, q):
    im = Image.open(SRC + name).convert("RGB")
    assert im.size == (w, h)
    x0, x1 = (LON0 + 180) / 360 * w, (LON1 + 180) / 360 * w
    y0, y1 = (90 - LAT1) / 180 * h, (90 - LAT0) / 180 * h
    c = im.crop((round(x0), round(y0), round(x1), round(y1)))
    c.save(OUT + out, "WEBP", quality=q, method=6)
    print(out, c.size)

crop("world.topo.bathy.200407.3x21600x10800.jpg", 21600, 10800, "earth_day_eu.webp", 78)
crop("BlackMarble_2016_3km.jpg", 13500, 6750, "earth_night_eu.webp", 80)

# Builds toned design-preview images from the Wikimedia photos in C:\geosavjet-data\raw\photos-web (credits in design/photo-credits-web.md).
import numpy as np
from PIL import Image, ImageOps
P = 'C:/geosavjet-data/raw/photos-web/'
OUT = 'img/'

def tone(a, stops):
    out = np.zeros(a.shape + (3,), np.float32)
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]; t1, c1 = stops[i + 1]
        m = (a >= t0) & (a <= t1); k = ((a - t0) / (t1 - t0))[m][:, None]
        out[m] = np.array(c0) * (1 - k) + np.array(c1) * k
    return Image.fromarray(out.astype(np.uint8))

def gray(path, w, gamma=1.0, cutoff=0.5):
    im = Image.open(path).convert('L')
    h = int(im.height * w / im.width)
    g = ImageOps.autocontrast(im.resize((w, h), Image.LANCZOS), cutoff=cutoff)
    a = (np.asarray(g).astype(np.float32) / 255) ** gamma
    return a

# Solarni: plum / burgundy / rose / blush (palette 1), sky extended above the photo with a soft photo edge
W, H = 2880, 1800
a = gray(P + 'solar/solar_04_sinjajevina-plateau.jpg', W)
img = tone(a, [(0, (34, 18, 30)), (.35, (97, 61, 87)), (.65, (181, 133, 133)), (.85, (231, 186, 181)), (1, (240, 220, 214))])
th = img.height
sky = tuple(int(v) for v in np.asarray(img)[:8].reshape(-1, 3).mean(0))
canvas = Image.new('RGB', (W, H), sky)
mask = np.ones((th, W), np.float32)
fade = 260
mask[:fade] = np.linspace(0, 1, fade)[:, None]
canvas.paste(img, (0, H - th + 150), Image.fromarray((mask * 255).astype(np.uint8)))
canvas.save(OUT + 'solar_hero.jpg', quality=84)
print('solar', sky, th)

# Voda: near-black, deep teal, teal, light aqua (palette 2), dark and moody
a = gray(P + 'water/water_04_piva-lake.jpg', 2400, gamma=1.5)
tone(a, [(0, (5, 15, 16)), (.4, (14, 44, 48)), (.7, (69, 138, 143)), (1, (160, 232, 232))]).save(OUT + 'voda_hero.jpg', quality=84)

# Poslovna: deep blue to pale sky
for name, src, w in (('pg_dusk', 'business/business_05_podgorica-street-dusk.jpg', 1800), ('kotor_dusk', 'business/business_03_kotor-dusk.jpg', 1400)):
    a = gray(P + src, w, gamma=0.7)
    tone(a, [(0, (8, 22, 66)), (.5, (40, 78, 160)), (1, (220, 233, 255))]).save(OUT + name + '.jpg', quality=84)

# Map
Image.open('C:/geosavjet-data/raw/poslovna-map/podgorica_dark.png').convert('RGB').resize((1600, 1197), Image.LANCZOS).save(OUT + 'map_dark.jpg', quality=86)

# Ekoloska: natural colour, resized
for name, src in (('eko_durmitor', 'ecology/ecology_01_durmitor-meadow.jpg'), ('eko_prokletije', 'ecology/ecology_03_prokletije-peaks.jpg'),
                  ('eko_biogradska', 'ecology/ecology_04_biogradska-forest.jpg'), ('eko_pond', 'ecology/ecology_05_durmitor-pond-meadow.jpg'),
                  ('eko_sedlo', 'ecology/ecology_02_sedlo-valley.jpg'), ('eko_skadar', 'water/water_01_skadar-meander.jpg'), ('eko_bobotov', 'ecology/ecology_06_bobotov-kuk-folds.jpg')):
    im = Image.open(P + src).convert('RGB'); im.thumbnail((2200, 2200)); im.save(OUT + name + '.jpg', quality=82)
print('done')

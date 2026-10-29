"""Which regional centre of the Ministry's advisory service is closest to each municipality.

No phone numbers or names are stored: the ones found online were old and contradicted
each other. The app shows the centre's town and a link to the official contact page.
"""
import math

from pyproj import Transformer

from geosavjet import layers

# regional centres of the plant-production advisory service (lon, lat of the town)
CENTRES = {
    "Berane": (19.87, 42.84), "Bijelo Polje": (19.75, 43.04), "Pljevlja": (19.36, 43.36),
    "Nikšić": (18.94, 42.77), "Cetinje": (18.92, 42.39), "Podgorica": (19.26, 42.44),
    "Bar": (19.10, 42.09), "Herceg Novi": (18.53, 42.45),
}
CONTACT_URL = "https://www.gov.me/clanak/222904--kontakt-telefoni-za-informisanje-poljoprivrednih-proizvodaca"
NOTE = "Najbliži regionalni centar po vazdušnoj udaljenosti, provjerite aktuelne kontakte."


def build_advisory() -> dict:
    to_utm = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True)
    centres = {name: to_utm.transform(*lonlat) for name, lonlat in CENTRES.items()}
    gdf = layers._borders()
    out = {}
    for row in gdf.itertuples():
        c = row.geometry.centroid
        nearest = min(centres, key=lambda n: math.hypot(centres[n][0] - c.x, centres[n][1] - c.y))
        out[row.slug] = {"name": row.shapeName.replace(" Municipality", ""), "centre": nearest}
    return {"note": NOTE, "contact_url": CONTACT_URL, "municipalities": out}

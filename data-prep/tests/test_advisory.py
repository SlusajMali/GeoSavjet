import json
import re

from geosavjet.advisory import CENTRES, build_advisory


def test_every_municipality_has_centre_and_no_phone_numbers():
    data = build_advisory()
    assert len(data["municipalities"]) == 25  # OSM borders since 2026-11-10, with Tuzi and Zeta
    assert all(m["centre"] in CENTRES for m in data["municipalities"].values())
    text = json.dumps({k: v for k, v in data.items() if k != "contact_url"}, ensure_ascii=False)
    assert not re.search(r"\d{5,}", text) and "+382" not in text


def test_known_assignments_and_url():
    data = build_advisory()
    assert data["municipalities"]["bar"]["centre"] == "Bar"
    assert data["municipalities"]["pljevlja"]["centre"] == "Pljevlja"
    assert data["municipalities"]["kotor"]["centre"] == "Herceg Novi"
    assert data["contact_url"].startswith("https://www.gov.me/")
    assert "provjerite aktuelne kontakte" in data["note"]

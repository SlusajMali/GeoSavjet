"""The canyon report (scripts/08_report_canyons.py) describes the owner rules from the config, not from fixed text."""
import copy
import importlib.util
from pathlib import Path

from geosavjet.config import load_config

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "08_report_canyons.py"


def _load_script():
    spec = importlib.util.spec_from_file_location("report_canyons", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_report_describes_the_overview_rule_and_the_reservoir_banks():
    mod = _load_script()
    c = load_config()["canyon"]
    text = mod.owner_rules_text(c)
    assert "13 of its 25" in text and "100 m" in text
    assert "Piva" in text and "100 m of the water" in text
    assert "does not use the mask yet" not in text


def test_report_reservoir_text_follows_the_config():
    mod = _load_script()
    c = copy.deepcopy(load_config()["canyon"])
    c["reservoirs"][0].update(name="Krupac", buffer_m=250)
    text = mod.owner_rules_text(c)
    assert "Krupac" in text and "250 m of the water" in text and "Piva" not in text
    c["reservoirs"] = []
    assert "reservoir" not in mod.owner_rules_text(c).lower()


def test_report_has_no_stale_overview_note():
    src = SCRIPT.read_text(encoding="utf-8")
    assert "does not use the mask yet" not in src

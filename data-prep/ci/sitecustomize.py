"""CI only. Python imports this file at start-up when data-prep/ci is on PYTHONPATH.

The export scripts call ee.Initialize(project=...) with the credentials of a logged-in person. On a GitHub runner nobody is logged in,
so when GEE_KEY_FILE points at a service-account JSON this wraps ee.Initialize to use that key instead. The scripts stay unchanged.
The key file is written by the workflow from the repository secret GEE_SERVICE_ACCOUNT and is never committed.
"""
import os

_key = os.environ.get("GEE_KEY_FILE")
if _key and os.path.exists(_key):
    import json

    import ee

    _email = json.load(open(_key, encoding="utf-8"))["client_email"]
    _orig = ee.Initialize

    def _init(*args, **kwargs):
        kwargs["credentials"] = ee.ServiceAccountCredentials(_email, _key)
        return _orig(*args, **kwargs)

    ee.Initialize = _init

# Cloudflare Pages Functions

`pvgis/[[path]].ts` serves `/pvgis/<endpoint>` in production, because PVGIS sends no CORS header and the browser cannot call it directly.
In dev and `vite preview` the same path is handled by the proxy in `vite.config.ts`, so `src/site/solarni/api.ts` always calls `/pvgis/...`.

- Allowed endpoints: `PVcalc`, `seriescalc`, `MRcalc`. Anything else gives 404.
- Query string limit: 600 characters (414 above that).
- Edge cache: 24 hours for successful answers (Cloudflare Cache API).
- CORS: same origin only. Other origins get 403.
- Needs no secret and no key. Deployed automatically with the site when the Pages project builds `web/` (output `dist`, functions folder `functions`).
- Untested outside Cloudflare: check it once after the first deploy with `/pvgis/PVcalc?lat=42.44&lon=19.26&peakpower=1&loss=14&angle=35&aspect=0&outputformat=json`.

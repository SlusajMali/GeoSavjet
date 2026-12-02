import { defineConfig } from "vite";
import { resolve } from "node:path";
import { devFunctions } from "./scripts/dev-functions.ts";
import { bootHtml } from "./scripts/boot-html.ts";
import { dataVersion } from "./scripts/data-version.ts";
import { pwa } from "./scripts/pwa.ts";

const page = (n: string) => resolve(import.meta.dirname, n);

export default defineConfig(({ command }) => {
  const dv = dataVersion(resolve(import.meta.dirname, "public/data"), command === "build");
  return {
  // hash of public/data, appended as ?v= to every /data/ fetch (see src/data/fetchData.ts and public/_headers)
  define: { __DATA_VERSION__: JSON.stringify(dv) },
  // /geo, /hidro and /kupalista run locally too (Cloudflare Pages Functions in production), secrets from web/.dev.vars
  // pwa: manifest link, worker registration and dist/sw.js (see scripts/pwa.ts)
  plugins: [bootHtml(), pwa(dv), devFunctions()],
  // racun.html imports the crop weights straight from data-prep/config/crops.json, so dev may serve that one file
  // PVGIS sends no CORS header, so dev and preview forward /pvgis to it (production needs a small proxy, see design/site-brief.md round 2b)
  server: { port: 5173, host: "127.0.0.1", fs: { allow: [".", "../data-prep/config/crops.json"] }, proxy: { "/pvgis": { target: "https://re.jrc.ec.europa.eu", changeOrigin: true, rewrite: (p) => p.replace(/^\/pvgis/, "/api/v5_2") } } },
  preview: { proxy: { "/pvgis": { target: "https://re.jrc.ec.europa.eu", changeOrigin: true, rewrite: (p) => p.replace(/^\/pvgis/, "/api/v5_2") } } },
  build: {
    rollupOptions: {
      input: {
        index: page("index.html"),
        poljoprivreda: page("poljoprivreda.html"),
        obavjestenja: page("obavjestenja.html"),
        poslovna: page("poslovna.html"),
        solarni: page("solarni.html"),
        voda: page("voda.html"),
        ekoloska: page("ekoloska.html"),
        notfound: page("404.html"),
        privatnost: page("privatnost.html"),
        uslovi: page("uslovi.html"),
        faq: page("faq.html"),
        racun: page("racun.html"),
      },
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
  };
});

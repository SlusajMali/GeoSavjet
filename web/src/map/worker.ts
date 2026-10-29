import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

// MapLibre 6 finds its worker next to its own file, which breaks once Vite bundles it.
// Tell it exactly where the worker is.
setWorkerUrl(workerUrl);

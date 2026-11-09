// Small, import-anywhere door to the GEO panel. The panel code (geo-chat.ts) loads lazily, after the page is idle, so it
// never slows the first paint. Pages may tell GEO what the visitor is looking at (setGeoContext) or open it with a
// question already typed (openGeo), for example from their own GEO teaser button.
import type { GeoContext, GeoSection } from "../agent/geo";
import type { GeoChat, GeoChatOptions } from "./geo-chat";

let chat: Promise<GeoChat> | null = null;
let context: () => GeoContext | undefined = () => undefined;
let options: GeoChatOptions | null = null;

function load(): Promise<GeoChat> {
  if (!options) return Promise.reject(new Error("GEO panel is not set up on this page"));
  chat ??= import("./geo-chat").then((m) => m.mountGeoChat({ ...options!, getContext: () => context() }));
  return chat;
}

/** Called by shell.ts once per page. The launcher appears when the browser is idle (or after 1.5 s at the latest). */
export function setupGeo(opts: Omit<GeoChatOptions, "getContext"> & { section: GeoSection }): void {
  if (options) return;
  options = opts;
  // screenshot hooks: ?geo=otvoren opens the panel; in dev ?geo=demo also fills it with worst-case conversations (break-ui)
  const hook = new URLSearchParams(location.search).get("geo");
  const go = () =>
    void (hook === "demo" && import.meta.env.DEV ? import("./geo-chat-demo").then((m) => m.seedDemo()) : Promise.resolve())
      .then(load)
      .then((c) => { if (hook === "otvoren" || hook === "demo") c.open(); })
      .catch((e) => console.error(e));
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(go, { timeout: 1500 });
  else setTimeout(go, 600);
}

export function setGeoContext(fn: () => GeoContext | undefined): void {
  context = fn;
}

export function openGeo(question?: string): void {
  void load().then((c) => c.open(question)).catch((e) => console.error(e));
}

export function closeGeo(): void {
  void chat?.then((c) => c.close());
}

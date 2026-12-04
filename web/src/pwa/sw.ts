// Service worker, built by scripts/pwa.ts into dist/sw.js (no extra package).
// - HTML pages: network first, the last good copy when offline, public/offline.html when there is none.
// - /assets (hashed file names): cache first, kept across versions so a page that is still open finds its chunks.
// - /data with ?v=<hash> (src/data/fetchData.ts): cache first, only the current hash survives an update.
// - Other same-origin files (img, tex, icons): stale while revalidate.
// - Never cached, not even touched: /mail, /geo, /pvgis, /hidro, /kupalista (live answers, 5 MiB index files, mail tokens)
//   and every other origin (tiles, weather, geocoding).
// Update flow: a new worker takes over at once (skipWaiting + claim) and HTML is fetched from the network first, so no stale page.
export {}; // a module, so its names stay out of the global scope
declare const __SW_VERSION__: string;
declare const __DATA_VERSION__: string;

interface Ev extends Event { waitUntil(p: Promise<unknown>): void }
interface FetchEv extends Ev { request: Request; respondWith(r: Promise<Response> | Response): void }
interface Scope {
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: string, fn: (e: never) => void): void;
}
const sw = self as unknown as Scope;

const PAGES = `gs-pages-${__SW_VERSION__}`;
const ASSETS = "gs-assets";
const DATA = "gs-data";
const SHELL = ["/offline.html", "/favicon.svg", "/icon-192.png"];
const NEVER = ["/mail", "/geo", "/pvgis", "/hidro", "/kupalista"];
const MAX_ASSETS = 300;
const MAX_DATA = 80;

const never = (path: string) => NEVER.some((p) => path === p || path.startsWith(`${p}/`));

async function trim(name: string, max: number) {
  const c = await caches.open(name);
  const keys = await c.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => c.delete(k)));
}

async function put(name: string, req: Request, res: Response, max?: number) {
  if (res.status !== 200) return;
  const c = await caches.open(name);
  await c.put(req, res.clone());
  if (max) await trim(name, max);
}

async function networkFirstPage(req: Request): Promise<Response> {
  try {
    const res = await fetch(req);
    await put(PAGES, req, res);
    return res;
  } catch {
    // the same page with another query (?korak=...) is still the same document
    return (await caches.match(req, { ignoreSearch: true })) ?? (await caches.match("/offline.html")) ?? new Response("Nema veze sa internetom.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}

async function cacheFirst(name: string, req: Request, max: number): Promise<Response> {
  const hit = await (await caches.open(name)).match(req);
  if (hit) return hit;
  const res = await fetch(req);
  await put(name, req, res, max);
  return res;
}

async function staleWhileRevalidate(req: Request): Promise<Response> {
  const hit = await (await caches.open(PAGES)).match(req);
  const fresh = fetch(req).then(async (res) => { await put(PAGES, req, res); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

sw.addEventListener("install", (e: Ev) => {
  e.waitUntil((async () => {
    const c = await caches.open(PAGES);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
    await sw.skipWaiting();
  })());
});

sw.addEventListener("activate", (e: Ev) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("gs-pages-") && k !== PAGES) await caches.delete(k);
    const data = await caches.open(DATA);
    for (const r of await data.keys()) if (new URL(r.url).searchParams.get("v") !== __DATA_VERSION__) await data.delete(r);
    await sw.clients.claim();
  })());
});

sw.addEventListener("fetch", (e: FetchEv) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== sw.location.origin || never(url.pathname)) return;
  if (req.mode === "navigate") return e.respondWith(networkFirstPage(req));
  if (url.pathname.startsWith("/assets/")) return e.respondWith(cacheFirst(ASSETS, req, MAX_ASSETS));
  if (url.pathname.startsWith("/data/")) {
    // a file linked by hand without ?v= can change under the same name: left to the network
    if (url.searchParams.get("v") === __DATA_VERSION__) return e.respondWith(cacheFirst(DATA, req, MAX_DATA));
    return;
  }
  if (url.pathname === "/sw.js" || url.pathname === "/manifest.webmanifest") return;
  e.respondWith(staleWhileRevalidate(req));
});

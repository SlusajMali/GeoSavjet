// Vite plugin: serves the Cloudflare Pages Functions (/geo, /hidro, /kupalista) inside `npm run dev` and `vite preview`,
// so GEO and the live water data work locally the same way they do on Cloudflare. Secrets come from web/.dev.vars
// (git-ignored, the same file wrangler reads). Only for local use: production runs the real files in web/functions.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer, PreviewServer } from "vite";

type Handler = (req: Request) => Promise<Response>;

function readDevVars(root: string): Record<string, string> {
  const file = resolve(root, ".dev.vars");
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

async function toRequest(req: IncomingMessage, res: ServerResponse, origin: string): Promise<Request> {
  const chunks: Buffer[] = [];
  if (req.method !== "GET" && req.method !== "HEAD") for await (const c of req) chunks.push(c as Buffer);
  const ctl = new AbortController();
  res.on("close", () => ctl.abort()); // the browser left: stop the upstream call
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  // the browser's Origin is http://127.0.0.1:<port>; the handlers compare it with the request URL, so build the URL from it
  return new Request(new URL(req.url ?? "/", origin), {
    method: req.method,
    headers,
    signal: ctl.signal,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  });
}

async function send(res: ServerResponse, r: Response): Promise<void> {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => res.setHeader(k, v));
  if (!r.body) return void res.end();
  const reader = r.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

export function devFunctions(): Plugin {
  const routes = async (load: (id: string) => Promise<Record<string, unknown>>, root: string): Promise<Record<string, Handler>> => {
    const env = readDevVars(root);
    const geo = (await load("/src/agent/server/handler.ts")) as typeof import("../src/agent/server/handler");
    const water = (await load("/src/analysis/waterproxy.ts")) as typeof import("../src/analysis/waterproxy");
    const deps = { fetch: (i: RequestInfo | URL, init?: RequestInit) => fetch(i, init), cache: null, waitUntil: (p: Promise<unknown>) => void p.catch(() => undefined) };
    const sub = (req: Request, base: string) => new URL(req.url).pathname.slice(base.length).replace(/^\/+|\/+$/g, "");
    return {
      "/geo": (req) => geo.handleGeo(req, env),
      "/hidro": (req) => water.handleHidro(req, sub(req, "/hidro"), deps),
      "/kupalista": (req) => water.handleKupalista(req, sub(req, "/kupalista"), deps),
    };
  };

  const attach = (server: ViteDevServer | PreviewServer, load: (id: string) => Promise<Record<string, unknown>>) => {
    let table: Promise<Record<string, Handler>> | null = null;
    server.middlewares.use(async (req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      // static index files under /geo (index.bin, vectors.bin) stay with Vite's static server
      if (/^\/geo\/[^/]+\.bin$/.test(path)) return next();
      const base = ["/geo", "/hidro", "/kupalista"].find((b) => path === b || path.startsWith(b + "/"));
      if (!base) return next();
      try {
        table ??= routes(load, server.config.root);
        const host = req.headers.host ?? "127.0.0.1";
        await send(res, await (await table)[base](await toRequest(req, res, `http://${host}`)));
      } catch (e) {
        table = null;
        if (res.headersSent) { res.destroy(); return; }
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ error: String(e) }));
      }
    });
  };

  return {
    name: "geosavjet-dev-functions",
    configureServer(server) {
      attach(server, (id) => server.ssrLoadModule(id));
    },
    async configurePreviewServer(server) {
      // preview has no module loader: start a tiny Vite SSR loader just for the handler modules
      const { createServer } = await import("vite");
      const loader = await createServer({ root: server.config.root, configFile: false, server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
      attach(server, (id) => loader.ssrLoadModule(id));
    },
  };
}

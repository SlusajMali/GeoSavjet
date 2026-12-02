// Vite plugin for the installable app. Links public/manifest.webmanifest and loads src/pwa/register.ts in the head of every
// page (so no .html file has to list them), and in a build compiles src/pwa/sw.ts to dist/sw.js with vite itself.
import { resolve } from "node:path";
import { build, type Plugin } from "vite";

export function pwa(dataVersion: string): Plugin {
  let root = process.cwd();
  let outDir = "dist";
  let isBuild = false;
  return {
    name: "geosavjet-pwa",
    configResolved(c) {
      root = c.root;
      outDir = resolve(c.root, c.build.outDir);
      isBuild = c.command === "build";
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (html.includes('rel="manifest"')) return html;
        return {
          html,
          tags: [
            { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" },
            { tag: "script", attrs: { type: "module", src: "/src/pwa/register.ts" }, injectTo: "head" },
          ],
        };
      },
    },
    async closeBundle() {
      if (!isBuild) return;
      await build({
        root,
        configFile: false,
        logLevel: "warn",
        publicDir: false,
        define: { __SW_VERSION__: JSON.stringify(Date.now().toString(36)), __DATA_VERSION__: JSON.stringify(dataVersion) },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          minify: true,
          lib: { entry: resolve(root, "src/pwa/sw.ts"), formats: ["iife"], name: "gsw", fileName: () => "sw.js" },
        },
      });
    },
  };
}

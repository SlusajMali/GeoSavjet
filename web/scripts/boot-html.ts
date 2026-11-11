// Vite plugin: no page ever shows its raw, unstyled HTML. Every page gets, as the very first thing in <head>, a tiny inline
// style that paints the night background and keeps <body> hidden, plus a GEO loader (the satellite with a blue ring) that
// appears only when loading really takes longer than ~350 ms. site.css (part of every page, through shell.ts) ends with
// body{visibility:visible} and #boot{display:none}: the page shows in the same frame its stylesheets apply, never before.
// In a build the CSS links block rendering, so the first frame is already styled; in dev Vite injects all CSS in one task.
// A 6 s safety net shows the page even if the CSS never arrives.
import type { Plugin } from "vite";

const STYLE = `<style id="boot-css">
html{background:#02070A;color-scheme:dark}
body{visibility:hidden;animation:boot-show 0s 6s forwards}
#boot{visibility:visible;position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#02070A;opacity:0;pointer-events:none;animation:boot-in .2s ease-out .35s forwards}
#boot .ring{position:relative;width:96px;height:96px;border-radius:50%;border:3px solid rgba(2,151,222,.22);border-top-color:#0297DE;animation:boot-spin .9s linear infinite}
#boot img{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:12px}
@keyframes boot-spin{to{transform:rotate(360deg)}}
@keyframes boot-in{to{opacity:1}}
@keyframes boot-show{to{visibility:visible}}
@media (prefers-reduced-motion:reduce){#boot .ring{animation-duration:2.4s}}
</style>`;

const LOADER = `<div id="boot" role="status" aria-label="Učitavanje"><div class="ring"></div><img src="/favicon.svg" alt="" width="52" height="52"></div>`;

export function bootHtml(): Plugin {
  return {
    name: "geosavjet-boot-html",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (html.includes('id="boot-css"')) return html;
        return html
          .replace(/<meta charset="[^"]*">/i, (m) => `${m}\n${STYLE}`)
          .replace(/<body([^>]*)>/i, (m) => `${m}\n${LOADER}`);
      },
    },
  };
}

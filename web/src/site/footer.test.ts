// The footer may only link to pages and anchors that really exist, and must carry the placeholder contact.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL, FOOT_COLS, footerHtml, samePath } from "./footer";

const web = resolve(import.meta.dirname, "../..");
const fileOf = (path: string) => resolve(web, path === "/" ? "index.html" : path.slice(1));

describe("site footer", () => {
  const hrefs = [...footerHtml("solarni", "/faq.html").matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

  it("links only to existing pages and static anchors", () => {
    for (const href of hrefs) {
      if (href.startsWith("mailto:") || href === "#top") continue;
      const url = new URL(href, "https://x.test");
      const file = fileOf(url.pathname);
      expect(existsSync(file), href).toBe(true);
      if (url.hash) expect(readFileSync(file, "utf8"), href).toContain(`id="${url.hash.slice(1)}"`);
    }
  });

  it("covers the sections in the order of the nav (demo ones last) and marks the active one", () => {
    expect(FOOT_COLS.map((c) => c.id)).toEqual(["poljoprivreda", "obavjestenja", "solarni", "ekoloska", "poslovna", "voda"]);
    const html = footerHtml("voda", "/");
    expect(html.match(/gf-col on/g)).toHaveLength(1);
    expect(html).toContain('class="gf-col on">\n      <a class="gf-h" href="/voda.html"');
  });

  it("marks the current legal page and shows the contact e-mail", () => {
    const html = footerHtml(undefined, "/privatnost.html");
    expect(html).toContain('<a href="/privatnost.html" aria-current="page">Privatnost</a>');
    expect(html).toContain(`mailto:${CONTACT_EMAIL}`);
    expect(html).toContain("geosavjetovanje@gmail.com");
    expect(html).not.toContain("nije postavljen");
    expect(html).not.toMatch(/\u2014/);
  });

  it("treats / and /index.html as the same page", () => {
    expect(samePath("/", "/index.html")).toBe(true);
    expect(samePath("/voda.html", "/")).toBe(false);
  });
});

describe("method page link", () => {
  it("offers 'Način računanja' on every footer, pointing at the active segment's section", () => {
    expect(footerHtml(undefined, "/")).toContain('<a href="/racun.html">Način računanja</a>');
    for (const active of FOOT_COLS.map((c) => c.id)) {
      const seg = active === "obavjestenja" ? "poljoprivreda" : active;
      expect(footerHtml(active, "/")).toContain(`<a href="/racun.html?s=${seg}">Način računanja</a>`);
    }
    expect(footerHtml("voda", "/racun.html")).toContain('<a href="/racun.html?s=voda" aria-current="page">Način računanja</a>');
    expect(existsSync(fileOf("/racun.html"))).toBe(true);
  });
  it("racun.html has its own method section for every segment", () => {
    const page = readFileSync(fileOf("/racun.html"), "utf8");
    for (const c of FOOT_COLS) if (c.id !== "obavjestenja") expect(page, c.id).toContain(`data-seg="${c.id}"`);
    expect(page).toContain("<title>GeoSavjet</title>");
    expect(page).not.toMatch(/\u2014/);
  });
  it("the crop method stays in the agriculture section only", () => {
    const page = readFileSync(fileOf("/racun.html"), "utf8");
    const sections = [...page.matchAll(/<section class="rc-s"[^>]*data-seg="([a-z]+)"[\s\S]*?<\/section>/g)];
    expect(sections.map((m) => m[1])).toEqual(["poljoprivreda", "poslovna", "solarni", "voda", "ekoloska"]);
    for (const [html, seg] of sections) if (seg !== "poljoprivreda") expect(html, seg).not.toMatch(/vinova loza|trapez/i);
  });
  it("the landing body no longer carries the method section", () => {
    expect(readFileSync(fileOf("/"), "utf8")).not.toContain('id="racun"');
  });
});

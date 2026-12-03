// The Funkcije menu: the list builder (what counts as a part of the page), the stable ids, the scroll-spy rule and the "Gdje sam stao" store.
import { describe, expect, it } from "vitest";
import { buildList, currentIndex, LAST_KEY, MAX_ITEMS, ownText, readLast, slugId, treeMarks, writeLast, type RawNode, type TextNodeLike } from "./funkcije";

const sec = (key: number, label: string, parent: number | null = null): RawNode => ({ key, kind: "section", label, parent, labels: null });
const head = (key: number, label: string, parent: number | null = null, labels: number | null = null): RawNode => ({ key, kind: "heading", label, parent, labels });

function memory(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe("Funkcije list builder", () => {
  it("keeps named sections, drops the heading that names its section and nests the rest", () => {
    const list = buildList([
      sec(0, "Danas"), head(1, "Danas", 0, 0), head(2, "Kiša i mraz", 0),
      sec(3, "Sezona"), sec(4, "NDVI krivulja", 3), head(5, "Kako čitati krivulju", 4),
    ]);
    expect(list).toEqual([
      { key: 0, label: "Danas", level: 0 },
      { key: 2, label: "Kiša i mraz", level: 1 },
      { key: 3, label: "Sezona", level: 0 },
      { key: 4, label: "NDVI krivulja", level: 1 },
      { key: 5, label: "Kako čitati krivulju", level: 2 },
    ]);
  });

  it("skips unnamed sections but keeps their headings, and lifts a list that starts deep to level 0", () => {
    const list = buildList([sec(0, ""), head(1, "Karta voda", 0), head(2, "Jezera i rijeke", 0)]);
    expect(list.map((i) => [i.label, i.level])).toEqual([["Karta voda", 0], ["Jezera i rijeke", 0]]);
  });

  it("drops empty labels and a label that repeats the one right before it", () => {
    const list = buildList([head(0, "Alat"), head(1, ""), head(2, "Alat"), head(3, "Kako je izračunato")]);
    expect(list.map((i) => i.label)).toEqual(["Alat", "Kako je izračunato"]);
  });

  it("handles one item, none, and caps a very long page", () => {
    expect(buildList([head(0, "Alat za izbor lokacije")])).toHaveLength(1);
    expect(buildList([])).toEqual([]);
    const many = Array.from({ length: 60 }, (_, i) => head(i, `Dio ${i}`));
    expect(buildList(many)).toHaveLength(MAX_ITEMS);
  });

  it("never indents deeper than two levels", () => {
    const list = buildList([sec(0, "A"), sec(1, "B", 0), sec(2, "C", 1), sec(3, "D", 2), head(4, "E", 3)]);
    expect(Math.max(...list.map((i) => i.level))).toBe(2);
  });
});

describe("tree connectors", () => {
  it("marks last children and the ancestor lines that run through deeper rows", () => {
    //  Kako radi            0
    //  ├> Podaci            1
    //  │  └> Izvori         2   (Podaci has one child; Kako radi still has Model below, so depth 1 runs through)
    //  └> Model             1
    //  Odluka               0
    expect(treeMarks([0, 1, 2, 1, 0])).toEqual([
      { last: false, pass: [] },
      { last: false, pass: [] },
      { last: true, pass: [1] },
      { last: true, pass: [] },
      { last: false, pass: [] },
    ]);
    expect(treeMarks([0, 1, 1, 1])).toEqual([{ last: false, pass: [] }, { last: false, pass: [] }, { last: false, pass: [] }, { last: true, pass: [] }]);
    expect(treeMarks([])).toEqual([]);
  });
});

describe("stable ids", () => {
  it("are ascii slugs of the label, the same every time, and unique on the page", () => {
    const taken = new Set(["fm-sta-satelit-ne-vidi"]);
    expect(slugId("Šta satelit ne vidi", taken)).toBe("fm-sta-satelit-ne-vidi-2");
    expect(slugId("Đubrenje i žetva", new Set())).toBe("fm-djubrenje-i-zetva");
    expect(slugId("Šta satelit ne vidi", new Set())).toBe("fm-sta-satelit-ne-vidi");
    expect(slugId("!!!", new Set())).toBe("fm-dio");
    expect(slugId("Procjena godišnje proizvodnje električne energije za krov zgrade u naselju", new Set()).length).toBeLessThanOrEqual(51);
  });
});

describe("scroll-spy", () => {
  it("marks the last part whose top passed 32% of the screen, the first before that", () => {
    expect(currentIndex([], 800)).toBe(-1);
    expect(currentIndex([400, 900, 1600], 800)).toBe(0);
    expect(currentIndex([-900, -100, 200, 700], 800)).toBe(2);
    expect(currentIndex([-3000, -2000, -1000], 800)).toBe(2);
  });
});

describe("Gdje sam stao store", () => {
  it("round-trips a spot and survives no storage", () => {
    const s = memory();
    const spot = { path: "/solarni.html", id: "provjera", label: "Koliko možemo vjerovati prinosu", page: "Solarni potencijal" };
    writeLast(s, spot);
    expect(readLast(s)).toEqual(spot);
    expect(readLast(null)).toBeNull();
    expect(() => writeLast(null, spot)).not.toThrow();
  });

  it("rejects broken or unsafe values", () => {
    const s = memory();
    for (const bad of ["{", "null", "[]", '{"path":"https://x.test/","id":"a","label":"A","page":"P"}', '{"path":"/a","id":"a\\" onclick=\\"x","label":"A","page":"P"}', '{"path":"/a","id":"a","label":" ","page":"P"}']) {
      s.data.set(LAST_KEY, bad);
      expect(readLast(s), bad).toBeNull();
    }
  });

  it("forgets quietly when storage throws", () => {
    const s = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => {} };
    expect(readLast(s)).toBeNull();
    expect(() => writeLast(s, { path: "/", id: "a", label: "A", page: "P" })).not.toThrow();
  });
});

// Tiny stand-ins for DOM nodes: text, and elements with a tag, a class and attributes.
const t = (v: string): TextNodeLike => ({ nodeType: 3, nodeValue: v, childNodes: [] });
const el = (tagName: string, className: string, kids: TextNodeLike[], attrs: Record<string, string> = {}): TextNodeLike =>
  ({ nodeType: 1, nodeValue: null, tagName, className, getAttribute: (k) => attrs[k] ?? null, childNodes: kids });

describe("ownText (menu labels)", () => {
  it("reads only the heading's own words, not the note chip inside it (solarni)", () => {
    const h = el("H3", "", [t("Težine ocjene "), el("SPAN", "mono tmp", [t("privremene težine, čeka potvrdu stručnjaka")])]);
    expect(ownText(h)).toBe("Težine ocjene");
  });
  it("skips demo chips and marks, rank badges, sources, hidden and screen-reader-only parts", () => {
    expect(ownText(el("H3", "col-h", [t("Račun u eurima "), el("SPAN", "chip demo", [t("demo")])]))).toBe("Račun u eurima");
    expect(ownText(el("H3", "col-h", [el("SPAN", "rk", [t("1")]), t("Odabrano mjesto")]))).toBe("Odabrano mjesto");
    expect(ownText(el("H4", "", [t("Kupališta, Bar "), el("SPAN", "mono sm", [t("Morsko dobro")])]))).toBe("Kupališta, Bar");
    expect(ownText(el("H1", "", [t("Može li se"), el("BR", "", []), el("SPAN", "bl", [t("na kupanje?")]), el("SUP", "demo", [t("demo")])]))).toBe("Može li se na kupanje?");
    expect(ownText(el("H2", "", [t("Kako radi"), el("SPAN", "sr", [t(" (novo)")]), el("SPAN", "", [t("x")], { "aria-hidden": "true" })]))).toBe("Kako radi");
  });
  it("keeps words inside plain styling wrappers and buttons", () => {
    expect(ownText(el("H2", "", [el("SPAN", "ln", [el("SPAN", "", [t("Šta stoji")])]), el("SPAN", "ln", [el("SPAN", "bl", [t("iza ranga.")])])]))).toBe("Šta stoji iza ranga.");
    expect(ownText(el("H2", "", [el("BUTTON", "", [t("Odakle vam ti podaci?")])]))).toBe("Odakle vam ti podaci?");
  });
});

describe("ownText keeps the spaces between words", () => {
  const ln = (...words: string[]): TextNodeLike => el("SPAN", "ln", [el("SPAN", "", words.map(t))]);
  it("splits lines set in a span each, with no space in the source", () => {
    expect(ownText(el("H2", "", [ln("Od orbite"), ln("do opštine.")]))).toBe("Od orbite do opštine.");
    expect(ownText(el("H1", "", [ln("A đe raste"), ln("najbolje?")]))).toBe("A đe raste najbolje?");
    expect(ownText(el("H2", "", [ln("Odluku donosiš"), ln("ti, a mi samo"), ln("palimo svjetlo")]))).toBe("Odluku donosiš ti, a mi samo palimo svjetlo");
  });
  it("splits at <br> and at word spans", () => {
    expect(ownText(el("H1", "", [t("Može li se"), el("BR", "", []), t("na kupanje?")]))).toBe("Može li se na kupanje?");
    expect(ownText(el("H1", "", [el("SPAN", "w", [t("Gdje")]), el("SPAN", "w", [t("sunce")]), el("SPAN", "w", [t("radi")])]))).toBe("Gdje sunce radi");
  });
  it("never splits a word wrapped for colour, nor leaves a space before punctuation", () => {
    const h = el("H1", "", [t("Gdje sunce radi "), el("SPAN", "bl", [t("najviše")]), t("?")]);
    expect(ownText(h)).toBe("Gdje sunce radi najviše?");
    const inline = (x: TextNodeLike) => x.tagName === "B";
    expect(ownText(el("H2", "", [t("Sun"), el("B", "", [t("ce")]), t(" i krov")]), inline)).toBe("Sunce i krov");
    expect(ownText(el("H2", "", [t("Plaža ("), el("SPAN", "", [t("Bar")]), t(")")]))).toBe("Plaža (Bar)");
  });
});

// "Način računanja": the general method of each tool, one <section data-seg> per segment on the shared shell (band, starfield,
// footer). ?s=<segment> picks the section (the footer of every tool links here with its own segment); the others are hidden,
// and a small switch at the top leads to them. Without script every section stays visible. Script also adds the shell, the
// reveals and a solid band once the reader has scrolled into the text.
import { initShell, type SectionId } from "../site/shell";
import "../site/racun.css";
import { pickSegment } from "../site/racun-seg";
import { mountScrolly } from "../site/racun-scrolly";
import { agriSteps, e2sfcaSteps, presenceSteps, solarSteps, waterSteps } from "../site/racun-examples";
import { loadConfig, loadFeatures } from "../site/poslovna/data";
import { Scorer } from "../site/poslovna/scorer";
import type { BodySeries } from "../analysis/waterstatus";
import { parseFeatures, type RawSolarFeatures, type SolarConfig } from "../analysis/solar";
import { fetchData } from "../data/fetchData";
import { browserSource, isV2Result, loadIndex } from "../data/suitability";

document.documentElement.classList.add("js");

const sections = Array.from(document.querySelectorAll<HTMLElement>("section.rc-s[data-seg]"));
const anchor = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
const seg = pickSegment(location.search, anchor?.closest<HTMLElement>("section.rc-s")?.dataset.seg, sections.map((s) => s.dataset.seg!));
for (const s of sections) s.hidden = s.dataset.seg !== seg;
for (const a of document.querySelectorAll<HTMLAnchorElement>("[data-seg-link]")) {
  if (a.dataset.segLink === seg) a.setAttribute("aria-current", "page");
  else a.removeAttribute("aria-current");
}

const shell = initShell({ active: seg as SectionId, locked: false });

// the band turns solid after the first screen's top, so the long text never runs under bare header links
const onScroll = () => shell.setLocked(scrollY > 40);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// live example of the crop score (racun-scrolly.ts): the reader picks crop and opština, the steps use the published zone file
const agriHost = document.getElementById("uzivo");
if (agriHost && seg === "poljoprivreda") {
  const src = browserSource();
  const index = loadIndex(src);
  mountScrolly(agriHost, {
    title: "Račun na primjeru, korak po korak",
    intro: "Izaberite kulturu i opštinu. Dok spuštate stranicu, ocjene jednog stvarnog područja ulaze u formulu jedna po jedna, a desno se vidi kako svaka pomjera indeks i klasu.",
    examples: [
      { id: "vinova_loza/podgorica", label: "Vinova loza, Podgorica" },
      { id: "jabuka/bijelo_polje", label: "Jabuka, Bijelo Polje" },
      { id: "maslina/bar", label: "Maslina, Bar" },
    ],
    build: async (id) => {
      const [crop, slug] = id.split("/");
      const [ix, res] = await Promise.all([index, src.json(`${crop}/${slug}.json`) as Promise<Parameters<typeof agriSteps>[3]>]);
      const label = ix.crops.find((c) => c.id === crop)?.label ?? crop;
      const muni = ix.municipalities.find((m) => m.slug === slug)?.name ?? slug;
      if (!isV2Result(res)) throw new Error("the live example explains model v2 (B10 swaps the data folder)");
      return agriSteps(crop, label, muni, res, ix.criteria);
    },
  });
}

// live example of the solar site score: the best site of the opština by the model's base rules, from the same files as the map
const solarHost = document.getElementById("uzivo-solarni");
if (solarHost && seg === "solarni") {
  const get = <T,>(f: string) => fetchData(`/data/solar/${f}`).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error(f))));
  const data = Promise.all([get<SolarConfig>("config.json"), get<RawSolarFeatures>("features_r8.json").then(parseFeatures)]);
  mountScrolly(solarHost, {
    title: "Račun na primjeru, korak po korak",
    intro: "Izaberite opštinu. Dok spuštate stranicu, brojevi najboljeg mjesta u njoj ulaze u formulu jedan po jedan, a desno se vidi kako svaki pomjera ocjenu.",
    examples: [
      { id: "Podgorica", label: "Podgorica" },
      { id: "Ulcinj", label: "Ulcinj" },
    ],
    build: async (name) => {
      const [cfg, fs] = await data;
      return solarSteps(fs, cfg, fs.municipalities.indexOf(name));
    },
  });
}

// live example of the business ranking: two types in Podgorica on the same res 9 file and model the Poslovna page uses
const bizHost = document.getElementById("uzivo-poslovna");
if (bizHost && seg === "poslovna") {
  let scorer: Scorer | undefined;
  mountScrolly(bizHost, {
    title: "Račun na primjeru, korak po korak",
    intro: "Izaberite vrstu lokala. Dok spuštate stranicu, brojevi najboljeg šestougla u Podgorici ulaze u račun jedan po jedan, a desno se vidi kako svaki pomjera rang.",
    examples: [
      { id: "kafic", label: "Kafić, Podgorica" },
      { id: "apoteka", label: "Apoteka, Podgorica" },
    ],
    build: async (type) => {
      const [cfg, fs] = await Promise.all([loadConfig(), loadFeatures(9, "podgorica")]);
      const muni = fs.municipalities.indexOf("Podgorica");
      // the full ranking runs in the Poslovna scoring worker (about a second of maths), only one cell is explained here
      const r = await (scorer ??= new Scorer()).score("r9:podgorica", fs, type, cfg, muni);
      if (!r?.top) throw new Error("zamijenjeno novijim izborom");
      const pre = { scored: r.scored, top: r.top };
      return type === "kafic" ? presenceSteps(fs, cfg, type, muni, pre) : e2sfcaSteps(fs, cfg, type, muni, pre);
    },
  });
}

// live example of the water reading: the Budva sea strip, latest month with a value, as the Voda page reads it
const waterHost = document.getElementById("uzivo-voda");
if (waterHost && seg === "voda") {
  mountScrolly(waterHost, {
    title: "Račun na primjeru, korak po korak",
    intro: "Jedno more, jedan mjesec. Dok spuštate stranicu, satelitski broj se poredi sa istim dobom ranijih godina, korak po korak, do onoga što alat napiše.",
    examples: [{ id: "m_budva", label: "More, Budva" }],
    build: async (id) => {
      const r = await fetchData(`/data/water/series/${id}.json`);
      if (!r.ok) throw new Error(id);
      return waterSteps((await r.json()) as BodySeries);
    },
  });
}

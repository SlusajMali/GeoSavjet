// "Način računanja": the general method of each tool, one <section data-seg> per segment on the shared shell (band, starfield,
// footer). ?s=<segment> picks the section (the footer of every tool links here with its own segment); the others are hidden,
// and a small switch at the top leads to them. Without script every section stays visible. Script also adds the shell, the
// reveals and a solid band once the reader has scrolled into the text.
import { initShell, type SectionId } from "../site/shell";
import "../site/racun.css";
import { pickSegment } from "../site/racun-seg";
import { mountScrolly } from "../site/racun-scrolly";
import { agriSteps, solarSteps } from "../site/racun-examples";
import { parseFeatures, type RawSolarFeatures, type SolarConfig } from "../analysis/solar";
import { fetchData } from "../data/fetchData";
import { browserSource, loadIndex } from "../data/suitability";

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
    intro: "Izaberite kulturu i opštinu. Dok spuštate stranicu, brojevi jednog stvarnog područja ulaze u formulu jedan po jedan, a desno se vidi kako svaki pomjera ocjenu.",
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
      return agriSteps(crop, label, muni, res);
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

// "Način računanja": the general method of each tool, one <section data-seg> per segment on the shared shell (band, starfield,
// footer). ?s=<segment> picks the section (the footer of every tool links here with its own segment); the others are hidden,
// and a small switch at the top leads to them. Without script every section stays visible. Script also adds the shell, the
// reveals and a solid band once the reader has scrolled into the text.
import { initShell, type SectionId } from "../site/shell";
import "../site/racun.css";
import { pickSegment } from "../site/racun-seg";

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

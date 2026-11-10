// Legal pages, FAQ and 404: the shared band and starfield, plus the FAQ accordion (one answer open at a time).
import { initShell } from "../site/shell";
import "../site/legal.css";

document.documentElement.classList.add("js");
const shell = initShell({ locked: false });
// as on racun.html: the band turns solid once the reader scrolls, so long text never runs under the bare wordmark and links
const onScroll = () => shell.setLocked(scrollY > 40);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

const items = Array.from(document.querySelectorAll<HTMLButtonElement>(".qa > h2 > button"));
const setOpen = (b: HTMLButtonElement, on: boolean) => {
  b.setAttribute("aria-expanded", String(on));
  b.closest(".qa")?.classList.toggle("open", on);
};
for (const b of items) {
  b.addEventListener("click", () => {
    const on = b.getAttribute("aria-expanded") !== "true";
    for (const o of items) if (o !== b) setOpen(o, false);
    setOpen(b, on);
    if (on) history.replaceState(null, "", "#" + b.id);
  });
}
// a link such as /faq.html#q3 opens that answer
const hash = location.hash.slice(1);
const first = items.find((b) => b.id === hash);
if (first) setOpen(first, true);

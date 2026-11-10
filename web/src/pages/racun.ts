// "Kako računamo": the long explanation of the crop suitability score, on the shared shell (band, starfield, footer). The page is
// text and tables; script only adds the shell, the reveals and a solid band once the reader has scrolled into the text.
import { initShell } from "../site/shell";
import "../site/racun.css";

document.documentElement.classList.add("js");
const shell = initShell({ active: "poljoprivreda", locked: false });

// the band turns solid after the first screen's top, so the long text never runs under bare header links
const onScroll = () => shell.setLocked(scrollY > 40);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

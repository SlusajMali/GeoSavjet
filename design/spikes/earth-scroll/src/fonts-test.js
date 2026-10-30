// Font test: render the hero headline and the full diacritics line in each OFL candidate,
// then check with document.fonts that the glyphs come from the font itself, not a fallback.
import "@fontsource-variable/host-grotesk/wght.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "@fontsource-variable/stack-sans-headline/wght.css";
import "@fontsource-variable/stack-sans-text/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-ext-400.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource-variable/martian-mono/wght.css";

const sans = ["Host Grotesk Variable", "Hanken Grotesk Variable", "Stack Sans Headline Variable", "Stack Sans Text Variable"];
const mono = ["IBM Plex Mono", "JetBrains Mono Variable", "Martian Mono Variable"];
const line = "š č ć ž đ Š Č Ć Ž Đ";
const rows = document.getElementById("rows");

for (const f of sans) {
  rows.insertAdjacentHTML("beforeend", `<div class="row"><div class="name">${f}</div><div>
    <div class="disp" style="font-family:'${f}'"><span>A đe raste</span><span class="l2">najbolje?</span></div>
    <div class="test" style="font-family:'${f}'">${line} · Funkcionalnosti · opštine</div>
    <div class="missing" data-font="${f}"></div></div></div>`);
}
for (const f of mono) {
  rows.insertAdjacentHTML("beforeend", `<div class="row"><div class="name">${f}</div><div>
    <div class="mono" style="font-family:'${f}'"><span>Sentinel-2 · 10 m izvorno</span><span>${line}</span><span>Uskoro</span></div>
    <div class="missing" data-font="${f}"></div></div></div>`);
}

// Glyph check: measure each glyph with two very different fallbacks behind the font. If the widths
// match, the glyph came from the font itself (a fallback would differ between serif and monospace).
await document.fonts.ready;
const glyphs = [..."ščćžđŠČĆŽĐ"];
const ctx = document.createElement("canvas").getContext("2d");
const results = {};
for (const el of document.querySelectorAll(".missing")) {
  const f = el.dataset.font;
  const w = f.includes("Mono") ? "400" : "300";
  await document.fonts.load(`${w} 40px "${f}"`, glyphs.join(""));
  const bad = glyphs.filter((g) => {
    ctx.font = `${w} 40px "${f}", serif`; const a = ctx.measureText(g).width;
    ctx.font = `${w} 40px "${f}", monospace`; const b = ctx.measureText(g).width;
    return Math.abs(a - b) > 0.01;
  });
  results[f] = bad.length ? `fallback used for ${bad.join("")}` : "all 10 glyphs from the font";
  el.textContent = results[f];
}
window.__fontResults = results;

// Per-letter blur-up heading: every letter fades in from a blur, staggered. Words stay whole so lines never break inside a word.
// Trigger: the heading (or an ancestor) gets the class `in`, which the shell adds through [data-io].
export function splitLetters(el: HTMLElement, step = 26): void {
  const label = el.textContent?.replace(/\s+/g, " ").trim() ?? "";
  let i = 0;
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        for (const part of (child.textContent ?? "").split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            frag.append(" ");
            continue;
          }
          const word = document.createElement("span");
          word.className = "wd";
          for (const ch of part) {
            const s = document.createElement("span");
            s.className = "lt";
            s.setAttribute("aria-hidden", "true");
            s.style.setProperty("--i", String(i++));
            s.style.setProperty("--st", `${step}ms`);
            s.textContent = ch;
            word.append(s);
          }
          frag.append(word);
        }
        child.replaceWith(frag);
      } else if (child instanceof HTMLElement && child.tagName !== "BR") {
        walk(child);
      }
    }
  };
  walk(el);
  el.setAttribute("aria-label", label);
}

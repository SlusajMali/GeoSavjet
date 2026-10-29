export const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Nedostaje element ${selector}`);
  return el;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string; attrs?: Record<string, string> } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text) el.textContent = props.text;
  for (const [k, v] of Object.entries(props.attrs ?? {})) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/** Show a section (if hidden) and glide to it. */
export function reveal(id: string): void {
  const section = $(`#${id}`);
  section.hidden = false;
  requestAnimationFrame(() => section.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }));
}

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

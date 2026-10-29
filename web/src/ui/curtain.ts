import { $, prefersReducedMotion } from "./dom";

const RING = 339.3; // circumference of the progress ring in the SVG (r = 54)

/** The search transition: clouds close from both sides, a small planet fills as the work gets done. */
export function createCurtain() {
  const root = $("#curtain");
  const left = $("#curtain .cloud--left");
  const right = $("#curtain .cloud--right");
  const planet = $("#curtain-planet");
  const ring = $("#curtain-ring");
  const text = $("#curtain-text");
  const ms = prefersReducedMotion() ? 1 : 750;
  const ease = "cubic-bezier(0.22, 1, 0.36, 1)";

  const slide = (el: HTMLElement, from: string, to: string) =>
    el.animate([{ transform: from }, { transform: to }], { duration: ms, easing: ease, fill: "forwards" }).finished;

  return {
    async close(): Promise<void> {
      root.classList.add("is-on");
      this.setProgress(0, "Tražimo područja");
      await Promise.all([
        slide(left, "translateX(-100%)", "translateX(0)"),
        slide(right, "translateX(100%) scaleX(-1)", "translateX(0) scaleX(-1)"),
        planet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, fill: "forwards" }).finished,
      ]);
    },
    setProgress(fraction: number, label?: string): void {
      ring.style.strokeDashoffset = String(RING * (1 - Math.min(Math.max(fraction, 0), 1)));
      if (label) text.textContent = label;
    },
    async open(): Promise<void> {
      await Promise.all([
        slide(left, "translateX(0)", "translateX(-100%)"),
        slide(right, "translateX(0) scaleX(-1)", "translateX(100%) scaleX(-1)"),
        planet.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: "forwards" }).finished,
      ]);
      root.classList.remove("is-on");
    },
  };
}

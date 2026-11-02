// The search transition (design/motion.md 7.8): two cloud crops close from the sides, a small planet fills in four real steps.
// Honest by construction: the ring moves only when a real stage finishes, there is no minimum display time, and it can be cancelled.
import { $, EASE_OUT, prefersReducedMotion } from "./dom";

const RING = 2 * Math.PI * 66; // circumference of the SVG ring (r = 66)
const CLOSE_MS = 1000;
const OPEN_MS = 700;
const CANCEL_MS = 300;
const EASE_IN_OUT = "cubic-bezier(.77,0,.175,1)";

export interface Curtain {
  /** clouds close and the page behind becomes inert; resolves when closed */
  close(): Promise<void>;
  /** stage 0..4 (4 = ready): moves the ring and the step text */
  setStage(stage: number): void;
  /** opens again; `cancel` uses the faster 300 ms ease-out */
  open(cancel?: boolean): Promise<void>;
  /** called when the visitor presses "Odustani" or Escape while the curtain is up */
  onCancel(fn: () => void): void;
  /** "Sporija veza, još učitavamo." */
  setSlow(on: boolean): void;
  readonly isOn: boolean;
}

export function createCurtain(opts: { inertTargets: () => HTMLElement[]; lenis: () => { stop(): void; start(): void } | null }): Curtain {
  const root = $("#curtain");
  const left = $("#curtain .cl-l");
  const right = $("#curtain .cl-r");
  const back = $("#curtain .cu-back");
  const mid = $("#curtain .cu-mid");
  const arc = $("#cu-arc");
  const steps = Array.from(document.querySelectorAll<HTMLElement>("#cu-steps li"));
  const bar = $("#curtain .pl");
  const slow = $("#cu-slow");
  const cancelBtn = $("#cu-cancel");
  let cancelFn: (() => void) | null = null;
  let on = false;
  let lastFocus: HTMLElement | null = null;

  arc.style.strokeDasharray = String(RING);
  const animate = (el: HTMLElement, keyframes: Keyframe[], duration: number, easing = EASE_OUT, delay = 0) =>
    el.animate(keyframes, { duration, easing, delay, fill: "forwards" }).finished;

  const stageText = (stage: number) => {
    steps.forEach((li, i) => li.classList.toggle("on", i === Math.min(stage, 3)));
    arc.style.strokeDashoffset = String(RING * (1 - stage / 4));
    bar.setAttribute("aria-valuenow", String(stage * 25));
  };

  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") cancelFn?.(); };
  cancelBtn.addEventListener("click", () => cancelFn?.());

  return {
    get isOn() { return on; },
    onCancel(fn) { cancelFn = fn; },
    setStage: stageText,
    setSlow(v) { slow.hidden = !v; },
    async close() {
      if (on) return;
      on = true;
      lastFocus = document.activeElement as HTMLElement | null;
      stageText(0);
      root.classList.add("on");
      root.setAttribute("aria-hidden", "false");
      opts.inertTargets().forEach((el) => el.setAttribute("inert", ""));
      opts.lenis()?.stop();
      addEventListener("keydown", onKey);
      cancelBtn.focus({ preventScroll: true });
      if (prefersReducedMotion()) {
        root.classList.add("still");
        await Promise.all([animate(back, [{ opacity: 0 }, { opacity: 0.92 }], 200, "ease"), animate(mid, [{ opacity: 0 }, { opacity: 1 }], 200, "ease")]);
        return;
      }
      root.classList.add("anim");
      await Promise.all([
        animate(left, [{ transform: "translateX(-100%)" }, { transform: "translateX(0)" }], CLOSE_MS),
        animate(right, [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }], CLOSE_MS),
        animate(back, [{ opacity: 0 }, { opacity: 1 }], CLOSE_MS),
        animate(mid, [{ opacity: 0, transform: "translate(-50%,-50%) scale(.97)" }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }], 250, EASE_OUT, 300),
      ]);
    },
    async open(cancel = false) {
      if (!on) return;
      if (prefersReducedMotion()) {
        await Promise.all([animate(back, [{ opacity: 0.92 }, { opacity: 0 }], 150, "ease"), animate(mid, [{ opacity: 1 }, { opacity: 0 }], 150, "ease")]);
      } else {
        const ms = cancel ? CANCEL_MS : OPEN_MS;
        const ease = cancel ? EASE_OUT : EASE_IN_OUT;
        await Promise.all([
          animate(left, [{ transform: "translateX(0)" }, { transform: "translateX(-100%)" }], ms, ease),
          animate(right, [{ transform: "translateX(0)" }, { transform: "translateX(100%)" }], ms, ease),
          animate(back, [{ opacity: 1 }, { opacity: 0 }], ms, ease),
          animate(mid, [{ opacity: 1 }, { opacity: 0 }], 200, EASE_OUT),
        ]);
      }
      removeEventListener("keydown", onKey);
      root.classList.remove("on", "anim", "still");
      root.setAttribute("aria-hidden", "true");
      slow.hidden = true;
      [left, right, back, mid].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
      opts.inertTargets().forEach((el) => el.removeAttribute("inert"));
      opts.lenis()?.start();
      on = false;
      lastFocus?.focus?.({ preventScroll: true });
    },
  };
}

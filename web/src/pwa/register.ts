// Registers the service worker (built from sw.ts by scripts/pwa.ts). Injected into every page head by that plugin, so no
// .html file lists it. Only in a build: in dev a worker would serve stale modules.
export async function registerWorker(nav: Pick<Navigator, "serviceWorker"> | undefined = typeof navigator === "undefined" ? undefined : navigator): Promise<ServiceWorkerRegistration | null> {
  if (!nav?.serviceWorker) return null;
  try {
    const reg = await nav.serviceWorker.register("/sw.js", { scope: "/" });
    // a tab kept open for days looks for a new worker whenever the visitor returns to it
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    return reg;
  } catch {
    return null; // private window, blocked or insecure origin: the site works without a worker
  }
}

if (import.meta.env.PROD && typeof window !== "undefined") {
  const go = () => void registerWorker();
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

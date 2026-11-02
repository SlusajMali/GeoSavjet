// The GEO Savjetnik block (bottom-right of the composition). GEO answers only from documents we gave it, on our own backend.
// The button stays disabled ("uskoro") unless the backend answers its health check, so the page never promises what is not running.
import { geoSvg } from "../geo";

const HEALTH_URL: string = (import.meta.env.VITE_GEO_URL as string | undefined) ?? "http://127.0.0.1:8000/health";
const ASK_URL = HEALTH_URL.replace(/\/health\/?$/, "/ask");

export interface GeoContext { municipality: string; type: string; summary: string }

async function alive(): Promise<boolean> {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 2500);
    const r = await fetch(HEALTH_URL, { signal: c.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

export interface GeoTeaser { setTopic(text: string): void }

export function mountGeoTeaser(root: HTMLElement, context: () => GeoContext): GeoTeaser {
  root.innerHTML = `
    <div class="pl-geo-in">
      <div class="pl-geo-head">
        <div class="pl-geo-art" aria-hidden="true">${geoSvg("sec-poslovna")}</div>
        <h3 id="pl-geo-q">Pitajte GEO-a zašto je A ispred B</h3>
      </div>
      <p class="pl-geo-note">GEO odgovara samo iz izvora koje smo mu dali, i kaže kad ne zna.</p>
      <button class="btn pl-geo-btn" id="pl-geo-btn" type="button" disabled>Uskoro</button>
      <form class="pl-geo-form" id="pl-geo-form" hidden>
        <label class="sr" for="pl-geo-in">Vaše pitanje za GEO-a</label>
        <input id="pl-geo-in" type="text" maxlength="240" autocomplete="off" placeholder="Zašto je A ispred B?">
        <button class="btn" type="submit">Pitaj</button>
      </form>
      <p class="pl-geo-ans" id="pl-geo-ans" role="status" aria-live="polite"></p>
    </div>`;
  const btn = root.querySelector<HTMLButtonElement>("#pl-geo-btn")!;
  const form = root.querySelector<HTMLFormElement>("#pl-geo-form")!;
  const input = root.querySelector<HTMLInputElement>("#pl-geo-in")!;
  const ans = root.querySelector<HTMLElement>("#pl-geo-ans")!;
  const q = root.querySelector<HTMLElement>("#pl-geo-q")!;

  void alive().then((ok) => {
    if (!ok) return;
    btn.disabled = false;
    btn.textContent = "Pitaj GEO-a";
  });
  btn.addEventListener("click", () => { form.hidden = false; btn.hidden = true; input.focus(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    ans.textContent = "GEO traži u izvorima...";
    try {
      const ctx = context();
      const r = await fetch(ASK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, topic: "pretraga", context: { municipality: ctx.municipality, crop: ctx.type, factors: ctx.summary } }),
      });
      const j = (await r.json()) as { answer?: string; refused?: boolean };
      ans.textContent = j.answer ?? "GEO nije dao odgovor.";
    } catch {
      ans.textContent = "GEO se nije javio, pokušajte kasnije.";
    }
  });
  return { setTopic: (t) => { q.textContent = t; } };
}

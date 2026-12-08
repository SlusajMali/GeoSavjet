// The outline editor on a map that "Uredi granicu" has only just created: the old outline and status repaints stay off it.
import { beforeEach, describe, expect, it, vi } from "vitest";

class El {
  className = ""; textContent = ""; hidden = false; disabled = false; style: Record<string, string> = {}; dataset = {}; clientWidth = 900;
  kids: El[] = [];
  classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
  setAttribute() {} removeAttribute() {} addEventListener() {} removeEventListener() {} focus() {} remove() {}
  append(...c: El[]) { this.kids.push(...c.filter((x) => x instanceof El)); }
  replaceChildren(...c: El[]) { this.kids = []; this.append(...c); }
  get firstElementChild() { return this.kids[0] ?? null; }
  querySelector() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 900, height: 500 }; }
}

/** A MapLibre stand-in whose style is not loaded yet: `once("idle")` queues until flush(). */
class FakeMap {
  static last: FakeMap;
  loadedNow = false; layers = new Set<string>(); vis: Record<string, string> = {}; queue: (() => void)[] = [];
  box = new El();
  constructor() { FakeMap.last = this; }
  loaded() { return this.loadedNow; } isStyleLoaded() { return this.loadedNow; }
  once(ev: string, fn: () => void) { if (ev === "idle") this.queue.push(fn); }
  flush() { this.loadedNow = true; const q = this.queue; this.queue = []; q.forEach((f) => f()); }
  getContainer() { return this.box; } getCanvas() { return { style: {} }; }
  getLayer(id: string) { return this.layers.has(id) ? { id } : undefined; }
  getSource() { return undefined; }
  addSource() {} removeSource() {}
  addLayer(l: { id: string }) { this.layers.add(l.id); }
  removeLayer(id: string) { this.layers.delete(id); }
  setLayoutProperty(id: string, _k: string, v: string) { this.vis[id] = v; }
  setPaintProperty() {} fitBounds() {} resize() {} remove() {} on() {} off() {}
  getMaxZoom() { return 18; } setMaxZoom() {}
  dragPan = { enable() {}, disable() {} }; scrollZoom = { enable() {}, disable() {} }; keyboard = { enable() {}, disable() {} };
  touchZoomRotate = { enable() {}, disable() {}, disableRotation() {} };
}

vi.mock("maplibre-gl", () => ({ Map: FakeMap, Marker: class { setLngLat() { return this; } addTo() { return this; } } }));

const LON = 19.2, LAT = 42.4;
const sq: [number, number][] = [[LON, LAT], [LON + 0.001, LAT], [LON + 0.001, LAT + 0.001], [LON, LAT + 0.001]];
const parcel = { id: "p1", lon: LON, lat: LAT, polygon: sq } as never;
const store = { setPolygon: () => true } as never;
const loading = { kind: "loading" } as const;

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => new El(), querySelector: () => null });
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

describe("editor on a fresh map", () => {
  it("hides the saved outline under the editor, whatever the idle order", async () => {
    const { kartaPanel, editOutline, disposeToday } = await import("./mp-today");
    const host = new El() as unknown as HTMLElement;
    kartaPanel(host, parcel, loading);
    expect(await editOutline(host, { parcel, store, done() {} })).toBe(true);
    const m = FakeMap.last;
    m.flush(); // the style loads: showOutline, the zone repaint and the editor setup all run now
    expect(m.layers.has("mpe-dot")).toBe(true);
    expect(m.vis["mp-outline-line"]).toBe("none");
    expect(m.vis["mp-outline-fill"]).toBe("none");
    disposeToday(host);
  });

  it("a status that arrives during the edit does not repaint the map or the caption", async () => {
    const { kartaPanel, editOutline, disposeToday } = await import("./mp-today");
    const host = new El() as unknown as HTMLElement;
    const panel = kartaPanel(host, parcel, loading) as unknown as El;
    await editOutline(host, { parcel, store, done() {} });
    const m = FakeMap.last;
    m.flush();
    kartaPanel(host, parcel, { kind: "error", code: "all-failed" }); // the shell repaints on every status change
    m.flush();
    expect(m.vis["mp-outline-fill"]).toBe("none");
    expect(panel.kids[1].hidden).toBe(true); // the map caption stays hidden under the editor
    disposeToday(host);
  });
});

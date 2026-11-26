import { describe, expect, it } from "vitest";
import { basemapStyle, parcelFitZoom, parcelMaxZoom, parcelSatellite, parcelStartZoom } from "./basemap";

describe("parcel satellite source picker", () => {
  it("is MapTiler with a key and nothing without one", () => {
    const s = parcelSatellite("abc 123");
    expect(s?.tiles[0]).toBe("https://api.maptiler.com/tiles/satellite-v4/{z}/{x}/{y}.jpg?key=abc%20123");
    expect(s?.maxzoom).toBe(19);
    expect(s?.attribution).toContain("MapTiler");
    expect(s?.attribution).toContain("OpenStreetMap");
    expect(parcelSatellite("")).toBeNull();
  });
  it("caps zoom at 19 with a key and lower on EOX", () => {
    expect(parcelMaxZoom("k")).toBe(19);
    expect(parcelMaxZoom("")).toBeLessThan(parcelMaxZoom("k"));
    expect(parcelFitZoom("")).toBeLessThanOrEqual(parcelMaxZoom(""));
    expect(parcelStartZoom("k")).toBeGreaterThan(parcelStartZoom(""));
  });
  const vis = (st: ReturnType<typeof basemapStyle>, id: string) => st.layers.find((l) => l.id === id)?.layout?.visibility;
  it("style: parcel + key shows MapTiler only; no key or country map keeps EOX and has no MapTiler layer", () => {
    const p = basemapStyle({ satellite: true, parcel: true, key: "k" });
    expect(vis(p, "satmt")).toBe("visible");
    expect(vis(p, "sat")).toBe("none");
    const country = basemapStyle({ satellite: true, key: "k" });
    expect(vis(country, "sat")).toBe("visible");
    expect(vis(country, "satmt")).toBe("none");
    const none = basemapStyle({ satellite: true, parcel: true, key: "" });
    expect(none.layers.some((l) => l.id === "satmt")).toBe(false);
    expect(vis(none, "sat")).toBe("visible");
  });
});

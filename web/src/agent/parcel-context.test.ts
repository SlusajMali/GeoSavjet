import { describe, expect, it } from "vitest";
import { polygonAreaHa } from "../analysis/polygon";
import type { SavedParcel } from "../data/parcels";
import { parcelContext } from "./parcel-context";

const label = { crop: (id: string) => (id === "jabuka" ? "Jabuka" : id), muni: (slug: string) => (slug === "bijelo_polje" ? "Bijelo Polje" : slug) };
const base: SavedParcel = { id: "a", cropId: "jabuka", slug: "bijelo_polje", lon: 19.75, lat: 43.03, createdAt: "2026-12-01T10:00:00Z" };
// about 79 x 79 m around the point
const dLon = 79 / (111_320 * Math.cos((43.03 * Math.PI) / 180)), dLat = 79 / 111_320;
const square: [number, number][] = [[19.75, 43.03], [19.75 + dLon, 43.03], [19.75 + dLon, 43.03 + dLat], [19.75, 43.03 + dLat]];

describe("GEO parcel context", () => {
  it("no parcel open: nothing", () => expect(parcelContext(null, label)).toBeUndefined());

  it("an outline: its real area in m2 and ha, the 20 m satellite square, zones", () => {
    const c = parcelContext({ ...base, polygon: square }, label)!;
    const ha = polygonAreaHa(square);
    expect(c).toMatchObject({ crop: "Jabuka", municipality: "Bijelo Polje" });
    expect(c.parcel).toMatchObject({ povrsina_m2: Math.round(ha * 10_000), povrsina_ha: `${ha.toFixed(2).replace(".", ",")} ha`, satelitski_kvadrat: "20 x 20 m" });
    expect((c.parcel as { povrsina_ha: string }).povrsina_ha).toBe("0,62 ha");
    expect((c.parcel as { granica: string }).granica).toMatch(/^ucrtana, 4 uglova/);
  });

  it("no outline: says so with the button, no area", () => {
    const p = parcelContext(base, label)!.parcel as Record<string, unknown>;
    expect(p.granica).toMatch(/nije ucrtana.*Označi granice/);
    expect(p.povrsina_m2).toBeUndefined();
    expect(p.zone).toMatch(/nema zona/);
  });
});

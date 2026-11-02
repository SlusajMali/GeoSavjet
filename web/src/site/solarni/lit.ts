// The cells that pass the user's conditions, taken from the real 100 m layers (yield, slope, elevation, land cover, protected areas), and the
// precise outline of a site built from those cells. Nothing here is drawn by hand: every lit pixel is a real cell of the grid.
import proj4 from "proj4";
import { cellToBoundary, latLngToCell } from "h3-js";
import type { Feature, FeatureCollection, MultiLineString } from "geojson";
import { decodeYield } from "../../analysis/solar";
import type { RasterMeta, TerrainPlanes } from "./data";
import type { Constraints } from "./model";
import { RAMP, YIELD_DOMAIN, rampAt } from "./ramp";
import { pixelOf, renderGrid, type RenderedGrid } from "./yieldRaster";

const toUtm = proj4("EPSG:4326", "EPSG:32634");
const toLonLat = proj4("EPSG:32634", "EPSG:4326");
const ease = (t: number) => 1 - Math.pow(1 - t, 4); // out-quart, close to cubic-bezier(.23,1,.32,1)

/** Draw polygons (rings of [lon, lat]) onto a grid-sized canvas and read back which cells they cover. */
export function rasterizeRings(rings: number[][][][], meta: RasterMeta): Uint8Array {
  const c = document.createElement("canvas");
  c.width = meta.width;
  c.height = meta.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  for (const poly of rings) {
    ctx.beginPath();
    for (const ring of poly) {
      ring.forEach(([lon, lat], i) => {
        const [x, y] = toUtm.forward([lon, lat]);
        const px = (x - meta.x0) / meta.cell_m, py = (meta.y1 - y) / meta.cell_m;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  const d = ctx.getImageData(0, 0, meta.width, meta.height).data;
  const out = new Uint8Array(meta.width * meta.height);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return out;
}

export function ringsOfGeo(fc: FeatureCollection): number[][][][] {
  const out: number[][][][] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    if (g.type === "Polygon") out.push(g.coordinates);
    else if (g.type === "MultiPolygon") out.push(...g.coordinates);
  }
  return out;
}

export function hexRings(ids: string[]): number[][][][] {
  return ids.map((id) => [(cellToBoundary(id, true) as number[][]).concat([cellToBoundary(id, true)[0] as number[]])]);
}

export interface LitInputs {
  yieldBytes: Uint8Array;
  terrain: TerrainPlanes;
  meta: RasterMeta;
  /** 1 = inside a protected area (rasterised once) */
  protMask: Uint8Array;
}

const COVER_KEY: Record<number, keyof Constraints["covers"]> = { 6: "bare", 3: "grass", 2: "shrub", 4: "crop" };

/** One byte per cell: the yield byte where the cell passes every cell-level condition and sits in a hexagon that passed the rest, else 255. */
export function litBytes(inp: LitInputs, k: Constraints, hexMask: Uint8Array, minYield: number): Uint8Array {
  const { yieldBytes, terrain, meta, protMask } = inp;
  const yOk = new Uint8Array(256), cOk = new Uint8Array(256);
  for (let b = 0; b < 256; b++) {
    const v = decodeYield(b, meta);
    yOk[b] = v !== null && v >= minYield ? 1 : 0;
    const key = COVER_KEY[b];
    cOk[b] = key && k.covers[key] ? 1 : 0;
  }
  const maxSlope = k.maxSlopeDeg * 2, maxElev = k.maxElevM / 10;
  const out = new Uint8Array(yieldBytes.length).fill(255);
  for (let i = 0; i < out.length; i++) {
    if (!hexMask[i]) continue;
    const y = yieldBytes[i], s = terrain.slope[i], e = terrain.elevation[i];
    if (!yOk[y] || s === 255 || s > maxSlope || e === 255 || e > maxElev || !cOk[terrain.cover[i]]) continue;
    if (k.excludeProtected && protMask[i]) continue;
    out[i] = y;
  }
  return out;
}

export interface LitPicture {
  grid: RenderedGrid;
  /** the lit cells as a bitmap: yield colour inside, a clear ink edge on the border of every group of cells */
  bitmap: HTMLCanvasElement;
  count: number;
}

/** Render the lit cells onto the lon/lat picture: soft fill in the yield colour, one hard pixel of ink along the outer edge. */
export async function litPicture(bytes: Uint8Array, meta: RasterMeta): Promise<LitPicture> {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let b = 0; b < 255; b++) {
    const v = decodeYield(b, meta);
    if (v === null) continue;
    const [r, g, bl] = rampAt((v - YIELD_DOMAIN[0]) / (YIELD_DOMAIN[1] - YIELD_DOMAIN[0]));
    lut.set([r, g, bl, 255], b * 4);
  }
  const grid = await renderGrid(bytes, meta, lut, 1500);
  const { img, outW, outH } = grid;
  const a = new Uint8Array(outW * outH);
  let count = 0;
  for (let i = 0; i < a.length; i++) if (img.data[i * 4 + 3]) { a[i] = 1; count++; }
  const d = img.data;
  for (let j = 0; j < outH; j++) {
    for (let i = 0; i < outW; i++) {
      const p = j * outW + i;
      if (!a[p]) continue;
      const edge = i === 0 || j === 0 || i === outW - 1 || j === outH - 1 || !a[p - 1] || !a[p + 1] || !a[p - outW] || !a[p + outW];
      const o = p * 4;
      if (edge) { d[o] = 232; d[o + 1] = 238; d[o + 2] = 243; d[o + 3] = 255; } else d[o + 3] = 80;
    }
  }
  const bitmap = document.createElement("canvas");
  bitmap.width = outW;
  bitmap.height = outH;
  bitmap.getContext("2d")!.putImageData(img, 0, 0);
  void RAMP;
  return { grid, bitmap, count };
}

/** Real cell edges of the lit cells that fall inside one hexagon: the footprint of the site, as lon/lat line segments. */
export function footprint(hexId: string, lit: Uint8Array, meta: RasterMeta): Feature<MultiLineString> {
  const ring = cellToBoundary(hexId, true) as number[][];
  const us = ring.map(([lon, lat]) => toUtm.forward([lon, lat]));
  const xs = us.map((p) => p[0]), ys = us.map((p) => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - meta.x0) / meta.cell_m)), c1 = Math.min(meta.width - 1, Math.floor((Math.max(...xs) - meta.x0) / meta.cell_m));
  const r0 = Math.max(0, Math.floor((meta.y1 - Math.max(...ys)) / meta.cell_m)), r1 = Math.min(meta.height - 1, Math.floor((meta.y1 - Math.min(...ys)) / meta.cell_m));
  const w = c1 - c0 + 1, h = r1 - r0 + 1;
  const inHex = new Uint8Array(w * h);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (lit[r * meta.width + c] === 255) continue;
      const [lon, lat] = toLonLat.forward([meta.x0 + (c + 0.5) * meta.cell_m, meta.y1 - (r + 0.5) * meta.cell_m]);
      if (latLngToCell(lat, lon, 8) === hexId) inHex[(r - r0) * w + (c - c0)] = 1;
    }
  }
  const at = (c: number, r: number) => c >= 0 && r >= 0 && c < w && r < h && inHex[r * w + c] === 1;
  const lines: number[][][] = [];
  const pt = (c: number, r: number): number[] => toLonLat.forward([meta.x0 + (c + c0) * meta.cell_m, meta.y1 - (r + r0) * meta.cell_m]);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (!at(c, r)) continue;
      if (!at(c, r - 1)) lines.push([pt(c, r), pt(c + 1, r)]);
      if (!at(c, r + 1)) lines.push([pt(c, r + 1), pt(c + 1, r + 1)]);
      if (!at(c - 1, r)) lines.push([pt(c, r), pt(c, r + 1)]);
      if (!at(c + 1, r)) lines.push([pt(c + 1, r), pt(c + 1, r + 1)]);
    }
  }
  return { type: "Feature", properties: { id: hexId }, geometry: { type: "MultiLineString", coordinates: lines } };
}

/**
 * The wave. A canvas the map shows as a layer: the old lit cells are replaced by the new ones along a ring that grows from the chosen spot,
 * and the cells under the ring front are tinted sun yellow for a moment. Same bitmap data, no invented shapes. Reduced motion: one draw.
 */
export class LitWave {
  readonly canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private cur: LitPicture | null = null;
  private raf = 0;
  private front = document.createElement("canvas");
  /** called with true when frames start and false after the last frame, so the map can poll the canvas only while it moves */
  constructor(private onPlay: (on: boolean) => void) {
    this.ctx = this.canvas.getContext("2d")!;
  }

  get picture(): LitPicture | null {
    return this.cur;
  }

  size(p: LitPicture): void {
    if (this.canvas.width !== p.grid.outW || this.canvas.height !== p.grid.outH) {
      this.canvas.width = this.front.width = p.grid.outW;
      this.canvas.height = this.front.height = p.grid.outH;
    }
  }

  show(next: LitPicture, origin: [number, number] | null, reduced: boolean, ms = 1100): void {
    cancelAnimationFrame(this.raf);
    const prev = this.cur;
    this.cur = next;
    this.size(next);
    const { outW, outH } = next.grid;
    const draw = (t: number): void => {
      const { ctx } = this;
      ctx.clearRect(0, 0, outW, outH);
      if (t >= 1 || !origin) {
        ctx.drawImage(next.bitmap, 0, 0);
        return;
      }
      const [ox, oy] = pixelOf(next.grid, origin[0], origin[1]);
      const far = Math.hypot(Math.max(ox, outW - ox), Math.max(oy, outH - oy));
      const r = ease(t) * far, band = Math.max(18, far * 0.05);
      if (prev) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, outW, outH);
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.clip("evenodd");
        ctx.drawImage(prev.bitmap, 0, 0);
        ctx.restore();
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(next.bitmap, 0, 0);
      ctx.restore();
      // the tint along the front: only real lit cells inside the band
      const f = this.front.getContext("2d")!;
      f.globalCompositeOperation = "source-over";
      f.clearRect(0, 0, outW, outH);
      f.save();
      f.beginPath();
      f.arc(ox, oy, r, 0, Math.PI * 2);
      f.arc(ox, oy, Math.max(0, r - band), 0, Math.PI * 2, true);
      f.clip("evenodd");
      f.drawImage(next.bitmap, 0, 0);
      f.restore();
      f.globalCompositeOperation = "source-in";
      f.fillStyle = "rgba(248,216,74,.95)";
      f.fillRect(0, 0, outW, outH);
      ctx.drawImage(this.front, 0, 0);
    };
    if (reduced || !origin) {
      draw(1);
      this.onPlay(true);
      requestAnimationFrame(() => requestAnimationFrame(() => this.onPlay(false)));
      return;
    }
    const t0 = performance.now();
    this.onPlay(true);
    const step = (now: number): void => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms));
      draw(t);
      if (t < 1) this.raf = requestAnimationFrame(step);
      else requestAnimationFrame(() => requestAnimationFrame(() => this.onPlay(false)));
    };
    this.raf = requestAnimationFrame(step);
  }
}

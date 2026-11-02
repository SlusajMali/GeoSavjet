// Turns the 100 m yield grid (EPSG:32634, one byte per cell) into a lon/lat picture MapLibre can place as an image source.
import proj4 from "proj4";
import { decodeYield } from "../../analysis/solar";
import type { RasterMeta } from "./data";
import { SLOPE_DOMAIN, YIELD_DOMAIN, rampAt } from "./ramp";

proj4.defs("EPSG:32634", "+proj=utm +zone=34 +datum=WGS84 +units=m +no_defs");
const toUtm = proj4("EPSG:4326", "EPSG:32634");
const toLonLat = proj4("EPSG:32634", "EPSG:4326");

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const mercLat = (y: number) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;

export interface RasterImage {
  url: string;
  /** corner coordinates [lon, lat]: top-left, top-right, bottom-right, bottom-left */
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Index of the 100 m cell that holds a lon/lat point, or -1 outside the grid. */
export function gridIndex(lon: number, lat: number, meta: RasterMeta): number {
  const [x, y] = toUtm.forward([lon, lat]);
  const col = Math.floor((x - meta.x0) / meta.cell_m);
  const row = Math.floor((meta.y1 - y) / meta.cell_m);
  return col < 0 || row < 0 || col >= meta.width || row >= meta.height ? -1 : row * meta.width + col;
}

export async function buildYieldImage(bytes: Uint8Array, meta: RasterMeta, outW = 1500): Promise<RasterImage> {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let b = 0; b < 256; b++) {
    const v = decodeYield(b, meta);
    if (v === null) continue;
    const [r, g, bl] = rampAt((v - YIELD_DOMAIN[0]) / (YIELD_DOMAIN[1] - YIELD_DOMAIN[0]));
    lut.set([r, g, bl, 235], b * 4);
  }
  return buildGridImage(bytes, meta, lut, outW);
}

/** Slope plane (byte = degrees * 2) as light ink whose opacity grows with the slope. Flat ground stays clear. */
export async function buildSlopeImage(bytes: Uint8Array, meta: RasterMeta, outW = 1500): Promise<RasterImage> {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let b = 0; b <= 120; b++) {
    const deg = b / 2;
    const t = Math.max(0, Math.min(1, (deg - SLOPE_DOMAIN[0]) / (SLOPE_DOMAIN[1] - SLOPE_DOMAIN[0])));
    lut.set([232, 238, 243, Math.round(t * 215)], b * 4);
  }
  return buildGridImage(bytes, meta, lut, outW);
}

async function buildGridImage(bytes: Uint8Array, meta: RasterMeta, lut: Uint8ClampedArray, outW: number): Promise<RasterImage> {
  const xMax = meta.x0 + meta.width * meta.cell_m;
  const yMin = meta.y1 - meta.height * meta.cell_m;
  // lon/lat box that contains the whole grid
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    for (const [x, y] of [[meta.x0 + f * (xMax - meta.x0), meta.y1], [meta.x0 + f * (xMax - meta.x0), yMin], [meta.x0, yMin + f * (meta.y1 - yMin)], [xMax, yMin + f * (meta.y1 - yMin)]]) {
      const [lon, lat] = toLonLat.forward([x, y]);
      w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
    }
  }
  const my0 = mercY(n), my1 = mercY(s);
  const outH = Math.round((outW * ((my0 - my1) * 180) / Math.PI) / (e - w));
  // exact projection on a coarse lattice, bilinear in between (the transform is smooth over a few km)
  const STEP = 24;
  const gx = Math.ceil(outW / STEP) + 1, gy = Math.ceil(outH / STEP) + 1;
  const lx = new Float64Array(gx * gy), ly = new Float64Array(gx * gy);
  for (let j = 0; j < gy; j++) {
    const lat = mercLat(my0 + ((my1 - my0) * Math.min(j * STEP, outH)) / outH);
    for (let i = 0; i < gx; i++) {
      const lon = w + ((e - w) * Math.min(i * STEP, outW)) / outW;
      const [x, y] = toUtm.forward([lon, lat]);
      lx[j * gx + i] = x;
      ly[j * gx + i] = y;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(outW, outH);
  const px = img.data;
  for (let j = 0; j < outH; j++) {
    const fj = j / STEP, j0 = Math.floor(fj), tj = fj - j0;
    for (let i = 0; i < outW; i++) {
      const fi = i / STEP, i0 = Math.floor(fi), ti = fi - i0;
      const a = j0 * gx + i0, b = a + 1, c = a + gx, d = c + 1;
      const x = (lx[a] * (1 - ti) + lx[b] * ti) * (1 - tj) + (lx[c] * (1 - ti) + lx[d] * ti) * tj;
      const y = (ly[a] * (1 - ti) + ly[b] * ti) * (1 - tj) + (ly[c] * (1 - ti) + ly[d] * ti) * tj;
      const col = Math.floor((x - meta.x0) / meta.cell_m);
      const row = Math.floor((meta.y1 - y) / meta.cell_m);
      if (col < 0 || row < 0 || col >= meta.width || row >= meta.height) continue;
      const k = bytes[row * meta.width + col] * 4;
      const o = (j * outW + i) * 4;
      px[o] = lut[k]; px[o + 1] = lut[k + 1]; px[o + 2] = lut[k + 2]; px[o + 3] = lut[k + 3];
    }
    if (j % 200 === 199) await tick();
  }
  ctx.putImageData(img, 0, 0);
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  return { url: URL.createObjectURL(blob), coordinates: [[w, n], [e, n], [e, s], [w, s]] };
}

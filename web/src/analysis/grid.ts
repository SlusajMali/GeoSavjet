import proj4 from "proj4";

/** A score grid cut from the UTM 34N analysis grid (row 0 is the northern edge). */
export interface GridInfo {
  x0: number; // west edge, metres
  y1: number; // north edge, metres
  cell_m: number;
  width: number;
  height: number;
}

/** Cell value meaning "no data" in the .bin files (sea, lakes, outside the municipality). */
export const NODATA = 255;

const UTM34 = "+proj=utm +zone=34 +datum=WGS84 +units=m +no_defs";
const utm = proj4(UTM34, "WGS84");

export type LonLat = [number, number];

export function utmToLonLat(x: number, y: number): LonLat {
  return utm.forward([x, y]) as LonLat;
}

export function lonLatToUtm(lon: number, lat: number): [number, number] {
  return utm.inverse([lon, lat]) as [number, number];
}

export function cellToLonLat(g: GridInfo, row: number, col: number): LonLat {
  return utmToLonLat(g.x0 + (col + 0.5) * g.cell_m, g.y1 - (row + 0.5) * g.cell_m);
}

export function lonLatToCell(g: GridInfo, lon: number, lat: number): { row: number; col: number } | null {
  const [x, y] = lonLatToUtm(lon, lat);
  const col = Math.floor((x - g.x0) / g.cell_m);
  const row = Math.floor((g.y1 - y) / g.cell_m);
  if (col < 0 || row < 0 || col >= g.width || row >= g.height) return null;
  return { row, col };
}

/** Image corners as MapLibre wants them: top-left, top-right, bottom-right, bottom-left. */
export function cornersLonLat(g: GridInfo): [LonLat, LonLat, LonLat, LonLat] {
  const east = g.x0 + g.width * g.cell_m;
  const south = g.y1 - g.height * g.cell_m;
  return [
    utmToLonLat(g.x0, g.y1),
    utmToLonLat(east, g.y1),
    utmToLonLat(east, south),
    utmToLonLat(g.x0, south),
  ];
}

export function scoreAt(g: GridInfo, scores: Uint8Array, lon: number, lat: number): number | null {
  const cell = lonLatToCell(g, lon, lat);
  if (!cell) return null;
  const v = scores[cell.row * g.width + cell.col];
  return v === NODATA ? null : v;
}

/**
 * Connected groups of good cells (4-neighbours, like the Python build), numbered 1..count in
 * row-major order of their first cell. 0 = not part of any zone. With blockCells > 0 a group never crosses
 * the edge of a blockCells x blockCells block counted from row 0 / col 0 (zone_block_cells in the municipality
 * file, data-prep/geosavjet/zones.py label_blocks), so a large good area is split into small clickable zones.
 * The build decides "good" on the same rounded scores, so both find the same zones.
 */
export function labelZones(g: GridInfo, scores: Uint8Array, threshold: number, blockCells = 0): { labels: Int32Array; count: number } {
  return labelCells(g, (i) => scores[i] !== NODATA && scores[i] >= threshold, blockCells);
}

/** labelZones with any test for a "good" cell (model v2: class S1 or S2, analysis/classes.ts labelClassZones). */
export function labelCells(g: GridInfo, good: (i: number) => boolean, blockCells = 0): { labels: Int32Array; count: number } {
  const { width, height } = g;
  const labels = new Int32Array(width * height);
  const stack = new Int32Array(width * height);
  const b = blockCells > 0 ? blockCells : Math.max(width, height) + 1;
  let count = 0;

  for (let start = 0; start < labels.length; start++) {
    if (labels[start] !== 0 || !good(start)) continue;
    count++;
    let top = 0;
    stack[top++] = start;
    labels[start] = count;
    while (top > 0) {
      const i = stack[--top];
      const row = (i / width) | 0;
      const col = i - row * width;
      // a neighbour across a block edge (row or col a multiple of b) is never joined
      if (row > 0 && row % b !== 0 && labels[i - width] === 0 && good(i - width)) { labels[i - width] = count; stack[top++] = i - width; }
      if (row < height - 1 && (row + 1) % b !== 0 && labels[i + width] === 0 && good(i + width)) { labels[i + width] = count; stack[top++] = i + width; }
      if (col > 0 && col % b !== 0 && labels[i - 1] === 0 && good(i - 1)) { labels[i - 1] = count; stack[top++] = i - 1; }
      if (col < width - 1 && (col + 1) % b !== 0 && labels[i + 1] === 0 && good(i + 1)) { labels[i + 1] = count; stack[top++] = i + 1; }
    }
  }
  return { labels, count };
}

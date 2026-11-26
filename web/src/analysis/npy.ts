// Minimal NPY v1/v2 reader for the uint16 C-order arrays Planetary Computer returns from its bbox endpoint. No library.

export function parseNpy(buf: ArrayBuffer): { shape: number[]; data: Uint16Array } {
  const b = new Uint8Array(buf);
  if (b.length < 10 || b[0] !== 0x93 || String.fromCharCode(...b.slice(1, 6)) !== "NUMPY") throw new Error("not an NPY file");
  const v = new DataView(buf);
  const major = b[6];
  if (major < 1 || major > 3) throw new Error("unsupported NPY version");
  const headLen = major === 1 ? v.getUint16(8, true) : v.getUint32(8, true);
  const start = (major === 1 ? 10 : 12) + headLen;
  const head = new TextDecoder().decode(b.slice(major === 1 ? 10 : 12, start));
  if (!/'descr':\s*'<u2'/.test(head) || /'fortran_order':\s*True/.test(head)) throw new Error("unsupported NPY layout");
  const m = /'shape':\s*\(([^)]*)\)/.exec(head);
  const shape = m ? m[1].split(",").map((s) => s.trim()).filter(Boolean).map(Number) : [];
  const n = shape.reduce((a, c) => a * c, 1);
  if (!shape.length || shape.some((d) => !Number.isInteger(d) || d < 1) || b.length - start < n * 2) throw new Error("bad NPY shape or short body");
  // copy: the body offset is not always 2-byte aligned
  return { shape, data: new Uint16Array(buf.slice(start, start + n * 2)) };
}

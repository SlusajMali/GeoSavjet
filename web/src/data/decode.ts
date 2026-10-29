/**
 * Unpack gzip bytes with the browser's built-in DecompressionStream (no library needed).
 * Some servers (Vite's included) send *.gz files with a "Content-Encoding: gzip" header, so the browser
 * has already unpacked them. A gzip file starts with the bytes 1f 8b; a score grid never does
 * (scores are 0..100 or 255), so anything else is returned as it is.
 */
export async function gunzip(packed: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(packed);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

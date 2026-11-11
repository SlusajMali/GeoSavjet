// Which method section racun.html shows: ?s=<segment> first, then the section that holds the #anchor of the address
// (racun.html#sp-model opens Solarni), else the first section (agriculture).
export function pickSegment(search: string, hashSection: string | null | undefined, segments: string[]): string {
  const q = new URLSearchParams(search).get("s");
  if (q && segments.includes(q)) return q;
  if (hashSection && segments.includes(hashSection)) return hashSection;
  return segments[0] ?? "poljoprivreda";
}

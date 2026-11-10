import { describe, expect, it } from "vitest";
import type { LabFile, LabSite } from "../../analysis/waterlive";
import { BACT_LABEL, BACT_NONE, bacteriaHtml, fmtCount } from "./bacteria";

const site = (id: string, values: LabSite["values"], dates = "22/06-19/11"): LabSite => ({
  id, no: 1, group: "coastal", name: "Mirišta", water: "Luštica", lonlat: [18.5, 42.4], classes: {}, values, dates, pages: [119],
});

const lab = (sites: LabSite[], limit: Record<string, number> | null = null): LabFile => ({
  year: 2025, source: {}, legend: {}, note: "", generated: "2026-11-10",
  params: {
    ecoli: { label: "E. coli", unit: "u 100 ml" }, entero: { label: "Crijevne enterokoke", unit: "u 100 ml" },
    coli_total: { label: "Ukupne koliformne bakterije", unit: "u 100 ml" }, o2: { label: "Rastvoreni kiseonik", unit: "mg/l" },
  },
  sampling: { series: [], count: 4, text: "" },
  bacteria: { keys: ["ecoli", "entero", "coli_faecal", "coli_total", "count_total"], limit, note: "", sites: sites.map((s) => s.id) },
  sites,
});

describe("bacteria block", () => {
  it("renders a value with its unit, the sampling period and the source label", () => {
    const s = site("cw_mirista", { ecoli: { min: 161, mean: 231, max: 314 }, coli_total: { min: 352, mean: 796, max: 1262 } });
    const html = bacteriaHtml([s], lab([s]));
    expect(html).toContain("E. coli <i>u 100 ml</i>");
    expect(html).toContain("<td>161</td><td>231</td><td>314</td>");
    expect(html).toContain("1 262");
    expect(html).toContain("od 22. 6. do 19. 11. 2025.");
    expect(html).toContain(BACT_LABEL);
    // only published parameters: entero was not given for this site, so it is not shown at all
    expect(html).not.toContain("Crijevne enterokoke");
    // no limit stored -> no limit column and no typed-in number
    expect(html).not.toContain("granica</th>");
    expect(html).not.toContain(BACT_NONE);
  });

  it("says the same plain sentence for a site without counts, sea or lake, and never fills a value", () => {
    const sea = site("tw_x", { o2: { min: 7, mean: 8, max: 9 } });
    const lake = { ...site("skadar_x", { o2: { min: 7, mean: 8, max: 9 } }), group: "lake" as const };
    const a = bacteriaHtml([sea], lab([sea]));
    const b = bacteriaHtml([lake], lab([lake]));
    const none = bacteriaHtml([], lab([]));
    for (const h of [a, b, none]) {
      expect(h).toContain(`<p class="ev-none bact-none">${BACT_NONE}</p>`);
      expect(h).not.toContain("<td>");
    }
    expect(a).toBe(b);
    expect(a).toBe(none);
  });

  it("shows a limit only when the file stores one", () => {
    const s = site("cw_x", { ecoli: { min: 6, mean: 30, max: 64 } });
    expect(bacteriaHtml([s], lab([s], { ecoli: 500 }))).toContain("<td>500</td>");
  });

  it("adds nothing when the lab file did not load (the caller already says so)", () => {
    expect(bacteriaHtml([], null)).toBe("");
  });

  it("formats counts without inventing values", () => {
    expect(fmtCount(13000)).toBe("13 000");
    expect(fmtCount(31)).toBe("31");
    expect(fmtCount({ lt: 2 })).toBe("<2");
    expect(fmtCount(null)).toBe("nije objavljeno");
    expect(fmtCount(Number.NaN)).toBe("nije objavljeno");
  });
});

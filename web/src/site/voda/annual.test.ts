import { describe, expect, it } from "vitest";
import type { LabFile, LabSite } from "../../analysis/waterlive";
import { annualHtml } from "./annual";

const site = (name: string): LabSite => ({
  id: "x", no: 1, group: "river", name, water: "<b>Lim</b>", lonlat: [19, 42], classes: {}, pages: [1],
  values: { o2: { min: 8, mean: 9, max: 10 } }, overall: { hs: null, es: "D", spec: null },
});
const lab: LabFile = {
  year: 2025, generated: "2026-11-10", note: "",
  source: { name: "Izvještaj <script>", url: "https://x.test/?a=1&b=\"2\"", published: "2026-04-06", permission: "uz saglasnost" },
  legend: { D: "dobar" },
  params: { o2: { label: "Kiseonik", unit: "mg/l" }, bod5: { label: "BPK5 (x)", unit: "mg/l" }, ph: { label: "pH", unit: "" }, tpo4: { label: "Fosfati", unit: "mg/l" }, no3: { label: "Nitrati", unit: "mg/l" } },
  sampling: { series: ["01.06-02.06.2025"], count: 1, text: "" },
  sites: [site("<img src=x onerror=alert(1)>")],
};

describe("annualHtml", () => {
  const html = annualHtml(lab);
  it("escapes names, water and source text", () => {
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Lim</b>");
    expect(html).toContain("&lt;img");
    expect(html).toContain("&quot;2&quot;");
  });
  it("shows the publication date as d. m. yyyy.", () => {
    expect(html).toContain("objavljen 6. 4. 2026.");
    expect(html).not.toContain("2026-04-06");
  });
  it("says a class only where the report gives one", () => {
    expect(html).toContain("dobar");
  });
});

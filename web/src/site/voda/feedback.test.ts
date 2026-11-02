import { describe, expect, it } from "vitest";
import { exportText, makeObservation, mailtoHref, MAX_TEXT, type Observation } from "./feedback";

const ok = { body: "m_budva", bodyLabel: "More: Budva", month: "2026-08", category: "pjena" as const, text: "  Pjena   uz plažu\nsjeverno od Slovenske. " };

describe("makeObservation", () => {
  it("cleans the text and keeps the fields", () => {
    const o = makeObservation(ok, new Date("2026-09-01T10:00:00Z")) as Observation;
    expect(o.text).toBe("Pjena uz plažu sjeverno od Slovenske.");
    expect(o.at).toBe("2026-09-01T10:00:00.000Z");
    expect(o.category).toBe("pjena");
  });
  it("refuses a missing body, a bad month and an empty text", () => {
    expect(makeObservation({ ...ok, body: "" })).toHaveProperty("error");
    expect(makeObservation({ ...ok, month: "2026-13" })).toHaveProperty("error");
    expect(makeObservation({ ...ok, text: "  " })).toHaveProperty("error");
  });
  it("cuts a very long text", () => {
    const o = makeObservation({ ...ok, text: "a".repeat(5000) }) as Observation;
    expect(o.text.length).toBe(MAX_TEXT);
  });
});

describe("export", () => {
  it("is empty for no notes and marks the demo otherwise", () => {
    expect(exportText([])).toBe("");
    const o = makeObservation(ok) as Observation;
    const t = exportText([o]);
    expect(t).toContain("DEMO");
    expect(t).toContain("More: Budva, august 2026., pjena ili ulje na površini");
    expect(mailtoHref([o]).startsWith("mailto:?subject=")).toBe(true);
  });
});

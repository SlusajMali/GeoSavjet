import { describe, expect, it } from "vitest";
import type { DiaryEntry } from "../data/diary";
import { groupByMonth, shortDay } from "./mp-diary";

const e = (id: string, date: string, kind: DiaryEntry["kind"]): DiaryEntry => ({ id, parcelId: "p", date, kind, createdAt: "", updatedAt: "" });

describe("diary list", () => {
  const all = [e("a", "2026-05-15", "navodnjavanje"), e("b", "2026-05-13", "prskanje"), e("c", "2026-04-28", "đubrenje")];
  it("groups by month in the order given, with a Bosnian month title", () => {
    const g = groupByMonth(all, "sve");
    expect(g.map((x) => x.title)).toEqual(["maj 2026", "april 2026"]);
    expect(g[0].entries.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("filters by kind and drops empty months", () => {
    expect(groupByMonth(all, "prskanje").map((x) => x.title)).toEqual(["maj 2026"]);
    expect(groupByMonth(all, "berba")).toEqual([]);
  });
  it("short day label is the full weekday plus day and month number", () => {
    expect(shortDay("2026-05-15")).toBe("petak, 15. 5.");
  });
});

import { describe, expect, it } from "vitest";
import type { Criterion } from "../data/suitability";
import {
  cellText,
  classBand,
  criterionLabel,
  EXCLUDED_LINE,
  limitingLine,
  MASK_LABELS,
  MASK_REASONS,
  ratingRows,
} from "./classes";
import { scoreBand } from "./templates";

const CRITERIA: Criterion[] = [
  { code: 11, id: "slope", label_bs: "nagib terena" },
  { code: 5, id: "frost", label_bs: "kasni proljećni mraz" },
  { code: 17, id: "forest", label_bs: "šuma, potrebno krčenje" },
];
const BAD = /—|undefined|NaN|zrak/;

describe("scoreBand (FAO classes on the index, plan 2026-12-06 Task B9)", () => {
  it("names the four classes", () => {
    expect(scoreBand(80)).toBe("vrlo pogodno");
    expect(scoreBand(60)).toBe("pogodno uz ograničenja");
    expect(scoreBand(30)).toBe("manje pogodno");
    expect(scoreBand(10)).toBe("nepogodno");
  });

  it("puts the edges where the build does: S1 above 75 after rounding, S2 from 50, S3 from 25", () => {
    expect([100, 76, 75.4, 75, 50, 49.6, 49.4, 25, 24.6, 24.4, 0].map(scoreBand)).toEqual([
      "vrlo pogodno", "vrlo pogodno", "pogodno uz ograničenja", "pogodno uz ograničenja", "pogodno uz ograničenja",
      "pogodno uz ograničenja", "manje pogodno", "manje pogodno", "manje pogodno", "nepogodno", "nepogodno"]);
  });
});

describe("classBand", () => {
  it("reads the class file codes; no data and masked have no band", () => {
    expect([1, 2, 3, 4].map(classBand)).toEqual(["vrlo pogodno", "pogodno uz ograničenja", "manje pogodno", "nepogodno"]);
    expect(classBand(0)).toBeNull();
    expect(classBand(255)).toBeNull();
    expect(classBand("S1")).toBe("vrlo pogodno");
    expect(classBand("S2")).toBe("pogodno uz ograničenja");
  });
});

describe("mask reason and label tables", () => {
  it("has the eight reason lines of the mask v2 build", () => {
    expect(MASK_REASONS).toEqual({
      1: "javno zelenilo", 2: "zgrada", 3: "groblje ili crkva", 4: "ustanova ili tehnički objekat", 5: "put ili pruga",
      6: "nacionalni park ili rezervat", 7: "gradsko građevinsko zemljište", 8: "satelit: voda, izgrađeno, snijeg ili močvara",
    });
  });

  it("has the six label lines", () => {
    expect(MASK_LABELS).toEqual({
      1: "seosko građevinsko zemljište", 2: "park prirode, spomenik prirode ili predio izuzetnih odlika", 3: "Emerald područje",
      4: "područje u postupku zaštite", 5: "manastir", 6: "zona zaštite izvorišta",
    });
  });
});

describe("criterionLabel", () => {
  it("finds the label from index.json by code or by id", () => {
    expect(criterionLabel(CRITERIA, 11)).toBe("nagib terena");
    expect(criterionLabel(CRITERIA, "forest")).toBe("šuma, potrebno krčenje");
  });
  it("has no label for code 0, null, an unknown code or a missing list", () => {
    expect(criterionLabel(CRITERIA, 0)).toBeNull();
    expect(criterionLabel(CRITERIA, null)).toBeNull();
    expect(criterionLabel(CRITERIA, 99)).toBeNull();
    expect(criterionLabel(undefined, 11)).toBeNull();
  });
});

describe("limitingLine", () => {
  it("names the limiting factor with its label from index.json", () => {
    expect(limitingLine(CRITERIA, "slope")).toBe("Najviše ograničava: nagib terena.");
    expect(limitingLine(CRITERIA, 17)).toBe("Najviše ograničava: šuma, potrebno krčenje.");
  });
  it("says nothing without a limit (an S1 zone, or an S2 zone where no single rating is below S1)", () => {
    expect(limitingLine(CRITERIA, null)).toBeNull();
    expect(limitingLine(CRITERIA, 0)).toBeNull();
  });
});

describe("cellText (point card content, no layout)", () => {
  const base = { cropLabel: "Vinova loza", score: null, cls: 0, limiting: 0, reason: 0, label: 0, excluded: false };

  it("a national park cell gets the national-park line and no score text", () => {
    const t = cellText({ ...base, reason: 6 }, CRITERIA);
    const all = [t.title, t.text ?? "", ...t.lines].join(" ");
    expect(all).toContain("Nacionalni park ili rezervat");
    expect(t.band).toBeNull();
    expect(all).not.toMatch(/pogodno|ocjena \d|od 100/);
  });

  it("every reason code gives its own line and never a score", () => {
    for (const code of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const t = cellText({ ...base, reason: code, score: null }, CRITERIA);
      expect(t.text?.toLowerCase()).toBe(`${MASK_REASONS[code]}.`);
      expect(t.band).toBeNull();
      expect(JSON.stringify(t)).not.toMatch(BAD);
    }
  });

  it("a cell of a crop excluded in this municipality says so", () => {
    const t = cellText({ ...base, score: 0, cls: 4, excluded: true }, CRITERIA);
    expect(t.title).toBe(`Vinova loza: ${EXCLUDED_LINE}.`);
    expect(EXCLUDED_LINE).toBe("isključeno za ovu kulturu");
    expect(t.band).toBeNull();
    expect(t.lines).toEqual([]);
  });

  it("a scored cell takes its band from the class file (worst factor), names the limit and adds the label line", () => {
    const t = cellText({ ...base, score: 80, cls: 2, limiting: 11, label: 3 }, CRITERIA);
    expect(t.band).toBe("pogodno uz ograničenja"); // the index alone would say S1
    expect(t.title).toBe("Vinova loza: pogodno uz ograničenja");
    expect(t.lines).toEqual(["Najviše ograničava: nagib terena.", "Emerald područje."]);
  });

  it("falls back to the score band when the cell has no class (v1 files)", () => {
    expect(cellText({ ...base, score: 80 }, CRITERIA).band).toBe("vrlo pogodno");
  });

  it("a canyon cell (canyon.bin.gz) says so instead of the general line", () => {
    const t = cellText({ ...base, canyon: true }, CRITERIA);
    expect(t.title).toBe("Ovdje nema ocjene za sadnju");
    expect(t.text).toBe("Nepristupačan kanjon.");
    expect(t.band).toBeNull();
  });

  it("a cell without score and without reason (sea, lake, outside) keeps the general line", () => {
    const t = cellText(base, CRITERIA);
    expect(t.title).toBe("Za ovu tačku nema procjene");
    expect(t.band).toBeNull();
  });
});

describe("ratingRows", () => {
  it("turns zone rating means (0..100) into labelled rows with FAO levels, skipping missing ones", () => {
    const rows = ratingRows({ slope: 90, frost: 70, forest: 30, aspect: null }, CRITERIA);
    expect(rows.map((r) => [r.key, r.label, r.value, r.level])).toEqual([
      ["slope", "Nagib terena", 0.9, "dobro"],
      ["frost", "Kasni proljećni mraz", 0.7, "uslovno"],
      ["forest", "Šuma, potrebno krčenje", 0.3, "slabo"],
    ]);
  });
  it("keeps the criterion id when index.json has no label for it", () => {
    expect(ratingRows({ ph: 100 }, CRITERIA)[0].label).toBe("ph");
  });
});

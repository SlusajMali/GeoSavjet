import { describe, expect, it } from "vitest";
import {
  BATHING_CLASS, beachHistory, beachSummary, centroidOfWkt, classWord, compactSeries, fmtLab, hydroSummary, labSitesFor, localNowMs, newSince, normaliseBeach,
  normaliseCalendar, normaliseRound, parseZhmsSeries, seasonState, tally, zhmsTime, type LabFile, type Links,
} from "./waterlive";

// shapes copied from the real answers (2026-11-10), trimmed
const CAL = { data: [{ id: 10, tekst: "10 (28.09.2026. - 30.09.2026.)" }, { id: 1, tekst: "1 (25.05.2026. - 27.05.2026.)" }, { id: -2026, tekst: "za sezonu" }], odabraniKalendar: 10 };
const ROUND = {
  ukupno: 2,
  mjerenja: [
    { id: 62, naziv: "Rose", geometrija: "POLYGON ((18.55 42.42, 18.56 42.42, 18.56 42.43, 18.55 42.43, 18.55 42.42))", plaza: "ROSE", opstina: "Herceg Novi", kalendar: 10, vrijemeUzorkovanja: "29.09.2026. 10:56", datumUzorkovanja: "29.09.2026", ocjena: "Odlična", tezina: 1 },
    { id: 63, naziv: "Dobreč", geometrija: "", plaza: null, opstina: "Herceg Novi", kalendar: 10, vrijemeUzorkovanja: "29.09.2026. 11:20", datumUzorkovanja: "29.09.2026", ocjena: "Zadovoljavajuća", tezina: 3 },
    { id: 64, naziv: "Broken", tezina: 9, datumUzorkovanja: "x" },
  ],
};
const BEACH = {
  mjerenja: [
    { id: 62, kalendar: 10, vrijemeUzorkovanja: "29.09.2026. 10:56", datumUzorkovanja: "29.09.2026.", tezina: 1, temperaturaVazduha: 26.0, temperaturaMora: 21.9, salinitet: 38.0, vremenskePrilike: "bez oblaka", vjetarSmjer: "SI", vjetarIntenzitet: "slab", talasi: "formiraju se manji talasi", kisaDanPrijeUzorkovanja: "Bez kiše", kisaNaDanUzorkovanja: "Bez kiše", komentar: "", ponovna: [] },
    { id: 62, kalendar: 9, vrijemeUzorkovanja: "15.09.2026. 08:12", datumUzorkovanja: "15.09.2026.", tezina: 3, temperaturaMora: 23.2, salinitet: 33.5, komentar: " ", ponovna: [{ datumUzorkovanja: "17.09.2026.", tezina: 1 }] },
  ],
};
const ZHMS = `<script> var Data_h= {G1:{V:[
[1794261600000,14.00],
[1794265200000,16.00],
],Tv:[
[1794261600000,9.70],
[1794265200000,9.75],
]}};
 var Data_m= {G1:{V:[
[1794264300000,15.00],
[1794265200000,16.50],
]}};</script>`;

describe("Morsko dobro normalisers", () => {
  it("reads the rounds of a season with ISO dates and drops the season entry", () => {
    expect(normaliseCalendar(CAL)).toEqual([{ rb: 1, from: "2026-05-25", to: "2026-05-27" }, { rb: 10, from: "2026-09-28", to: "2026-09-30" }]);
    expect(normaliseCalendar(null)).toEqual([]);
  });
  it("keeps the official class (tezina) and date of each beach, skips broken rows", () => {
    const r = normaliseRound(ROUND);
    expect(r.results).toEqual({ "62": ["2026-09-29", "10:56", 1], "63": ["2026-09-29", "11:20", 3] });
    expect(r.beaches.map((b) => b.id)).toEqual([62, 63]);
    expect(r.beaches[0].c).toEqual([18.555, 42.425]);
    expect(r.beaches[1].c).toBeNull();
    expect(BATHING_CLASS[3]).toBe("Zadovoljavajuća");
  });
  it("reads every sample of one beach, oldest first, with re-sampling", () => {
    const s = normaliseBeach(BEACH);
    expect(s.map((x) => x.date)).toEqual(["2026-09-15", "2026-09-29"]);
    expect(s[1]).toMatchObject({ cls: 1, sea: 21.9, sal: 38, wind: "SI slab", comment: null });
    expect(s[0].resampled).toEqual([{ date: "2026-09-17", cls: 1 }]);
    expect(s[0].air).toBeNull();
  });
  it("centroid of a WKT polygon ignores the closing vertex", () => {
    expect(centroidOfWkt("POLYGON ((0 0, 2 0, 2 2, 0 2, 0 0))")).toEqual([1, 1]);
    expect(centroidOfWkt("garbage")).toBeNull();
  });
});

describe("season state", () => {
  const rounds = normaliseCalendar(CAL);
  it("estimates the next round 14 days after the last one while the season runs", () => {
    const s = seasonState([{ rb: 1, from: "2026-05-25", to: "2026-05-27" }], 2026, "2026-06-01");
    expect(s.ended).toBe(false);
    expect(s.nextEstimate).toBe("2026-06-08");
  });
  it("says the season ended after the last autumn round and gives no estimate", () => {
    const s = seasonState(rounds, 2026, "2026-11-10");
    expect(s.ended).toBe(true);
    expect(s.nextEstimate).toBeNull();
    expect(s.last?.rb).toBe(10);
  });
  it("before the first round of a year: not started", () => {
    expect(seasonState([], 2027, "2027-04-02")).toMatchObject({ notStarted: true, ended: false, last: null });
  });
});

describe("tally and history", () => {
  it("counts beaches per class, optionally only some beaches", () => {
    const res = normaliseRound(ROUND).results;
    expect(tally(res)).toEqual({ 0: 0, 1: 1, 2: 0, 3: 1, 4: 0 });
    expect(tally(res, new Set(["63"]))).toEqual({ 0: 0, 1: 0, 2: 0, 3: 1, 4: 0 });
  });
  it("collects the results of one beach over all years, oldest first", () => {
    const years = { "2025": { rounds: [], season: {}, r: { "1": { "62": ["2025-06-03", "08:00", 2] as [string, string, number] } } }, "2026": { rounds: [], season: {}, r: { "10": { "62": ["2026-09-29", "10:56", 1] as [string, string, number] } } } };
    expect(beachHistory({ years }, 62).map((h) => h.cls)).toEqual([2, 1]);
    expect(beachHistory({ years }, 99)).toEqual([]);
  });
  it("summarises one beach: newest result, its age in days and the last seasons", () => {
    const years = { "2025": { rounds: [], season: { "62": 2 }, r: { "1": { "62": ["2025-06-03", "08:00", 2] as [string, string, number] } } }, "2026": { rounds: [], season: {}, r: { "10": { "62": ["2026-09-29", "10:56", 1] as [string, string, number] } } } };
    const s = beachSummary({ years }, 62, "2026-11-18");
    expect(s.latest).toMatchObject({ year: 2026, date: "2026-09-29", cls: 1 });
    expect(s.ageDays).toBe(50);
    expect(s.seasons.map((x) => [x.year, x.cls, x.results.length])).toEqual([[2025, 2, 1], [2026, null, 1]]);
    expect(beachSummary({ years }, 99, "2026-11-18")).toEqual({ latest: null, ageDays: null, seasons: [] });
  });
});

describe("ZHMS live series", () => {
  it("parses hourly and 15-minute series, level and temperature", () => {
    const p = parseZhmsSeries(ZHMS);
    expect(p.h.V).toEqual([[1794261600000, 14], [1794265200000, 16]]);
    expect(p.h.Tv).toEqual([[1794261600000, 9.7], [1794265200000, 9.75]]);
    expect(p.m.V.length).toBe(2);
    expect(p.m.Tv).toEqual([]);
    const c = compactSeries(p);
    expect(c.nowV).toEqual([1794265200000, 16.5]);
    expect(c.nowTv).toEqual([1794265200000, 9.75]);
  });
  it("takes the newer point when the hourly series ends after the 15-minute one (Podgorica, 2026-11-10)", () => {
    const h = Date.UTC(2026, 10, 10, 0, 0), m = Date.UTC(2026, 10, 9, 23, 0);
    const c = compactSeries({ h: { V: [[m, 35], [h, 46]], Tv: [[h, 11.5]] }, m: { V: [[m, 35]], Tv: [[m, 11.48]] } });
    expect(c.nowV).toEqual([h, 46]);
    expect(c.nowTv).toEqual([h, 11.5]);
  });
  it("gives 'now' as Montenegrin wall time whatever the visitor's zone (UTC+1 in November, UTC+2 in July)", () => {
    expect(localNowMs(new Date(Date.UTC(2026, 10, 10, 3, 0)))).toBe(Date.UTC(2026, 10, 10, 4, 0));
    expect(localNowMs(new Date(Date.UTC(2026, 6, 1, 12, 0)))).toBe(Date.UTC(2026, 6, 1, 14, 0));
  });
  it("an empty page gives an empty series, not an error", () => {
    expect(compactSeries(parseZhmsSeries("<html></html>"))).toMatchObject({ lastMs: null });
  });
  it("formats ZHMS times as local wall time without a zone shift", () => {
    expect(zhmsTime(Date.UTC(2026, 10, 9, 23, 0))).toBe("9. 11. 2026. u 23:00");
  });
  it("compares the newest reading with the range of the days before, and flags old readings", () => {
    const t0 = Date.UTC(2026, 10, 1);
    const pts: [number, number][] = Array.from({ length: 7 * 24 }, (_, i) => [t0 + i * 3_600_000, 50 + (i % 10)]);
    const now: [number, number] = [t0 + 7 * 24 * 3_600_000, 80];
    const s = hydroSummary(pts, now, now[0] + 2 * 3_600_000)!;
    expect(s).toMatchObject({ min: 50, max: 59, vs: "iznad", stale: false, days: 7 });
    expect(hydroSummary(pts, [now[0], 55], now[0] + 30 * 3_600_000)).toMatchObject({ vs: "unutar", stale: true });
    expect(hydroSummary([], null, 0)).toBeNull();
  });
});

describe("lab helpers", () => {
  const lab = { legend: { vd: "vrlo dobar", u: "umjeren", dbP: "dobar i bolji potencijal" }, sites: [{ id: "a", name: "A" }, { id: "b", name: "B" }] } as unknown as LabFile;
  const links: Links = { stations: {}, bodies: { x: { lab: ["b", "missing"], hydro: [] } } };
  it("finds the linked lab sites of a body and ignores unknown ids", () => {
    expect(labSitesFor("x", links, lab).map((s) => s.id)).toEqual(["b"]);
    expect(labSitesFor("none", links, lab)).toEqual([]);
    expect(labSitesFor("x", null, lab)).toEqual([]);
  });
  it("writes published numbers as printed and class codes in words", () => {
    expect(fmtLab(2.03)).toBe("2,03");
    expect(fmtLab({ lt: 0.5 })).toBe("<0,5");
    expect(fmtLab(null)).toBe("nije objavljeno");
    expect(classWord("vd", lab.legend)).toBe("vrlo dobar");
    expect(classWord("d dbP", lab.legend)).toBe("d / dobar i bolji potencijal");
    expect(classWord(null, lab.legend)).toBe("");
  });
});

describe("new since the last visit", () => {
  it("only stamps that grew count, a first visit shows nothing", () => {
    expect(newSince(null, { bath: "2026-10" })).toEqual([]);
    expect(newSince({ bath: "2026-09", lab: "2025" }, { bath: "2026-10", lab: "2025", live: "x" })).toEqual(["bath"]);
  });
});

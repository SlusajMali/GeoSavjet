// Step builders for the live example on racun.html (racun-scrolly.ts draws them). Each one takes the app's own published
// data and returns the steps with every number computed here, so the page can never drift from the map.
import { crops as CROPS } from "../../../data-prep/config/crops.json";
import { factorRows } from "../explain/templates";
import type { MunicipalityResult, Zone } from "../data/suitability";
import { fmt, type Bar, type Panel, type Step } from "./racun-scrolly";
import { bandOf, e2sfcaParts, presenceParts, presenceVector, PRESENCE_FEATURES, scoreMunicipality, topPlaces, typeOf, type FeatureSet, type LocationConfig, type Place, type ScoredCell, type TopResult } from "../analysis/location";
import { presenceWho } from "../explain/location";
import { median, minEffect, MIN_BASELINE, seasonalBaseline, type Standing } from "../analysis/water";
import { statusAt, type BodySeries, type Status } from "../analysis/waterstatus";
import { aspectName, KWP_PER_HA, ramp, summarizeMunicipality, topSites, type SolarConfig, type SolarFactors, type SolarFeatureSet, type SolarSite } from "../analysis/solar";

const n = fmt;
const v = (x: number | string, from?: string) => `<b class="nv"${from ? ` data-from="${from}"` : ""}>${x}</b>`;
const CAPS = ["elevation", "slope", "cold", "warmth"] as const;
const PRAG = 60;

type Meta = Omit<MunicipalityResult, "scores"> & { summary: MunicipalityResult["summary"] & { good_area_ha?: number; less_suitable_area_ha?: number; canyon_area_ha?: number } };

/** The listed zone whose score is closest to 75, the middle of the "pogodno" band: it shows what costs it points. */
export function exampleZone(zones: Zone[]): Zone {
  let best = zones[0];
  for (const z of zones) if (Math.abs(z.mean_score - 75) < Math.abs(best.mean_score - 75)) best = z;
  return best;
}

export interface AgriNumbers {
  rows: { key: string; label: string; f: number; w: number }[];
  sumW: number;
  sumWF: number;
  P: number;
  M: number;
  minKey: string;
  O: number;
  /** points the score would gain if this one weighted factor were ideal (1), others unchanged */
  gain: Record<string, number>;
}

/** Weights of the v1 weighted mean that built the shipped grids (data-prep/config/crops.json "weights" up to
 * a2eeee9). Config v2 has no weights (plan 2026-12-06); this page explains the shipped v1 grids until Task B9 reworks it. */
const CROP_WEIGHTS: Record<string, number> = {
  elevation: 0.21, slope: 0.21, aspect: 0.13, ndvi: 0.09, precip: 0.13, humidity: 0.08, frost: 0.07, chill: 0.03, gdd: 0.02, soil: 0.03,
};

/** The formula of data-prep/geosavjet/scoring.py on one zone's factor means: O = 100 · Σwf/Σw · min(caps). */
export function agriNumbers(cropId: string, means: Record<string, number | null>): AgriNumbers {
  const crop = (CROPS as Record<string, { sun: string }>)[cropId];
  if (!crop) throw new Error(`Nepoznata kultura ${cropId}`);
  const rows: AgriNumbers["rows"] = [];
  for (const r of factorRows(means)) {
    const w = CROP_WEIGHTS[r.key] ?? 0;
    if (r.key === "aspect" && crop.sun !== "south") continue;
    rows.push({ key: r.key, label: r.label, f: r.value, w });
  }
  const weighted = rows.filter((r) => r.w > 0);
  const sumW = weighted.reduce((a, r) => a + r.w, 0);
  const sumWF = weighted.reduce((a, r) => a + r.w * r.f, 0);
  const P = sumWF / sumW;
  let minKey: string = CAPS[0];
  let M = Infinity;
  for (const k of CAPS) {
    const f = means[k];
    if (f !== null && f !== undefined && f < M) [M, minKey] = [f, k];
  }
  const gain: Record<string, number> = {};
  for (const r of weighted) gain[r.key] = (100 * M * r.w * (1 - r.f)) / sumW;
  return { rows, sumW, sumWF, P, M, minKey, O: 100 * P * M, gain };
}

export function agriSteps(cropId: string, cropLabel: string, muniName: string, res: Meta): Step[] {
  const z = exampleZone(res.zones);
  const fm = z.factor_means ?? {}; // v1 zones only: the page still explains the v1 weighted mean (B9b reworks it)
  const k = agriNumbers(cropId, fm);
  const rank = res.zones.indexOf(z) + 1;
  const ha = n(z.area_m2 / 10000, 1);
  const weightedRows = k.rows.filter((r) => r.w > 0);
  const maxW = Math.max(...weightedRows.map((r) => r.w));
  const tagOf = (key: string) => (key === "soil" ? "procjena" : "stvarni podaci") as Bar["tag"];
  const fBars = (hot?: string, only?: readonly string[]): Bar[] =>
    k.rows.map((r) => ({ key: r.key, label: r.label, value: r.f, num: n(r.f, 2), tag: tagOf(r.key), state: r.key === hot ? "hot" : only && !only.includes(r.key) ? "dim" : undefined }));
  const capList = CAPS.filter((c) => fm[c] !== null && fm[c] !== undefined);
  const capLabels = k.rows.filter((r) => (capList as readonly string[]).includes(r.key)).map((r) => r.label.toLowerCase());
  const minRow = k.rows.find((r) => r.key === k.minKey)!;
  const gains = weightedRows.map((r) => ({ ...r, g: k.gain[r.key] })).sort((a, b) => b.g - a.g);
  const top = gains[0];
  const sum = res.summary;

  const s1: Panel = {
    eq: `<var>O</var><span class="op">=</span>100<span class="op">·</span><var>P</var><span class="op">·</span><var>M</var>`,
    bars: fBars(),
    total: { label: "Osobina u računu", value: k.rows.length, digits: 0, tag: "stvarni podaci" },
  };
  const s2: Panel = {
    eq: `<var>P</var><span class="op">=</span><span class="frac"><span>${v(n(k.sumWF, 3))}</span><span>${v(n(k.sumW, 2))}</span></span><span class="op">=</span>${v(n(k.P, 3))}`,
    bars: weightedRows.map((r) => ({ key: r.key, label: r.label, raw: `${n(r.w, 2)} · ${n(r.f, 2)}`, value: (r.w * r.f) / maxW, num: n(r.w * r.f, 3), tag: "procjena" as const })),
    total: { label: "Težinski prosjek P", value: k.P, digits: 3, tag: "procjena" },
  };
  const s3: Panel = {
    eq: `<var>M</var><span class="op">=</span>min(${capList.map((c) => (c === k.minKey ? v(n(fm[c]!, 3), c) : n(fm[c]!, 3))).join(";&nbsp;")})<span class="op">=</span>${v(n(k.M, 3))}`,
    bars: fBars(k.minKey, capList),
    total: { label: "Najslabija karika M", value: k.M, digits: 3, tag: "stvarni podaci" },
  };
  const s4: Panel = {
    eq: `<var>O</var><span class="op">=</span>100<span class="op">·</span>${v(n(k.P, 3), "P")}<span class="op">·</span>${v(n(k.M, 3), "M")}<span class="op">=</span>${v(n(k.O, 1))}`,
    bars: [
      { key: "P", label: "Prosjek P", value: k.P, num: n(k.P, 3), tag: "procjena" },
      { key: "M", label: "Najslabija karika M", value: k.M, num: n(k.M, 3), tag: "stvarni podaci" },
      { key: "O", label: "Ocjena / 100", value: k.O / 100, num: n(k.O / 100, 3), tag: "procjena", state: "hot" },
    ],
    mark: { at: PRAG / 100, label: "prag 60" },
    total: { label: "Ocjena područja", value: k.O, digits: 1, tag: "procjena" },
  };
  const maxGain = Math.max(...gains.map((g) => g.g), 0.1);
  const s5: Panel = {
    eq: `<var>O</var><span class="op">=</span>${v(n(k.O, 1))}<span class="op">+</span>${v(n(top.g, 1), top.key)}<span class="op">=</span>${v(n(k.O + top.g, 1))}`,
    bars: gains.map((g) => ({ key: g.key, label: g.label, raw: `sada ${n(g.f, 2)}`, value: g.g / maxGain, num: `+${n(g.g, 1)}`, tag: "procjena", state: g.key === top.key ? "hot" : undefined })),
    total: { label: `Da je „${top.label.toLowerCase()}” idealno`, value: k.O + top.g, digits: 1, tag: "procjena" },
  };
  const list = res.zones.slice(0, 5);
  if (!list.includes(z)) list.push(z);
  const s6: Panel = {
    eq: `${v(n(sum.zone_count, 0))}&nbsp;područja<span class="op">·</span>${v(n(sum.good_area_ha ?? 0, 0))}&nbsp;ha`,
    bars: list.map((x) => ({
      key: `z${x.id}`,
      label: x === z ? `${res.zones.indexOf(x) + 1}. područje, naše` : `${res.zones.indexOf(x) + 1}. područje`,
      raw: `${n(x.area_m2 / 10000, 1)} ha`,
      value: x.mean_score / 100,
      num: n(x.mean_score, 1),
      tag: "procjena",
      state: x === z ? "hot" : undefined,
    })),
    mark: { at: PRAG / 100, label: "prag 60" },
    total: { label: `Pogodno u opštini ${muniName}`, value: sum.good_area_ha ?? 0, digits: 0, unit: "ha", tag: "procjena" },
  };

  return [
    {
      title: "Jedno stvarno područje",
      html: `<p>${cropLabel}, opština ${muniName}: područje od ${ha} ha, ${rank}. po ocjeni od ${n(res.zones.length, 0)} koje karta nabraja. Uzeli smo jedno iz sredine pogodnih, sa ocjenom oko 75, jer se na njemu vidi šta košta bodove.</p><p>Desno je svaka osobina mjesta već pretvorena u broj od 0 do 1, kao prosjek svih ćelija od 20 m u području. Duža traka znači da osobina kulturi više odgovara.</p>`,
      panel: s1,
    },
    {
      title: "Svaka osobina sa svojom težinom",
      html: `<p>Svaki broj se pomnoži težinom, koliko nam je ta osobina važna, pa se sve sabere i podijeli zbirom težina. Visina i nagib nose najviše, po ${n(maxW, 2)}, a toplotna suma najmanje.</p><p>Zbir je ${n(k.sumWF, 3)}, zbir težina ${n(k.sumW, 2)}, pa je prosjek <strong>${n(k.P, 3)}</strong>. Težine su privremene, čeka potvrdu agronoma.</p>`,
      panel: s2,
    },
    {
      title: "Najslabija karika",
      html: `<p>Četiri osobine, ${capLabels.join(", ")}, ne ulaze samo u prosjek, nego i postavljaju plafon. Najmanja od njih množi cijeli prosjek.</p><p>Ovdje je najslabija „${minRow.label.toLowerCase()}”, sa ${n(k.M, 3)}${k.M >= 0.995 ? ", što je skoro puna jedinica, pa plafon gotovo ništa ne oduzima" : `, pa ocjena može biti najviše ${n(100 * k.M, 0)} od 100`}.</p>`,
      panel: s3,
    },
    {
      title: "Ocjena područja",
      html: `<p>Sto puta prosjek puta najslabija karika daje <strong>${n(k.O, 1)}</strong>. Od 60 naviše mjesto je pogodno, pa je ovo područje pogodno.</p><p>U objavljenom fajlu karte ovo područje ima ${n(z.mean_score, 1)}. Karta prvo računa svaku ćeliju posebno pa uzme prosjek, a mi ovdje računamo iz prosjeka osobina, zato se brojevi mogu razlikovati u decimali.</p>`,
      panel: s4,
    },
    {
      title: "Šta pomjera rezultat",
      html: `<p>Koliko bi bodova područje dobilo kad bi samo jedna osobina bila idealna, a sve ostalo isto? Najviše bi dodala „${top.label.toLowerCase()}”: sa ${n(top.f, 2)} na 1 ocjena bi skočila za ${n(top.g, 1)}, na ${n(k.O + top.g, 1)}.</p><p>Osobina koja već ima 1 ne može ništa da doda, a osobina sa malom težinom malo pomjera ocjenu čak i kad je slaba.</p>`,
      panel: s5,
    },
    {
      title: "Od ćelija do opštine",
      html: `<p>Ćelije od 60 naviše koje se dodiruju čine područje, najmanje 2000 m², najviše 16 ha. U opštini ${muniName} takvih područja ima ${n(sum.zone_count, 0)}, a pogodnog zemljišta ukupno ${n(sum.good_area_ha ?? 0, 0)} ha${sum.less_suitable_area_ha ? `, uz još ${n(sum.less_suitable_area_ha, 0)} ha manje pogodnog (od 40 do 59)` : ""}.</p><p>Najbolje područje ima ${n(res.zones[0].mean_score, 1)}, naš primjer je ${rank}. po redu. Karta nabraja najviše ${n(res.zones.length, 0)} najboljih, ostala pogodna zemlja ulazi samo u ukupnu površinu.</p>`,
      panel: s6,
    },
  ];
}

// ---- Solarni potencijal ----

const COVER: Record<"bare" | "grass" | "shrub" | "crop", string> = { bare: "golo tlo", grass: "livada", shrub: "žbunje", crop: "njiva" };
const SOLAR_LABEL: Record<keyof SolarFactors, string> = {
  yield: "Proizvodnja",
  terrain: "Teren",
  landcover: "Vrsta zemljišta",
  road: "Blizina puta",
  grid: "Blizina dalekovoda",
  settlement: "Blizina naselja",
  size: "Veličina",
};
// the yield is our own physical model (procjena); distances, slope and cover come from OSM, Copernicus DEM and ESA WorldCover
const SOLAR_TAG: Record<keyof SolarFactors, Bar["tag"]> = { yield: "procjena", terrain: "stvarni podaci", landcover: "stvarni podaci", road: "stvarni podaci", grid: "stvarni podaci", settlement: "stvarni podaci", size: "stvarni podaci" };
const ASPECT_TO: Record<string, string> = { sjever: "sjeveru", sjeveroistok: "sjeveroistoku", istok: "istoku", jugoistok: "jugoistoku", jug: "jugu", jugozapad: "jugozapadu", zapad: "zapadu", sjeverozapad: "sjeverozapadu" };

export interface SolarNumbers {
  site: SolarSite;
  keys: (keyof SolarFactors)[];
  sum: number;
  /** high-elevation penalty s, 0..max_penalty */
  snow: number;
  /** points the score would gain if this one factor were ideal (1), others unchanged */
  gain: Record<keyof SolarFactors, number>;
}

/** The best site of the opština by the model's base rules (topSites), with the sum behind its score: O = 100 · Σ w·f · (1 − s). */
export function solarNumbers(fs: SolarFeatureSet, cfg: SolarConfig, muni: number): SolarNumbers {
  const site = topSites(fs, cfg, muni, 1)[0];
  if (!site) throw new Error(`Nema kandidata u opštini ${fs.municipalities[muni]}`);
  const w = cfg.site_score.weights;
  const keys = Object.keys(site.factors) as (keyof SolarFactors)[];
  const sum = keys.reduce((a, k) => a + w[k] * site.factors[k], 0);
  const hi = cfg.site_score.high_elevation;
  const snow = hi.max_penalty * ramp(site.elevM, { zero: hi.from_m, full: hi.to_m });
  const gain = Object.fromEntries(keys.map((k) => [k, 100 * (1 - snow) * w[k] * (1 - site.factors[k])])) as Record<keyof SolarFactors, number>;
  return { site, keys, sum, snow, gain };
}

export function solarSteps(fs: SolarFeatureSet, cfg: SolarConfig, muni: number): Step[] {
  const { site, keys, sum, snow, gain } = solarNumbers(fs, cfg, muni);
  const muniName = fs.municipalities[muni];
  const w = cfg.site_score.weights;
  const f = site.factors;
  const ys = cfg.site_score.yield_kwh_kwp;
  const m = (x: number) => (x >= 1000 ? `${n(x / 1000, 1)} km` : `${n(x, 0)} m`);
  const raw: Record<keyof SolarFactors, string> = {
    yield: `${n(site.kwhPerKwp, 0)} kWh/kWp`,
    terrain: `nagib ${n(site.slopeDeg, 1)}°, ka ${ASPECT_TO[aspectName(site.aspectDeg)]}`,
    landcover: `većinom ${COVER[site.dominantCover]}`,
    road: m(site.roadM),
    grid: m(site.gridM),
    settlement: m(site.settlementM),
    size: `${n(site.eligibleHa, 0)} ha pogodne`,
  };
  const fBars = (hot?: keyof SolarFactors): Bar[] =>
    keys.map((k) => ({ key: k, label: SOLAR_LABEL[k], raw: raw[k], value: f[k], num: n(f[k], 2), tag: SOLAR_TAG[k], state: hot ? (k === hot ? "hot" : "dim") : undefined }));
  const maxWF = Math.max(...keys.map((k) => w[k] * f[k]));
  const gains = [...keys].sort((a, b) => gain[b] - gain[a]);
  const top = gains[0];
  const maxGain = Math.max(gain[top], 0.1);
  const exact = 100 * sum * (1 - snow);
  const mu = summarizeMunicipality(fs, cfg, muni);
  const three = topSites(fs, cfg, muni, 3);
  const kwp = site.eligibleHa * KWP_PER_HA;
  const place = site.settlementName ? `, kod naselja ${site.settlementName}` : "";

  return [
    {
      title: "Jedno stvarno mjesto",
      html: `<p>Opština ${muniName}, prvo mjesto na listi po osnovnim uslovima modela${place}, na ${n(site.elevM, 0)} m. To je jedan šestougao od oko 74 ha, a u njemu je ${n(site.eligibleHa, 0)} ha zemlje na koju elektrana može.</p><p>Desno je sedam razloga za to mjesto, svaki već pretvoren u broj od 0 do 1. Pored naziva piše šta je izmjereno, a duža traka znači bolje.</p>`,
      panel: {
        eq: `<var>O</var><span class="op">=</span>100<span class="op">·</span>Σ<var>w</var><var>f</var><span class="op">·</span>(1<span class="op">−</span><var>s</var>)`,
        bars: fBars(),
        total: { label: "Faktora u računu", value: keys.length, digits: 0, tag: "stvarni podaci" },
      },
    },
    {
      title: "Sunce nosi najviše",
      html: `<p>Model za ovo zemljište daje ${n(site.kwhPerKwp, 0)} kWh godišnje po kilovatu panela. Puni bod je od ${n(ys.full, 0)} naviše, nula na ${n(ys.zero, 0)}, a između raste pravolinijski, pa ovo mjesto dobija <strong>${n(f.yield, 2)}</strong>.</p><p>Isto pravilo vrijedi za put, dalekovod i naselje, samo s metrima umjesto kilovat-sati.</p>`,
      panel: {
        eq: `<var>f</var><span class="op">=</span><span class="frac"><span>${n(site.kwhPerKwp, 0)} − ${n(ys.zero, 0)}</span><span>${n(ys.full, 0)} − ${n(ys.zero, 0)}</span></span><span class="op">=</span>${v(n(f.yield, 2), "yield")}`,
        bars: fBars("yield"),
        total: { label: "Proizvodnja, kWh po kWp godišnje", value: site.kwhPerKwp, digits: 0, tag: "procjena" },
      },
    },
    {
      title: "Svaki faktor sa svojom težinom",
      html: `<p>Svaki broj se pomnoži težinom i sve se sabere. Proizvodnja nosi ${n(w.yield, 2)}, put, dalekovod i teren po ${n(w.road, 2)}, a naselje i veličina samo po ${n(w.size, 2)}. Težine su zajedno 1.</p><p>Zbir je <strong>${n(sum, 3)}</strong>. Težine su privremene i čekaju potvrdu stručnjaka za solarnu energiju.</p>`,
      panel: {
        eq: `Σ<var>w</var><var>f</var><span class="op">=</span>${v(n(sum, 3))}`,
        bars: keys.map((k) => ({ key: k, label: SOLAR_LABEL[k], raw: `${n(w[k], 2)} · ${n(f[k], 2)}`, value: (w[k] * f[k]) / maxWF, num: n(w[k] * f[k], 3), tag: "procjena" as const })),
        total: { label: "Težinski zbir", value: sum, digits: 3, tag: "procjena" },
      },
    },
    {
      title: "Ocjena mjesta",
      html: `<p>Sto puta zbir daje ocjenu. Iznad 1200 m ocjena gubi do 20 %, zbog snijega i težeg pristupa, a ovo mjesto je na ${n(site.elevM, 0)} m, pa ${snow > 0 ? `gubi ${n(100 * snow, 1)} %` : "ne gubi ništa"}.</p><p>Ocjena je <strong>${n(site.score, 0)}</strong> od 100, zaokružena na cijeli broj, isto kao na karti.</p>`,
      panel: {
        eq: `<var>O</var><span class="op">=</span>100<span class="op">·</span>${v(n(sum, 3), "sum")}<span class="op">·</span>(1<span class="op">−</span>${v(n(snow, 2), "s")})<span class="op">=</span>${v(n(site.score, 0))}`,
        bars: [
          { key: "sum", label: "Težinski zbir", value: sum, num: n(sum, 3), tag: "procjena" },
          { key: "s", label: "Umanjenje za visinu", raw: `${n(site.elevM, 0)} m`, value: snow / cfg.site_score.high_elevation.max_penalty, num: n(snow, 2), tag: "stvarni podaci" },
          { key: "O", label: "Ocjena / 100", value: site.score / 100, num: n(site.score / 100, 2), tag: "procjena", state: "hot" },
        ],
        total: { label: "Ocjena mjesta", value: site.score, digits: 0, tag: "procjena" },
      },
    },
    {
      title: "Šta pomjera rezultat",
      html: `<p>Koliko bi bodova mjesto dobilo kad bi samo jedan faktor bio idealan? Najviše bi dodao faktor „${SOLAR_LABEL[top].toLowerCase()}”: sa ${n(f[top], 2)} na 1 ocjena bi porasla za ${n(gain[top], 1)}.</p><p>Faktor koji je već 1 ne može ništa da doda, zato je na vrhu liste obično mjesto đe su skoro svi faktori blizu jedinice.</p>`,
      panel: {
        eq: `<var>O</var><span class="op">=</span>${v(n(exact, 1))}<span class="op">+</span>${v(n(gain[top], 1), top)}<span class="op">=</span>${v(n(exact + gain[top], 1))}`,
        bars: gains.map((k) => ({ key: k, label: SOLAR_LABEL[k], raw: `sada ${n(f[k], 2)}`, value: gain[k] / maxGain, num: `+${n(gain[k], 1)}`, tag: "procjena" as const, state: k === top ? ("hot" as const) : undefined })),
        total: { label: `Da je „${SOLAR_LABEL[top].toLowerCase()}” idealno`, value: exact + gain[top], digits: 1, tag: "procjena" },
      },
    },
    {
      title: "Od mjesta do opštine",
      html: `<p>Isti račun prođe kroz svih ${n(mu.hexagons, 0)} šestouglova opštine ${muniName}. Kandidata, sa bar ${n(cfg.eligible.min_site_ha, 0)} ha pogodne zemlje, ima ${n(mu.candidates, 0)}, a pogodne zemlje ukupno ${n(mu.eligibleHa, 0)} ha.</p><p>Na listu idu tri najbolja, udaljena bar dva prstena ćelija. Naše mjesto bi, okvirno po ${n(KWP_PER_HA, 0)} kWp po hektaru, nosilo oko ${n(kwp / 1000, 1)} MWp i davalo oko ${n((kwp * site.kwhPerKwp) / 1e6, 1)} GWh godišnje.</p>`,
      panel: {
        eq: `${v(n(mu.candidates, 0))}&nbsp;kandidata<span class="op">·</span>${v(n(mu.eligibleHa, 0))}&nbsp;ha`,
        bars: three.map((s, i) => ({
          key: `t${s.id}`,
          label: i === 0 ? "1. mjesto, naše" : `${i + 1}. mjesto${s.settlementName ? `, ${s.settlementName}` : ""}`,
          raw: `${n(s.kwhPerKwp, 0)} kWh/kWp`,
          value: s.score / 100,
          num: n(s.score, 0),
          tag: "procjena" as const,
          state: i === 0 ? ("hot" as const) : undefined,
        })),
        total: { label: `Pogodne zemlje u opštini ${muniName}`, value: mu.eligibleHa, digits: 0, unit: "ha", tag: "procjena" },
      },
    },
  ];
}

// ---- Poslovna lokacija ----

const FEATURE_LABEL: Record<string, string> = {
  bld400: "Zgrade do 400 m",
  bld1600: "Zgrade do 1,6 km",
  reach800: "Raskrsnice do 800 m",
  btw1200: "Prometna raskrsnica",
  centre_m: "Do centra opštine",
  main_street: "Glavna ulica do 150 m",
  lodging800: "Smještaj do 800 m",
  transit400: "Stajališta do 400 m",
  work400: "Kancelarije do 400 m",
  edu800: "Škole i fakulteti do 800 m",
  attraction800: "Znamenitosti do 800 m",
  other400: "Drugi lokali do 400 m",
  parking: "Parkinzi",
  marketplace: "Pijace",
  slope: "Nagib",
};
// features stored as log(1 + x) in the model (same list as LOGGED in analysis/location.ts)
const LOGGED_F = new Set(["bld400", "bld1600", "reach800", "btw1200", "centre_m", "lodging800", "transit400", "work400", "edu800", "attraction800", "other400", "parking", "marketplace"]);

interface Ranked { scored: ScoredCell[]; top: TopResult; ranked: ScoredCell[]; place: Place; bands: Record<"top" | "mid" | "low", number> }

/** Scores of the opština; the page passes them in from the scoring worker so the main thread never runs the full ranking. */
export interface PreScored { scored: ScoredCell[]; top: TopResult }

function rankIn(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, pre?: PreScored): Ranked {
  const scored = pre?.scored ?? scoreMunicipality(fs, cfg, typeKey, muni);
  const top = pre?.top ?? topPlaces(scored, fs, cfg, typeKey, 3);
  const place = top.places[0];
  if (!place) throw new Error(`Nema rangiranih ćelija za ${typeKey}`);
  const ranked = scored.filter((s) => !s.excluded.length);
  const bands = { top: 0, mid: 0, low: 0 };
  for (const s of ranked) bands[bandOf(s.score)]++;
  return { scored, top, ranked, place, bands };
}

export interface PresenceNumbers extends Ranked {
  x: number[];
  parts: number[];
  value: number;
  b0: number;
  /** plain values (counts, metres, degrees) of x */
  plain: number[];
}

export function presenceNumbers(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, pre?: PreScored): PresenceNumbers {
  const r = rankIn(fs, cfg, typeKey, muni, pre);
  const fit = cfg.presence?.types[typeKey];
  if (!fit) throw new Error(`Nema modela za ${typeKey}`);
  const j = fs.cells.findIndex((c) => c.id === r.place.id);
  const x = presenceVector(fs, typeOf(cfg, typeKey), j);
  const { value, parts } = presenceParts(fit, x);
  const plain = x.map((v, i) => (LOGGED_F.has(PRESENCE_FEATURES[i]) ? Math.expm1(v) : v));
  return { ...r, x, parts, value, b0: fit.b0, plain };
}

const rankRows = (r: Ranked, tag: Bar["tag"]): Bar[] => {
  const max = Math.max(r.bands.top, r.bands.mid, r.bands.low, 1);
  return [
    { key: "btop", label: "Rang 90 i više", raw: "10 % najboljih", value: r.bands.top / max, num: n(r.bands.top, 0), tag, state: bandOf(r.place.score) === "top" ? "hot" : undefined },
    { key: "bmid", label: "Rang od 60 do 89", raw: "sljedećih 30 %", value: r.bands.mid / max, num: n(r.bands.mid, 0), tag, state: bandOf(r.place.score) === "mid" ? "hot" : undefined },
    { key: "blow", label: "Rang ispod 60", raw: "ostalo", value: r.bands.low / max, num: n(r.bands.low, 0), tag },
  ];
};

const topRows = (r: Ranked, tag: Bar["tag"], raw: (p: Place) => string): Bar[] =>
  r.top.places.map((p, i) => ({ key: `p${p.id}`, label: i === 0 ? "1. mjesto, naše" : `${i + 1}. mjesto`, raw: raw(p), value: p.score / 100, num: n(p.score, 0), tag, state: i === 0 ? ("hot" as const) : undefined }));

function excludedCount(r: Ranked): number {
  return r.scored.length - r.ranked.length;
}

export function presenceSteps(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, pre?: PreScored): Step[] {
  const k = presenceNumbers(fs, cfg, typeKey, muni, pre);
  const t = typeOf(cfg, typeKey);
  const fit = cfg.presence!.types[typeKey];
  const muniName = fs.municipalities[muni];
  const who = t.label.toLowerCase();
  const fmtPlain = (f: string, v: number) => (f === "centre_m" ? (v >= 1000 ? `${n(v / 1000, 1)} km` : `${n(v, 0)} m`) : f === "main_street" ? (v ? "da" : "ne") : f === "slope" ? `${n(v, 0)}°` : n(v, 0));
  const zs = k.x.map((v, i) => (fit.sd[i] > 0 ? (v - fit.mean[i]) / fit.sd[i] : 0));
  const maxAbs = Math.max(...k.parts.map(Math.abs), 0.01);
  const byPart = PRESENCE_FEATURES.map((_, i) => i).sort((a, b) => k.parts[b] - k.parts[a]);
  const best = byPart[0];
  const worst = byPart[byPart.length - 1];
  // strongest effect first, either sign: a phone shows only the first 11 rows (racun.css)
  const order = PRESENCE_FEATURES.map((_, i) => i).sort((a, b) => Math.abs(k.parts[b]) - Math.abs(k.parts[a]));
  const sign = (v: number) => (v < 0 ? `−${n(-v, 2)}` : `+${n(v, 2)}`);
  const lower = k.ranked.filter((s) => s.value < k.value).length;

  return [
    {
      title: "Jedan šestougao od 10 ha",
      html: `<p>${t.label}, opština ${muniName}: šestougao koji je u alatu prvi na listi. Desno su činioci koje model gleda, svi iz OpenStreetMap-a, prebrojani oko tog mjesta.</p><p>Crta na sredini je prosjek naseljenih šestouglova svih opština. Traka desno od nje znači više nego obično, lijevo manje.</p>`,
      panel: {
        eq: `rang<span class="op">=</span>udio<span class="op">·</span>100`,
        bars: order.map((i) => ({ key: PRESENCE_FEATURES[i], label: FEATURE_LABEL[PRESENCE_FEATURES[i]], value: Math.max(0.02, Math.min(1, 0.5 + zs[i] / 6)), num: fmtPlain(PRESENCE_FEATURES[i], k.plain[i]), tag: "stvarni podaci" as const })),
        mark: { at: 0.5, label: "crta: prosjek naseljenih šestouglova" },
        total: { label: "Činilaca u računu", value: PRESENCE_FEATURES.length, digits: 0, tag: "stvarni podaci" },
      },
    },
    {
      title: "Težine su naučene, ne izmišljene",
      html: `<p>Koliko koji činilac vrijedi, naučila je logistička regresija na mjestima đe ${presenceWho(t)} već rade. Svaki činilac se pomnoži svojom težinom, pa se sve sabere.</p><p>Ovdje najviše diže „${FEATURE_LABEL[PRESENCE_FEATURES[best]].toLowerCase()}”, ${sign(k.parts[best])}, a najviše spušta „${FEATURE_LABEL[PRESENCE_FEATURES[worst]].toLowerCase()}”, ${sign(k.parts[worst])}. Zbir je <strong>${sign(k.value)}</strong>, i taj broj sam za sebe ništa ne znači, služi samo za redosljed.</p>`,
      panel: {
        eq: `zbir<span class="op">=</span>${n(k.b0, 2)}<span class="op">+</span>Σ<span class="op">=</span>${v(sign(k.value), PRESENCE_FEATURES[best])}`,
        bars: order.map((i) => ({ key: PRESENCE_FEATURES[i], label: FEATURE_LABEL[PRESENCE_FEATURES[i]], value: Math.abs(k.parts[i]) / maxAbs, num: sign(k.parts[i]), tag: "procjena" as const, state: i === best ? ("hot" as const) : undefined })),
        total: { label: "Zbir modela", value: k.value, digits: 2, tag: "procjena" },
      },
    },
    {
      title: "Rang u opštini",
      html: `<p>Isti zbir dobije svaki naseljeni šestougao opštine koji prođe pravila, njih ${n(k.ranked.length, 0)}. Ovaj ima veći zbir od ${n(lower, 0)} njih, pa mu je rang <strong>${n(k.place.score, 0)}</strong>.</p><p>Rang ${n(k.place.score, 0)} znači da mjesto liči na ona s lokalima više od ostalih, a ne da bi novi ${who} tu zaradio. Pouzdanost je niska, jer službenog spiska ovih lokala nema.</p>`,
      panel: {
        eq: `rang<span class="op">=</span><span class="frac"><span>${v(n(lower, 0))}</span><span>${n(k.ranked.length, 0)}</span></span><span class="op">·</span>100<span class="op">≈</span>${v(n(k.place.score, 0))}`,
        bars: rankRows(k, "procjena"),
        total: { label: "Rang mjesta", value: k.place.score, digits: 0, tag: "procjena" },
      },
    },
    {
      title: "Od šestougla do opštine",
      html: `<p>U opštini ${muniName} je ${n(k.scored.length, 0)} šestouglova. Pravila, kopno, zgrada, ulica do 100 m i bar 200 stanovnika u blizini, isključe ${n(excludedCount(k), 0)}, a ostali dobiju rang.</p><p>Na listu idu tri najbolja koja su bar dvije ćelije razmaknuta. Mjesta s lokalima su bila u najboljih 20 % ćelija svoje opštine češće nego kad brojimo samo stanovnike, i zato je ova karta procjena.</p>`,
      panel: {
        eq: `${v(n(k.ranked.length, 0))}&nbsp;s rangom<span class="op">·</span>${v(n(excludedCount(k), 0))}&nbsp;isključeno`,
        bars: topRows(k, "procjena", (p) => `${n(p.breakdown.facts.buildings, 0)} zgrada u ćeliji`),
        total: { label: `Šestouglova s rangom, ${muniName}`, value: k.ranked.length, digits: 0, tag: "procjena" },
      },
    },
  ];
}

export interface E2sfcaNumbers extends Ranked {
  zones: { people: number; weight: number; places: number }[];
  D: number;
  E: number;
  value: number;
}

export function e2sfcaNumbers(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, pre?: PreScored): E2sfcaNumbers {
  const r = rankIn(fs, cfg, typeKey, muni, pre);
  return { ...r, ...e2sfcaParts(fs, cfg, typeKey, r.place.id) };
}

export function e2sfcaSteps(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, pre?: PreScored): Step[] {
  const k = e2sfcaNumbers(fs, cfg, typeKey, muni, pre);
  const t = typeOf(cfg, typeKey);
  const muniName = fs.municipalities[muni];
  const R = t.reach_m;
  const edge = (i: number) => `${n((R * i) / 3 / 1000, 1)} km`;
  const zoneLabel = ["Bliža zona", "Srednja zona", "Dalja zona"];
  const maxP = Math.max(...k.zones.map((z) => z.people), 1);
  const people = k.zones.reduce((a, z) => a + z.people, 0);
  const places = k.zones.reduce((a, z) => a + z.places, 0);
  const lower = k.ranked.filter((s) => s.value < k.value).length;
  const maxN = Math.max(k.D, 1 + k.E, k.value);
  const word = t.label.toLowerCase();

  return [
    {
      title: "Jedan šestougao od 10 ha",
      html: `<p>${t.label}, opština ${muniName}: šestougao koji je u alatu prvi na listi. U krugu od ${n(R / 1000, 1)} km oko njega živi oko ${n(Math.round(people / 10) * 10, 0)} ljudi, a ucrtanih mjesta te vrste ima ${n(places, 0)}.</p><p>Krug je podijeljen u tri jednake zone. Broj ljudi je procjena usklađena s popisom 2023, a mjesta su iz OpenStreetMap-a i službenih spiskova.</p>`,
      panel: {
        eq: `<var>N</var><span class="op">=</span><span class="frac"><span><var>D</var></span><span>1<span class="op">+</span><var>E</var></span></span>`,
        bars: k.zones.map((z, i) => ({ key: `z${i}`, label: zoneLabel[i], raw: `${edge(i)} do ${edge(i + 1)}, mjesta: ${n(z.places, 0)}`, value: z.people / maxP, num: n(Math.round(z.people), 0), tag: "procjena" as const })),
        total: { label: `Ljudi u krugu od ${n(R / 1000, 1)} km`, value: people, digits: 0, tag: "procjena" },
      },
    },
    {
      title: "Bliži ljudi se broje više",
      html: `<p>Ljudi iz svake zone se pomnože težinom zone, ${k.zones.map((z) => n(z.weight, 2)).join(", ")}, jer do bliže apoteke ljudi i idu češće. Zbir je <strong>${n(Math.round(k.D), 0)}</strong>, to je potražnja <var>D</var>.</p><p>Težine zona su iz rada Luo i Qi, a doseg je naša pretpostavka, nije kalibrisan na Crnu Goru.</p>`,
      panel: {
        eq: `<var>D</var><span class="op">=</span>${k.zones.map((z, i) => `${n(z.weight, 2)}·${v(n(Math.round(z.people), 0), `z${i}`)}`).join('<span class="op">+</span>')}<span class="op">=</span>${v(n(Math.round(k.D), 0))}`,
        bars: k.zones.map((z, i) => ({ key: `z${i}`, label: zoneLabel[i], raw: `${n(z.weight, 2)} · ${n(Math.round(z.people), 0)}`, value: (z.people * z.weight) / maxP, num: n(Math.round(z.people * z.weight), 0), tag: "procjena" as const, state: i === 0 ? ("hot" as const) : undefined })),
        total: { label: "Potražnja D", value: k.D, digits: 0, tag: "procjena" },
      },
    },
    {
      title: "Koliko već služe postojeća mjesta",
      html: `<p>Postojeća mjesta se prvo podijele na sve ljude oko sebe, pa se za ljude ovog kruga sabere koliko im tih mjesta već pripada. To je <var>E</var>, ovdje ${n(k.E, 2)}.</p><p>Novo mjesto bi dijelilo potražnju sa onima koja već rade: ${n(Math.round(k.D), 0)} podijeljeno sa ${n(1 + k.E, 2)} daje <strong>${n(Math.round(k.value), 0)}</strong> ljudi na jedno mjesto.</p>`,
      panel: {
        eq: `<var>N</var><span class="op">=</span><span class="frac"><span>${v(n(Math.round(k.D), 0), "D")}</span><span>1<span class="op">+</span>${v(n(k.E, 2), "E")}</span></span><span class="op">=</span>${v(n(Math.round(k.value), 0))}`,
        bars: [
          { key: "D", label: "Potražnja D", value: k.D / maxN, num: n(Math.round(k.D), 0), tag: "procjena" },
          { key: "E", label: "Postojeća mjesta, 1 + E", value: (1 + k.E) / maxN, num: n(1 + k.E, 2), tag: "demo" },
          { key: "N", label: "Ljudi na novo mjesto N", value: k.value / maxN, num: n(Math.round(k.value), 0), tag: "demo", state: "hot" },
        ],
        total: { label: "Ljudi na jedno mjesto", value: k.value, digits: 0, tag: "demo" },
      },
    },
    {
      title: "Rang u opštini",
      html: `<p>Isti broj dobije svaki naseljeni šestougao koji prođe pravila, njih ${n(k.ranked.length, 0)}. Ovaj ima veći broj od ${n(lower, 0)} njih, pa mu je rang <strong>${n(k.place.score, 0)}</strong>: tu bi ${word} dijelila najviše ljudi s postojećim mjestima.</p><p>Provjera nije pokazala da je ovo pouzdano bolje od prostog brojanja stanovnika, pa je ${word} na karti demo.</p>`,
      panel: {
        eq: `rang<span class="op">=</span><span class="frac"><span>${v(n(lower, 0))}</span><span>${n(k.ranked.length, 0)}</span></span><span class="op">·</span>100<span class="op">≈</span>${v(n(k.place.score, 0))}`,
        bars: rankRows(k, "demo"),
        total: { label: "Rang mjesta", value: k.place.score, digits: 0, tag: "demo" },
      },
    },
    {
      title: "Od šestougla do opštine",
      html: `<p>U opštini ${muniName} je ${n(k.scored.length, 0)} šestouglova. Pravila, kopno, zgrada, naselje i bar 200 stanovnika u dosegu, isključe ${n(excludedCount(k), 0)}, a ostali dobiju rang.</p><p>Na listu idu tri najbolja koja su bar dvije ćelije razmaknuta${k.top.typical !== null ? `. Tipično mjesto u opštini ima oko ${n(Math.round(k.top.typical / 10) * 10, 0)} ljudi u dosegu po jednom mjestu` : ""}.</p>`,
      panel: {
        eq: `${v(n(k.ranked.length, 0))}&nbsp;s rangom<span class="op">·</span>${v(n(excludedCount(k), 0))}&nbsp;isključeno`,
        bars: topRows(k, "demo", (p) => `${n(Math.round(p.people / 10) * 10, 0)} ljudi u dosegu`),
        total: { label: `Šestouglova s rangom, ${muniName}`, value: k.ranked.length, digits: 0, tag: "demo" },
      },
    },
  ];
}

// ---- Voda ----

const MONTHS = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}.`;
const STANDING: Record<Standing, string> = {
  znatno_nize: "znatno manje nego obično",
  nize: "manje nego obično",
  uobicajeno: "uobičajeno",
  vise: "više nego obično",
  znatno_vise: "znatno više nego obično",
  nema_poredenja: "nema poređenja",
};
const CONF: Record<string, string> = { dobra: "dobra", ogranicena: "ograničena", slaba: "slaba", nema: "nema" };

export interface WaterNumbers {
  month: string;
  status: Status;
  base: number[];
  med: number;
  mad: number;
  z: number;
  gate: number;
  points: { obs: number; hist: number; cov: number };
}

/** Latest month with an NDCI value of one body, read the way the Voda page reads it (statusAt). */
export function waterNumbers(series: BodySeries): WaterNumbers {
  const rec = [...series.months].reverse().find((r) => r.ndci !== null);
  if (!rec) throw new Error(`Nema vrijednosti za ${series.label}`);
  const status = statusAt(series, rec.m, "ndci");
  const base = seasonalBaseline(series.months, rec.m, "ndci");
  const med = median(base);
  const mad = median(base.map((b) => Math.abs(b - med)));
  const z = status.reading.z ?? 0;
  const c = status.cov === null ? 1 : status.cov;
  return {
    month: rec.m,
    status,
    base,
    med,
    mad,
    z,
    gate: minEffect("ndci", med),
    points: { obs: status.obs >= 3 ? 2 : status.obs === 2 ? 1 : 0, hist: base.length >= 12 ? 2 : base.length >= MIN_BASELINE ? 1 : 0, cov: c >= 0.5 ? 2 : c >= 0.25 ? 1 : 0 },
  };
}

export function waterSteps(series: BodySeries): Step[] {
  const k = waterNumbers(series);
  const x = k.status.reading.value!;
  const last = series.months.filter((r) => r.ndci !== null && r.m <= k.month).slice(-6);
  const lo = Math.min(...k.base, ...last.map((r) => r.ndci!), x);
  const hi = Math.max(...k.base, ...last.map((r) => r.ndci!), x);
  const pos = (val: number) => Math.max(0.03, (val - lo) / (hi - lo || 1));
  const d3 = (val: number) => n(val, 3);
  // a subtracted negative number is written in brackets: x − (−0,012)
  const sub = (val: number) => (val < 0 ? `(${d3(val)})` : d3(val));
  const sorted = [...k.base].sort((a, b) => a - b);
  const diff = Math.abs(x - k.med);
  const pts = k.points.obs + k.points.hist + k.points.cov;
  const standing = STANDING[k.status.reading.standing];

  return [
    {
      title: "Jedan mjesec, jedno more",
      html: `<p>${series.label}, ${monthName(k.month)} Satelit Sentinel-2 je taj mjesec imao ${n(k.status.obs, 0)} dovoljno čistih dana, a medijan indeksa algi NDCI preko čistih piksela mora je <strong>${d3(x)}</strong>.</p><p>Desno su posljednji mjeseci iste vode. Broj je indeks boje vode, a ne laboratorijsko mjerenje, pa sam za sebe ne kaže je li more čisto.</p>`,
      panel: {
        eq: `NDCI<span class="op">=</span><span class="frac"><span>B5 − B4</span><span>B5 + B4</span></span><span class="op">=</span>${v(d3(x), `m${k.month}`)}`,
        bars: last.map((r) => ({ key: `m${r.m}`, label: monthName(r.m), raw: `${n(r.sceneNdci, 0)} čistih dana`, value: pos(r.ndci!), num: d3(r.ndci!), tag: "procjena" as const, state: r.m === k.month ? ("hot" as const) : undefined })),
        total: { label: `NDCI, ${monthName(k.month)}`, value: x, digits: 3, tag: "procjena" },
      },
    },
    {
      title: "Isto doba ranijih godina",
      html: `<p>Mjesec se poredi samo s istim morem u isto doba godine, plus-minus jedan mjesec, u ranijim godinama. Takvih vrijednosti ima ${n(k.base.length, 0)}, a srednja među njima, medijan, je <strong>${d3(k.med)}</strong>.</p><p>Ljeto i zima se tako nikad ne porede međusobno.</p>`,
      panel: {
        eq: `medijan<span class="op">=</span>${v(d3(k.med), "med")}`,
        bars: [
          { key: "min", label: "Najniža ranija", value: pos(sorted[0]), num: d3(sorted[0]), tag: "procjena" },
          { key: "med", label: `Medijan od ${n(k.base.length, 0)}`, value: pos(k.med), num: d3(k.med), tag: "procjena", state: "hot" },
          { key: "max", label: "Najviša ranija", value: pos(sorted[sorted.length - 1]), num: d3(sorted[sorted.length - 1]), tag: "procjena" },
          { key: `m${k.month}`, label: "Ovaj mjesec", value: pos(x), num: d3(x), tag: "procjena" },
        ],
        total: { label: "Medijan ranijih godina", value: k.med, digits: 3, tag: "procjena" },
      },
    },
    {
      title: "Koliko je daleko od uobičajenog",
      html: `<p>Uobičajeno kolebanje mjerimo medijanom odstupanja od medijana, MAD, ovdje ${d3(k.mad)}. Razlika ovog mjeseca od medijana podijeli se sa 1,4826 puta MAD.</p><p>Tako dobijemo <var>z</var> = <strong>${n(k.z, 2)}</strong>. Od 1 naviše bi bilo više ili manje nego obično, od 2 znatno.</p>`,
      panel: {
        eq: `<var>z</var><span class="op">=</span><span class="frac"><span>${d3(x)} − ${v(sub(k.med), "med")}</span><span>1,4826 · ${d3(k.mad)}</span></span><span class="op">=</span>${v(n(k.z, 2))}`,
        bars: [
          { key: "zabs", label: "Udaljenost z", raw: k.z < 0 ? "ispod medijana" : "iznad medijana", value: Math.min(1, Math.abs(k.z) / 3), num: n(Math.abs(k.z), 2), tag: "procjena", state: "hot" },
        ],
        mark: { at: 1 / 3, label: "crta: prag 1, traka do kraja je 3" },
        total: { label: "Robusni z", value: k.z, digits: 2, tag: "procjena" },
      },
    },
    {
      title: "Je li razlika veća od šuma",
      html: `<p>Razlika mora biti i dovoljno velika da ne bude šum satelita, za NDCI bar ${n(k.gate, 2)}. Ovdje je razlika od medijana ${d3(diff)}${diff >= k.gate ? ", što je iznad praga, pa vrijedi ono što kaže z" : ", ispod praga, pa je mjesec uobičajen bez obzira na z"}.</p><p>Alat za ovaj mjesec kaže: <strong>${standing}</strong>. Nikad ne kaže da je more sigurno ili nesigurno.</p>`,
      panel: {
        eq: `|${d3(x)} − ${sub(k.med)}|<span class="op">=</span>${v(d3(diff))}<span class="op">${diff >= k.gate ? "≥" : "&lt;"}</span>${n(k.gate, 2)}`,
        bars: [
          { key: "diff", label: "Razlika od medijana", value: Math.min(1, diff / (2 * k.gate)), num: d3(diff), tag: "procjena", state: "hot" },
          { key: "gate", label: "Prag šuma za NDCI", value: 0.5, num: n(k.gate, 3), tag: "procjena" },
        ],
        mark: { at: 0.5, label: "crta: prag šuma" },
        total: { label: `Ocjena: ${standing}`, value: k.z, digits: 2, tag: "procjena" },
      },
    },
    {
      title: "Koliko je pouzdan ovaj mjesec",
      html: `<p>Bodovi se saberu: čisti dani, dužina istorije i pokrivenost čistim pikselima, najviše po 2. Ovdje je to ${n(pts, 0)} od 6, pa je pouzdanost <strong>${CONF[k.status.confidence]}</strong>.</p><p>Satelit ne vidi bakterije ni zagađenje. Za kupanje važe samo laboratorijske ocjene Morskog dobra, koje stoje u svom bloku pored, i nikad se ne miješaju s ovim brojem.</p>`,
      panel: {
        eq: `bodovi<span class="op">=</span>${v(n(k.points.obs, 0), "obs")}<span class="op">+</span>${v(n(k.points.hist, 0), "hist")}<span class="op">+</span>${v(n(k.points.cov, 0), "cov")}<span class="op">=</span>${v(n(pts, 0))}`,
        bars: [
          { key: "obs", label: "Čisti dani", raw: `${n(k.status.obs, 0)} dana`, value: k.points.obs / 2, num: `${n(k.points.obs, 0)} / 2`, tag: "stvarni podaci" },
          { key: "hist", label: "Dužina istorije", raw: `${n(k.base.length, 0)} ranijih vrijednosti`, value: k.points.hist / 2, num: `${n(k.points.hist, 0)} / 2`, tag: "stvarni podaci" },
          { key: "cov", label: "Pokrivenost", raw: k.status.cov === null ? "nije zapisana" : `${n(100 * k.status.cov, 0)} %`, value: k.points.cov / 2, num: `${n(k.points.cov, 0)} / 2`, tag: "stvarni podaci" },
        ],
        total: { label: `Pouzdanost: ${CONF[k.status.confidence]}`, value: pts, digits: 0, unit: "od 6", tag: "procjena" },
      },
    },
  ];
}

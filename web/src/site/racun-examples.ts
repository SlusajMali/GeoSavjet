// Step builders for the live example on racun.html (racun-scrolly.ts draws them). Each one takes the app's own published
// data and returns the steps with every number computed here, so the page can never drift from the map.
import { weights as CROP_WEIGHTS, crops as CROPS } from "../../../data-prep/config/crops.json";
import { factorRows } from "../explain/templates";
import type { MunicipalityResult, Zone } from "../data/suitability";
import { fmt, type Bar, type Panel, type Step } from "./racun-scrolly";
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

/** The formula of data-prep/geosavjet/scoring.py on one zone's factor means: O = 100 · Σwf/Σw · min(caps). */
export function agriNumbers(cropId: string, means: Record<string, number | null>): AgriNumbers {
  const crop = (CROPS as Record<string, { sun: string }>)[cropId];
  if (!crop) throw new Error(`Nepoznata kultura ${cropId}`);
  const rows: AgriNumbers["rows"] = [];
  for (const r of factorRows(means)) {
    const w = (CROP_WEIGHTS as Record<string, number>)[r.key] ?? 0;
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
  const k = agriNumbers(cropId, z.factor_means);
  const rank = res.zones.indexOf(z) + 1;
  const ha = n(z.area_m2 / 10000, 1);
  const weightedRows = k.rows.filter((r) => r.w > 0);
  const maxW = Math.max(...weightedRows.map((r) => r.w));
  const tagOf = (key: string) => (key === "soil" ? "procjena" : "stvarni podaci") as Bar["tag"];
  const fBars = (hot?: string, only?: readonly string[]): Bar[] =>
    k.rows.map((r) => ({ key: r.key, label: r.label, value: r.f, num: n(r.f, 2), tag: tagOf(r.key), state: r.key === hot ? "hot" : only && !only.includes(r.key) ? "dim" : undefined }));
  const capList = CAPS.filter((c) => z.factor_means[c] !== null && z.factor_means[c] !== undefined);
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
    eq: `<var>M</var><span class="op">=</span>min(${capList.map((c) => (c === k.minKey ? v(n(z.factor_means[c]!, 2), c) : n(z.factor_means[c]!, 2))).join(";&nbsp;")})<span class="op">=</span>${v(n(k.M, 3))}`,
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

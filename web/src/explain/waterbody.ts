// Fixed Bosnian text templates for the status of one water body (lake, river, sea) in one month. Nothing here is AI.
// Rules: only "usual / higher / lower than the body's own history", how long it has lasted, how many clear observations
// stand behind it, how sure we are, and what the satellite cannot see. Never safe or unsafe, never a health verdict.
import type { BodyType, Confidence, Metric, Status } from "../analysis/waterstatus";

export const DISCLAIMER =
  "Ovo su satelitski pokazatelji (Sentinel-2), a ne laboratorijska mjerenja. Ništa ovdje nije izjava o ispravnosti vode za piće ni za kupanje, to utvrđuju ovlaštene laboratorije i nadležne službe.";

const MONTHS = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}.`;

const SUBJECT: Record<Metric, string> = {
  ndci: "Pokazatelj hlorofila (NDCI)",
  red: "Pokazatelj mutnoće (crveni kanal)",
  ext: "Površina vode",
};
const WORD: Record<Metric, { gore: string; dolje: string; uobicajeno: string }> = {
  ndci: { gore: "viši nego obično", dolje: "niži nego obično", uobicajeno: "u uobičajenom rasponu" },
  red: { gore: "viši nego obično", dolje: "niži nego obično", uobicajeno: "u uobičajenom rasponu" },
  ext: { gore: "veća nego obično", dolje: "manja nego obično", uobicajeno: "u uobičajenom rasponu" },
};
const REASON = {
  nema_snimaka: "nije bilo upotrebljivog snimka",
  oblaci: "oblaci, magla ili sjenke su prekrili vodu",
  led: "voda je bila pod ledom ili snijegom",
  malo_piksela: "ostalo je premalo čistih tačaka na vodi",
} as const;

/** "1 mjesec", "2 mjeseca", "5 mjeseci" */
export function mjeseci(n: number): string {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? "mjesec" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "mjeseca" : "mjeseci"}`;
}
export function danaVedrih(n: number): string {
  const a = n % 10, b = n % 100;
  if (n === 0) return "nijedan vedar dan";
  return `${n} ${a === 1 && b !== 11 ? "vedar dan" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "vedra dana" : "vedrih dana"}`;
}

const dec = (v: number, metric: Metric) => (metric === "ext" ? v.toFixed(v < 10 ? 2 : 1).replace(".", ",") + " km²" : v.toFixed(3).replace(".", ","));

/** The one-line headline for the chosen month. */
export function statusHeadline(label: string, metric: Metric, s: Status): string {
  const r = s.reading;
  if (r.value === null) return `${monthName(r.month)} nema vrijednosti: ${REASON[r.reason ?? "nema_snimaka"]}. Rupu ne popunjavamo.`;
  if (s.direction === "nema") return `${SUBJECT[metric]} je ${dec(r.value, metric)}, ali nema dovoljno istorije za poređenje.`;
  const w = WORD[metric][s.direction];
  return `${SUBJECT[metric]} je ${w} za ${label} u ovo doba godine.`;
}

/** How long the deviation has lasted, or null when it is "usual" or unknown. */
export function runText(s: Status): string | null {
  if (s.run.months < 1) return null;
  if (s.run.months === 1) return "To je prvi mjesec s ovim odstupanjem.";
  const gaps = s.run.span - s.run.months;
  return `Isto odstupanje traje ${mjeseci(s.run.months)} zaredom${gaps > 0 ? ` (preskočeni mjeseci bez snimka: ${gaps})` : ""}.`;
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  dobra: "dobra",
  ogranicena: "ograničena",
  slaba: "slaba",
  nema: "nema podataka",
};

/** One sentence on how sure we are, with the reasons in plain words. */
export function confidenceText(_type: BodyType, s: Status): string {
  if (s.confidence === "nema") return "Pouzdanost: nema podataka za ovaj mjesec.";
  const parts: string[] = [`${danaVedrih(s.obs)} u ovom mjesecu`, `${s.reading.baselineN} ranijih vrijednosti za isto doba godine`];
  if (s.cov !== null) parts.push(`${Math.round(s.cov * 100)} % površine vidljivo`);
  const notes: string[] = [];
  if (s.why.includes("malo_snimaka")) notes.push("vrijednost stoji na jednom vedrom danu");
  if (s.why.includes("kratka_istorija")) notes.push("istorija je kratka (od 2019. godine)");
  if (s.why.includes("mala_pokrivenost")) notes.push("satelit je vidio samo mali dio površine");
  if (s.why.includes("uski_tok")) notes.push("tok je uzak pa se voda i obala miješaju u istoj tački snimka");
  const base = `Pouzdanost: ${CONFIDENCE_LABEL[s.confidence]} (${parts.join(", ")}).`;
  return notes.length ? `${base} Razlog za oprez: ${notes.join("; ")}.` : base;
}

const COMMON = [
  "Bakterije i mikrobiološku ispravnost vode.",
  "Azot, fosfor, teške metale, naftu i druge zagađivače.",
  "Sve ispod površine: satelit vidi samo gornji sloj vode, ne dubinu ni zapreminu.",
  "Šta se dešava pod oblacima, ledom ili snijegom, takve mjesece ostavljamo praznim.",
  "Pravnu ocjenu: ovo nije službeni nalaz ni dozvola za kupanje ili piće.",
];
const BY_TYPE: Record<BodyType, string[]> = {
  lake: ["Razliku između algi i trske ili lokvanja, koji mogu dati sličan signal.", "Nivo vode koji određuje upravljanje akumulacijom: manja površina ne znači nužno sušu."],
  river: [
    "Uske tokove: tačka snimka je 10 m, pa se kod tokova užih od oko 30 m voda i obala miješaju.",
    "Sjenku kanjona i šume, koja može izgledati kao voda ili je sakriti.",
    "Nalete poslije kiše koji prođu između dva snimka.",
  ],
  sea: [
    "Talase, sunčev odsjaj i pjenu: takve tačke izbacujemo, pa mjesec može stajati na manje podataka.",
    "Plićak, pijesak i morsko dno uz obalu, koji mijenjaju boju vode bez veze s kvalitetom.",
    "Cvjetanje planktona ili zagađenje ispod površine, i uobičajena ispitivanja kupališta koja rade službe.",
  ],
};
export const cannotSee = (type: BodyType) => [...BY_TYPE[type], ...COMMON];

export const METRIC_NOTE: Record<Metric, string> = {
  ndci: "Odnos crvenog i crveno-rubnog kanala. Pokazatelj hlorofila, nije kalibrisan. Na moru su vrijednosti male i šumne pa se čitaju samo u odnosu na isto more u ranijim godinama.",
  red: "Refleksija crvenog kanala nad vodom. Pokazatelj mutnoće, nije kalibrisan.",
  ext: "Koliki dio okvira oko jezera satelit vidi kao vodu, u km².",
};

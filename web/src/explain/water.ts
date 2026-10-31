// Fixed Bosnian text templates for Monitoring kvaliteta vode (Latin script, ijekavica). Nothing here is AI: a later
// Claude + RAG call (GEO Savjetnik) can replace this module behind the same function.
// Rules: every number is either a satellite value (label "stvarni podaci") or a comparison/estimate (label "procjena").
// Nothing here says water is safe or unsafe; the satellite indices are not laboratory measurements.
import type { LakeState, Metric, MetricBreakdown, Reason, Standing, Trend } from "../analysis/water";
import { MIN_BASELINE } from "../analysis/water";

export const DISCLAIMER =
  "Ovo su satelitski pokazatelji (Sentinel-2), a ne laboratorijska mjerenja. Nije izjava o ispravnosti vode za piće ni za kupanje; to utvrđuju ovlaštene laboratorije i nadležne službe.";

const MONTH_LOCATIVE = ["januaru", "februaru", "martu", "aprilu", "maju", "junu", "julu", "augustu", "septembru", "oktobru", "novembru", "decembru"];

const METRIC_TITLE: Record<Metric, string> = {
  ext: "Površina vode",
  ndci: "Pokazatelj hlorofila-a (NDCI)",
  red: "Pokazatelj mutnoće (crveni kanal)",
};

/** Words for the comparison, by metric: the subject is "vrijednost" for the indices and "površina" for extent (both feminine). */
const SUBJECT: Record<Metric, string> = { ext: "Površina", ndci: "Vrijednost", red: "Vrijednost" };
const STANDING_WORD: Record<Metric, Record<Exclude<Standing, "nema_poredenja">, string>> = {
  ext: { znatno_nize: "znatno manja od uobičajene", nize: "manja od uobičajene", uobicajeno: "uobičajena", vise: "veća od uobičajene", znatno_vise: "znatno veća od uobičajene" },
  ndci: { znatno_nize: "znatno niža od uobičajene", nize: "niža od uobičajene", uobicajeno: "uobičajena", vise: "viša od uobičajene", znatno_vise: "znatno viša od uobičajene" },
  red: { znatno_nize: "znatno niža od uobičajene", nize: "niža od uobičajene", uobicajeno: "uobičajena", vise: "viša od uobičajene", znatno_vise: "znatno viša od uobičajene" },
};

const REASON_TEXT: Record<Reason, string> = {
  nema_snimaka: "nije bilo upotrebljivog snimka",
  oblaci: "oblaci, magla ili sjenke su prekrili jezero",
  led: "jezero je bilo pod ledom ili snijegom",
  malo_piksela: "ostalo je premalo čistih tačaka na vodi",
};

const QUALITY_TEXT: Record<LakeState["quality"], string> = {
  dobra: "Pouzdanost: dobra. Ima više vedrih snimaka i dovoljno istorije za poređenje.",
  ogranicena: "Pouzdanost: ograničena. Pogledajte napomene ispod.",
  slaba: "Pouzdanost: slaba. Vrijednosti stoje na malo snimaka ili su stare; ne oslanjajte se na njih.",
  nema: "Pouzdanost: nema podataka. Za ovo jezero nema upotrebljive satelitske vrijednosti.",
};

const NOTE_TEXT: Record<LakeState["qualityNotes"][number], string> = {
  malo_snimaka: "Posljednja vrijednost stoji na jednom vedrom danu.",
  stari_podaci: "Posljednja upotrebljiva vrijednost je starija od dva mjeseca.",
  led: "U posljednja tri mjeseca led ili snijeg su zaklanjali jezero.",
  oblaci: "U posljednja tri mjeseca oblaci su zaklanjali jezero.",
  mala_povrsina: "Jezero je malo: ima malo tačaka, sjenka šume i okolni teren utiču na signal, pa vrijednosti (naročito površina vode) jače variraju od mjeseca do mjeseca.",
  kratka_istorija: "Istorija je kratka (od 2019. godine), pa je poređenje s uobičajenim slabije.",
};

const CANNOT_SEE = [
  "Bakterije i mikrobiološku ispravnost vode.",
  "Hranjive materije (azot, fosfor), teške metale, naftu i druge zagađivače.",
  "Dubinu i zapreminu vode: vidimo površinu, ne dubinu.",
  "Sve što je ispod površine: satelit vidi samo gornji sloj vode.",
  "Šta se dešava pod oblacima, ledom ili snijegom.",
  "Razliku između algi i plutajućeg bilja, trske ili lokvanja: mogu dati sličan signal.",
  "Bilo kakvu pravnu ocjenu: ovo nije službeni nalaz ni dozvola za kupanje ili piće.",
];

const EXTRA_CANNOT_SEE: Record<string, string[]> = {
  skadarsko: ["Plavljenje obale i močvare: dio kopna u sezoni poplava može izgledati kao voda."],
  crno: ["Sjenku okolne šume i led do kasnog proljeća."],
  biogradsko: ["Sjenku okolne šume i led do kasnog proljeća."],
  plavsko: ["Led i snijeg zimi."],
  vrtac: ["Vodostaj ovdje prvenstveno zavisi od ispuštanja i padavina; ovo je retenciono jezero i može biti dijelom prazno."],
  slano: ["Nivo vode ovdje određuje upravljanje akumulacijom; manji nivo ne znači nužno sušu."],
  krupac: ["Nivo vode ovdje određuje upravljanje akumulacijom; manji nivo ne znači nužno sušu."],
  pivsko: ["Nivo vode ovdje određuje upravljanje akumulacijom; manji nivo ne znači nužno sušu."],
  liverovici: ["Nivo vode ovdje određuje upravljanje akumulacijom; manji nivo ne znači nužno sušu."],
};

export type Label = "stvarni podaci" | "procjena";

export interface WaterExplanation {
  headline: string;
  /** Short facts, each with its label. Satellite values are "stvarni podaci", comparisons and trends "procjena". */
  lines: Array<{ text: string; label: Label; metric?: Metric }>;
  confidence: string;
  notes: string[];
  cannotSee: string[];
  disclaimer: string;
}

function dec(n: number, digits: number): string {
  return n.toFixed(digits).replace(".", ",");
}

function monthText(m: string): string {
  const year = m.slice(0, 4);
  const name = MONTH_LOCATIVE[Number(m.slice(5, 7)) - 1];
  return `u ${name} ${year}. godine.`;
}

function valueText(metric: Metric, v: number): string {
  if (metric === "ext") return `${dec(v, v < 10 ? 2 : 1)} km²`;
  return dec(v, 3);
}

function trendText(metric: Metric, t: Trend): string | null {
  if (t.direction === "nema_procjene") return null;
  const years = `ljeta ${t.years} godina, jun do septembar`;
  if (t.direction === "bez_trenda") return `Kretanje kroz godine (${years}): nema jasnog smjera promjene.`;
  const what = metric === "ext" ? "površina vode" : metric === "ndci" ? "pokazatelj hlorofila-a" : "pokazatelj mutnoće";
  const verb = t.direction === "raste" ? "raste" : "pada";
  return `Kretanje kroz godine (${years}): ${what} ${verb}. To je pokazatelj smjera, a ne dokaz.`;
}

function metricLines(b: MetricBreakdown): WaterExplanation["lines"] {
  const out: WaterExplanation["lines"] = [];
  const title = METRIC_TITLE[b.metric];
  if (b.value === null || b.month === null) {
    out.push({ metric: b.metric, label: "procjena", text: `${title}: nema pouzdane vrijednosti (${REASON_TEXT[b.reason ?? "nema_snimaka"]}).` });
    return out;
  }
  out.push({ metric: b.metric, label: "stvarni podaci", text: `${title}: ${valueText(b.metric, b.value)} ${monthText(b.month)} Satelitska vrijednost, ne mjerenje na licu mjesta.` });
  if (b.reason) out.push({ metric: b.metric, label: "procjena", text: `Za noviji mjesec nema vrijednosti (${REASON_TEXT[b.reason]}), pa se prikazuje posljednja upotrebljiva.` });
  if (b.standing === "nema_poredenja") {
    const have = b.baseline?.n ?? 0;
    out.push({ metric: b.metric, label: "procjena", text: `Nema dovoljno istorije za poređenje: za isto doba godine ima ${have} prethodnih vrijednosti, a potrebno je bar ${MIN_BASELINE}.` });
  } else if (b.baseline) {
    const word = STANDING_WORD[b.metric][b.standing];
    out.push({
      metric: b.metric, label: "procjena",
      text: `U odnosu na isto doba godine u ranijim godinama (ranijih mjesečnih vrijednosti: ${b.baseline.n}, medijan ${valueText(b.metric, b.baseline.median)}) ${SUBJECT[b.metric].toLowerCase()} je ${word}.`,
    });
  }
  const tt = trendText(b.metric, b.trend);
  if (tt) out.push({ metric: b.metric, label: "procjena", text: tt });
  return out;
}

const HEADLINE: Record<LakeState["attention"], string> = {
  nema_poredenja: "nema dovoljno istorije za poređenje",
  bez_odstupanja: "bez izraženog odstupanja od uobičajenog za ovo doba godine",
  blago_odstupanje: "blago odstupanje od uobičajenog",
  izrazito_odstupanje: "izraženo odstupanje od uobičajenog; vrijedi provjeriti na licu mjesta",
};

/** Plain-language state of one lake. `lakeId` selects lake-specific "what the satellite cannot see" extras. */
export function explainLake(state: LakeState, kind?: string): WaterExplanation {
  const cannotSee = [...CANNOT_SEE, ...(EXTRA_CANNOT_SEE[state.id] ?? [])];
  const notes = state.qualityNotes.map((n) => NOTE_TEXT[n]);
  if (kind) notes.unshift(`Vrsta vodnog tijela: ${kind}.`);
  if (state.latestMonth === null) {
    return {
      headline: `${state.label}: nema upotrebljivih satelitskih podataka`,
      lines: [{ label: "procjena", text: "U posmatranom razdoblju nije bilo dovoljno vedrih snimaka da bi se dobila pouzdana vrijednost." }],
      confidence: QUALITY_TEXT.nema,
      notes,
      cannotSee,
      disclaimer: DISCLAIMER,
    };
  }
  const lines = (["ndci", "red", "ext"] as Metric[]).flatMap((m) => metricLines(state.metrics[m]));
  return {
    headline: `${state.label}: ${HEADLINE[state.attention]} (procjena)`,
    lines,
    confidence: QUALITY_TEXT[state.quality],
    notes,
    cannotSee,
    disclaimer: DISCLAIMER,
  };
}

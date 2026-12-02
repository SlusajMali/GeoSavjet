// Bosnian lines for "Moja parcela": frost and heat alerts (Open-Meteo forecast) and the NDVI history (Sentinel-2).
import { FROST_C, HEAT_C, winterHardened, type WeatherAlert } from "../analysis/frost";
import type { YearSplit } from "../analysis/ndvi";
import { cropAfterZa } from "./templates";

const num = (n: number, digits = 0) => n.toFixed(digits).replace(".", ",").replace("-", "−");
const ACC = ["nedjelju", "ponedjeljak", "utorak", "srijedu", "četvrtak", "petak", "subotu"];
const GEN = ["nedjelje", "ponedjeljka", "utorka", "srijede", "četvrtka", "petka", "subote"];
/** "sa srijede na četvrtak", "s utorka na srijedu" */
const night = (d: number) => { const from = GEN[(d + 6) % 7]; return `${/^[sšzž]/.test(from) ? "sa" : "s"} ${from} na ${ACC[d]}`; };
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} i ${a[a.length - 1]}`);


/** "Mraz moguć u noći sa srijede na četvrtak, −3 °C": the daily minimum falls in the early morning, so the night before it is named. */
export function alertLine(a: WeatherAlert, cropId: string): string {
  if (a.kind === "heat") {
    return `Vrućina do ${num(a.extremeC)} °C u ${list(a.dates.map((d) => ACC[dow(d)]))}. Biljke tada trebaju više vode.`;
  }
  const nights = a.dates.map((d) => night(dow(d)));
  const head = `Mraz moguć ${nights.length === 1 ? "u noći" : "u noćima"} ${list(nights)}, ${num(a.extremeC)} °C (vazduh na 2 m).`;
  if (a.dates.some((d) => winterHardened(cropId, d))) return `${head} Za ${cropAfterZa(cropId)} je to jači mraz od onog koji podnosi i zimi, pa grane i lišće mogu stradati.`;
  return a.sensitive
    ? `${head} To je osjetljiv period za ${cropAfterZa(cropId)} (pupoljci, cvijet ili mladi plod).`
    : `${head} Za ${cropAfterZa(cropId)} ovo nije osjetljiv period, pa je šteta malo vjerovatna.`;
}

/** frostC: the crop's frost limit for the week (lower for olive in winter). */
export function calmLine(frostC = FROST_C): string {
  return `Narednih 7 dana bez mraza od ${num(frostC)} °C i niže i bez vrućine od ${HEAT_C} °C i više.`;
}

export const ALERT_NOTE = "Prognoza važi za šire područje (ćelija modela od 1 do 11 km), ne za samu parcelu. Uvale i doline mogu biti hladnije. Pragovi su privremeni, čekaju potvrdu agronoma.";

/** Short reading of the NDVI series, or an honest line when the sky was never clear enough. */
export function ndviLines(split: YearSplit): string[] {
  const last = split.recent[split.recent.length - 1];
  if (!last) return ["Za ovu tačku u zadnjih 12 mjeseci nema nijednog snimka bez oblaka."];
  const [y, m, d] = last.date.split("-");
  const lines = [`Zadnji snimak bez oblaka: ${Number(d)}. ${Number(m)}. ${y}., NDVI ${num(last.ndvi, 2)}.`];
  if (split.recentMean !== null && split.beforeMean !== null) {
    const diff = split.recentMean - split.beforeMean;
    const word = Math.abs(diff) < 0.05 ? "slično kao" : diff > 0 ? "više nego" : "manje nego";
    lines.push(`Prosjek zadnjih 12 mjeseci ${num(split.recentMean, 2)}, ${word} godinu ranije (${num(split.beforeMean, 2)}).`);
  }
  return lines;
}

/** The search itself found no Sentinel-2 scene (not the same as "every scene was cloudy"). */
export const NDVI_NO_SCENES = "Servis za ovu tačku nije vratio nijedan satelitski snimak iz zadnje dvije godine. Pokušajte kasnije.";

/** A remembered parcel whose point has no score any more (data rebuilt, or the point is now water, built-up land or outside). */
/** One text for a browser that refuses to remember: the plain line, and the line for Moja parcela. */
export const STORAGE_BLOCKED = "Ovaj pregledač ne dozvoljava pamćenje (privatni prozor ili blokirani podaci).";
export const STORAGE_BLOCKED_MP = `${STORAGE_BLOCKED.slice(0, -1)}, pa Moja parcela ne može raditi ovdje.`;
export const STALE_PARCEL = "Za zapamćenu tačku više nemamo procjenu: podaci su u međuvremenu osvježeni ili tačka sada pada na vodu, izgrađeno zemljište ili van opštine. Označite parcelu ponovo na karti ili je zaboravite.";

/** More than half of the point reads got no answer: the gaps are the service, not the clouds. */
export const ndviServiceLine = (failed: number, checked: number) =>
  `Satelitski servis nije odgovorio na ${failed} od ${checked} upita, pa podaci nisu potpuni. Pokušajte kasnije.`;
export const NDVI_WAIT = "Učitavamo satelitske snimke. Obično traje 10 do 30 sekundi, a može potrajati i do dva minuta.";
export const SAVED_EMPTY = "Za zapamćenu parcelu ova opština više nema ocjenu za izabranu kulturu, pa parcelu ne možemo prikazati. Izaberite opštinu ponovo ili zaboravite parcelu.";

export const NDVI_NOTE = "NDVI mjeri koliko je zelenila na snimku, od 0 (golo tlo) do oko 0,9 (gusta zelena biljka). Jedna tačka od 10 × 10 m na mjestu oznake, najviše jedan snimak u pola mjeseca. Trava i korov među redovima takođe su zeleni, pa nizak NDVI ljeti ne znači uvijek bolesnu biljku.";

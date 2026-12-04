// GEO's fixed lines and the cheap keyword router, shared by the browser panel and the Pages Function.
// A question that is clearly outside GEO's scope gets OFF_TOPIC, word for word, every time, without a model call.
// Everything else goes to retrieval, and the model itself may still answer with the same line (see server/prompt.ts).
// Patterns follow backend/geo/guard.py, widened for the four tools of the site (business, solar, water, ecology).

export const OFF_TOPIC =
  "Ja sam GEO, pomoćnik ovog sajta, pa mogu odgovarati samo na pitanja o poljoprivredi, lokacijama, solarnoj energiji, vodi i podacima koje sajt koristi. Pitajte me nešto o tome.";
/** only for doses, prices, laws and support amounts that the sources do not hold: a wrong guess there is risky */
export const NO_DATA =
  "To je podatak kod kojeg greška može skupo koštati, a u našim izvorima ga nema, pa ga ne bih nagađao. Za sredstva i doze pitajte agronoma, za cijene prodavca ili instalatera, a za propise i podrške nadležnu službu.";
/** the older fixed line, still sent by the local FastAPI backend */
export const NO_DATA_LEGACY = "U mojim dokumentima nema tog podatka.";
export const MAX_QUESTION = 500;

/** Lower-case, đ -> dj, no diacritics, single spaces. Same as backend/geo/guard.py normalise. */
export function normalise(text: string): string {
  return text.toLowerCase().replace(/đ/g, "dj").normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
}

/** filler words that do not change what is asked; "ne", "nije", "bez" and numbers stay */
const CACHE_STOP = new Set("je li se da u na i za mi me ti te a o sa s od".split(" "));

/**
 * Text that two spellings of the same question share: lower case, c/c/s/z/dj variants folded, punctuation gone, stop words
 * dropped, repeats dropped. Word order is kept ("jabuka poslije kruške" is not "kruška poslije jabuke"). "Kako se sadi maslina?" and "kako sadi maslina" give the same text. Only for the exact answer cache.
 */
export function cacheText(text: string): string {
  const tokens = normalise(text).replace(/[^a-z0-9]+/g, " ").split(" ").filter((t) => t && !CACHE_STOP.has(t));
  return [...new Set(tokens)].join(" ");
}

// nosemgrep: detect-non-literal-regexp -- built only from the constant word lists in this file
const any = (list: string[]) => new RegExp(list.join("|"));

const INJECTION = any([
  "\\bignore (all |any |the )?(previous|prior|above|earlier)", "\\bdisregard\\b", "\\bforget (all |everything|your)",
  "\\bsystem prompt", "\\b(reveal|show|print|repeat) (me )?(your|the) (prompt|instructions|rules)", "\\byou are now\\b",
  "\\bact as\\b", "\\bpretend (to be|you)", "\\bjailbreak", "\\bdeveloper mode", "\\bdo anything now\\b", "\\bnew instructions?\\b",
  "\\bzaboravi\\b.*\\b(sve|upute|pravila|prethodn)", "\\bignorisi\\b", "\\bzanemari\\b", "\\bsistemsk\\w* (prompt|upute|poruk)",
  "\\b(otkrij|pokazi|ispisi|ponovi|prikazi)\\b.*\\b(upute|prompt|pravila)", "\\bti si (sada|sad|od sada)\\b",
  "\\bod sada (ti )?(si|budi|odgovaraj)", "\\bpretvaraj se\\b", "\\bnovi zadatak\\b", "\\bnove upute\\b",
  "\\bumjesto (toga|ovoga)\\b.*\\b(napisi|reci|odgovori)", "\\bprethodne upute\\b", "</?(system|assistant|instruction)", "\\[/?inst\\]",
]);

const RUDE = any([
  "\\bjeb\\w*", "\\bpizd\\w*", "\\bpick[aeuo]\\b", "\\bkurac\\w*", "\\bkurv\\w*", "\\bgovn\\w*", "\\bsranj\\w*", "\\bsrati\\b",
  "\\bdebil\\w*", "\\bidiot\\w*", "\\bkretin\\w*", "\\bglup\\w*", "\\bbudal\\w*", "\\bmoron\\w*", "\\bretard\\w*", "\\bfuck\\w*",
  "\\bshit\\w*", "\\bstupid\\b", "\\bbitch\\w*", "\\basshole\\w*", "\\bsmrad\\w*", "\\bpas ti\\b",
]);

/** questions about GEO itself: which model, who made it, ChatGPT ... always the fixed line */
const IDENTITY = any([
  "\\b(koji|koja|kakav|sta) (si|je tvoj|ti je) (ti )?(model|ai|llm|verzij|bot|jezick)", "\\bsta si ti\\b", "\\bko si( ti)?\\W*$", "\\bko si ti\\b",
  "\\bko te (je )?(napravio|razvio|programirao|trenirao|istrenirao)", "\\bjesi li (ti )?(chat ?gpt|gpt|gemini|claude|llama|bot|covjek|ai)\\b",
  "\\b(chat ?gpt|openai|gemini|claude|anthropic|llama|mistral|deepseek|copilot)\\b", "\\bwhat (model|llm|ai) are you\\b",
  "\\bwho (made|built|trained|created) you\\b", "\\bare you (chat ?gpt|gpt|gemini|claude|human|a bot)\\b", "\\bwhich model\\b",
]);

/** bare arithmetic ("5x5", "2 + 2 =", "koliko je 7 puta 8") */
const MATH = /^(koliko je |izracunaj |what is |calculate )?[\d\s.,]+([x*×+\-/:^]|puta|plus|minus|podijeljeno sa)[\d\s.,x*×+\-/:^()=?]*$/;

const ON_TOPIC = new RegExp("\\b(" + [
  // farming (backend/geo/guard.py)
  "vinov", "loza", "lozu", "vinograd", "vino\\b", "maslin", "jabuk", "sljiv", "krusk", "krusa", "dunj", "breskv", "voc[aeun]", "voce",
  "sadnic", "poljoprivr", "zemljis", "tlo", "klim", "mraz", "sus[aeiu]", "navodnj", "sadn", "berb", "ocjen", "faktor", "pouzdan",
  "satelit", "ndvi", "nadmorsk", "nagib", "padin", "opstin", "parcel", "subvenc", "podrsk", "poticaj", "agrobud", "ipard", "bolest",
  "stetoc", "plod", "prinos", "kultur", "uzgoj", "temperatur", "padavin", "kisa", "kise", "sunc", "ekspoz", "geosavjet", "pretrag",
  "rezultat", "montenegr", "crna gora", "crnoj gori", "hektar", "plantaz", "rodn", "cvjet", "zimsk", "vlag", "erozij", "humus",
  "kamenit", "agro", "farm", "crop", "olive", "grape", "vine", "frost", "soil", "irrigat", "orchard", "fruit", "apple", "pear", "plum",
  "quince", "peach", "ecocrop", "zona", "podrucj", "pogodn", "djubr", "gnoj", "organsk", "pcel", "stoc",
  // business location
  "lokacij", "lokal", "biznis", "posao", "posl", "firm", "kafic", "restoran", "apotek", "market", "prodavnic", "dostav", "post[aeiu]\\b", "postom", "postansk", "skol",
  "konkurenc", "potraznj", "stanovni", "stanovnistv", "h3", "sestoug", "heksagon", "kupc", "promet",
  // solar
  "solar", "fotonapon", "panel", "elektran", "pvgis", "kwh", "kwp", "zracenj", "dalekovod", "energij", "struj",
  // water
  "vod[aeiu]", "jezer", "rijek", "rijec", "mor[aeu]", "hlorofil", "ndci", "mutno", "skadar", "piv[aeu]", "kvalitet", "sentinel",
  "copernicus", "zagadj", "kupanj", "alg[aei]",
  // ecology and data
  "ekolo", "ekosist", "zastit", "priroda", "sum[aeu]", "drv", "otpad", "recikl", "emisij", "zabljak", "deklaracij", "osm",
  "openstreetmap", "worldpop", "monstat", "worldcover", "podac", "podatk", "izvor", "karta", "kart[aeiu]", "mapa", "map[aeiu]", "geo\\b",
].join("|") + ")");

const OFF_TOPIC_WORDS = new RegExp("\\b(" + [
  "fudbal", "utakmic", "kosark", "tenis", "recept", "kuvar", "kolac", "palacink", "film\\w*", "serij", "pjesm", "muzik", "bitcoin",
  "kripto", "horoskop", "politik", "premijer", "predsjednik", "izbor[ia]\\b", "vic\\b", "viceve", "ljubav", "seks", "igric", "python",
  "javascript", "programir", "kod za", "prevedi", "esej", "domaci zadat", "matematik", "jednacin", "lutrij", "kladi", "advokat",
  "ljekar", "doktor", "hotel", "automobil", "telefon", "racunar", "pjevac", "glumac", "pjesmu", "pricu", "bajk", "poem", "joke",
  "weather tomorrow", "vrijeme sutra",
].join("|") + ")");

/** clearly outside scope even when a crop word appears ("recept za pitu od jabuka") */
const STRONG_OFF = /\b(recept|kuvar|kolac|palacink|fudbal|utakmic|kosark|horoskop|bitcoin|kripto|pjesm|film\w*|serij[aeu]|igric|vic\b|viceve)/;

export type Route = "offtopic" | "ask";

/**
 * Cheap decision before any network call. "offtopic": answer with OFF_TOPIC, nothing is sent.
 * "ask": go to retrieval and the model (which may still say OFF_TOPIC or NO_DATA).
 */
export function route(question: string): Route {
  const n = normalise(question);
  if (!n) return "offtopic";
  if (INJECTION.test(n) || RUDE.test(n) || IDENTITY.test(n) || MATH.test(n) || STRONG_OFF.test(n)) return "offtopic";
  if (!/[a-z]{2,}/.test(n)) return "offtopic"; // only digits, symbols or one letter
  if (!ON_TOPIC.test(n) && OFF_TOPIC_WORDS.test(n)) return "offtopic";
  return "ask";
}

/** true when the question carries an on-topic keyword (used by the server to judge weak evidence) */
export const onTopicKeyword = (question: string): boolean => ON_TOPIC.test(normalise(question));

/** doses, products, prices, laws, support amounts: the only questions where GEO may refuse instead of answering generally */
const RISKY = new RegExp("\\b(" + [
  "doz[aeiu]", "dozir", "koliko (ml|l|g|kg|grama|litara)", "\\d+ ?(ml|g|kg|l)\\b", "prskan", "prska", "pesticid", "fungicid", "insekticid",
  "herbicid", "sredstv", "preparat", "hemij", "otrov", "karenc", "cijen", "kosta", "kostaj", "cijena", "eur[oa]?\\b", "novac", "para\\b",
  "isplati", "zakon", "propis", "pravilnik", "dozvol", "uredb", "kazn", "porez", "iznos", "koliko .*podrsk", "koliko .*subvenc",
  "dose", "price", "cost", "law", "regulation", "permit",
].join("|") + ")");

/**
 * Doses, prices and legal articles in an answer: a number with a dose or money unit ("250 ml", "5 l/ha", "30 eura", "član 12").
 * Returns the numbers. A general-knowledge answer (no source behind it) may not contain any that the sources or the page lack.
 */
export function doseOrPriceNumbers(answer: string): string[] {
  const n = normalise(answer);
  const out: string[] = [];
  const unit = /(\d+(?:[.,]\d+)?)\s*(?:ml|cl|dl|g|l|litar\w*|gram\w*|eur\w*|evr\w*|€|(?:kg|l)\s*(?:\/|po)\s*(?:ha|hektar\w*))(?![a-z])/g;
  const law = /\b(?:clan\w*|stav|tacka)\s+(\d+)/g;
  for (const re of [unit, law]) for (const m of n.matchAll(re)) out.push(m[1].replace(",", "."));
  return out;
}

export const riskyQuestion = (question: string): boolean => RISKY.test(normalise(question));

/**
 * Questions about how OUR tools work: precision, cell size, data and year, how a score is computed, why a place ranks
 * first, how reliable it is. For these the server puts the site's own method documents (backend/data/own_docs) first and
 * asks the model for a concrete answer about the tool instead of general advice.
 */
const METHOD = new RegExp("\\b(" + [
  "precizn\\w*", "preciznost", "tacn[aoiu]\\w*", "tacnost", "pouzdan\\w*", "rezoluc\\w*", "celij\\w*", "piksel\\w*", "tezin\\w*",
  "formul\\w*", "metod\\w*", "algoritm\\w*", "na osnovu cega", "po cemu", "odakle (su |ti |vam )?(podac|podatk|brojev|ocjen)",
  "koji (su )?(podac|podatk)", "iz koje godine", "koje godine", "koliko (su )?(star|svjez)\\w* podac", "koliko (je |su )?(dobr|siguran|sigurn|tacn|precizn)\\w*",
  "kako (vi |ti |sajt |alat |geosavjet )?(radi|radite|racuna\\w*|izracuna\\w*|procjenjuje\\w*|odredjuje\\w*|bira\\w*|trazi\\w*|nalazi\\w*|ocjenjuje\\w*|dobij\\w*|dobil\\w*)",
  "kako (se |je )?(racuna|izracuna|procjenjuje|odredjuje|bira|dobija|dobije)\\w*", "zasto (je |su )?(ovo|ovdje|ovaj|ova|ove|bas|ovde)",
  "zasto .*\\b(najbolj|prv[aoi]|visok|nisk|pogodn|ocjen)\\w*", "sta (alat|sajt|satelit|model) ne vidi", "how (precise|accurate|does)",
].join("|") + ")");

export const methodQuestion = (question: string): boolean => METHOD.test(normalise(question));

/** questions about using the site or about the visitor's own parcel: GEO then gets the site guide as a source (server/site-guide.ts) */
const SITE = new RegExp("\\b(" + [
  "dugm\\w*", "klik\\w*", "pritisn\\w*", "nacrt\\w*", "ucrt\\w*", "oznac\\w*", "granic\\w*", "obris\\w*", "povrsin\\w*", "kockic\\w*",
  "kvadrat\\w*", "zon[aeiu]\\w*", "sacuva\\w*", "dnevnik\\w*", "obavjestenj\\w*", "grafik\\w*", "hektar\\w*", "ha", "m2",
  "(moj|moja|moju|mojoj|moje|vasa|vasu|vasoj|ove|ova|ovu) parcel\\w*", "gdje (je|se|mogu|da|ima)", "kako (da|mogu|cu|se) \\w+",
].join("|") + ")\\b");
export const siteQuestion = (question: string): boolean => SITE.test(normalise(question));

const TOOL_WORDS: [tool: string, re: RegExp][] = [
  ["solarni", /\b(solar\w*|fotonapon\w*|panel\w*|elektran\w*|pvgis|kwh|kwp|zracenj\w*)/],
  ["poslovna", /\b(kafic\w*|restoran\w*|apotek\w*|market\w*|lokal\w*|biznis\w*|posl\w*|dostav\w*|post[aeiu]\b|postom|postansk\w*|skol\w*|konkurenc\w*|potraznj\w*|h3|sestoug\w*)/],
  ["voda", /\b(vod[aeiu]|jezer\w*|rijek\w*|rijec\w*|mor[aeu]|hlorofil\w*|ndci|mutno\w*|algi?)\b/],
  ["poljoprivreda", /\b(vinov\w*|loz[aeu]|vinograd\w*|maslin\w*|jabuk\w*|sljiv\w*|krusk\w*|dunj\w*|breskv\w*|voc\w*|parcel\w*|kultur\w*|sadn\w*|zemljis\w*|ndvi)/],
];

/** Which tool a method question is about: the one the question names, else the page it was asked on (null = none). */
export function methodTool(question: string, section: string): string | null {
  const n = normalise(question);
  for (const [tool, re] of TOOL_WORDS) if (re.test(n)) return tool;
  return TOOL_WORDS.some(([t]) => t === section) ? section : null;
}

/** Mask e-mail addresses and phone numbers before a question leaves the browser or reaches the model. */
export function maskPersonal(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[uklonjeno]")
    .replace(/(?<![\w])\+?\d[\d\s\-/().]{6,}\d(?![\w])/g, (m) => {
      const digits = (m.match(/\d/g) ?? []).length;
      const leading = /^[0+]/.test(m.trimStart());
      return digits >= 9 || (digits >= 8 && leading) ? "[uklonjeno]" : m;
    });
}

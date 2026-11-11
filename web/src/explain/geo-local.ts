// Answers GEO can give without the backend: fixed templates (not a model). Shown when the server is not reachable.
import { CANNOT_SEE, confidenceText } from "./templates";

export interface LocalQuestion {
  id: string;
  question: string;
  answer: string;
}

export const LOCAL_NOTE = "Odgovor iz šablona, ne iz modela. Nije stručni savjet.";

export const LOCAL_QUESTIONS: LocalQuestion[] = [
  {
    id: "pouzdanost",
    question: "Šta znači pouzdanost?",
    answer: `${confidenceText("visoka")} ${confidenceText("srednja")} ${confidenceText("niska")}`,
  },
  {
    id: "ne-vidi",
    question: "Šta satelit ne vidi?",
    answer: `Procjena ne pokriva: ${CANNOT_SEE.map((t) => t.toLowerCase()).join("; ")}.`,
  },
  {
    id: "tezine",
    question: "Odakle ocjena?",
    answer:
      "Ocjena (0 do 100) miješa šest faktora: nadmorsku visinu, nagib, izloženost suncu, stanje vegetacije sa satelita, padavine i vlažnost. Uz to, zimski minimum, temperatura u sezoni rasta, nadmorska visina i nagib djeluju kao ograničenja, pa najlimitirajući od njih množi ocjenu naniže. Vrsta zemljišta služi samo kao maska, da se izbace izgrađeni, vodeni i neodgovarajući dijelovi. Težine faktora su privremene, čeka potvrdu agronoma.",
  },
  {
    id: "prag",
    question: "Zašto je prag 60?",
    answer: "Područje se izdvaja kao pogodno kada je ocjena 60 ili veća. To je privremeni prag, čeka potvrdu agronoma.",
  },
];

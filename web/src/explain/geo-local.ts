// Answers GEO can give without the backend: fixed templates (not a model). Shown when the server is not reachable.
import { CANNOT_SEE, confidenceText } from "./templates";

export interface LocalQuestion {
  id: string;
  question: string;
  answer: string;
}

export const LOCAL_NOTE = "Odgovor iz šablona, ne iz modela. Nije savjet agronoma.";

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
      "Ocjena (0 do 100) spaja devet faktora: nadmorsku visinu, nagib, vrstu zemljišta, zimske temperature, temperaturu u sezoni rasta, padavine, vlažnost, izloženost suncu i stanje vegetacije sa satelita. Težine faktora su privremene, čeka potvrdu agronoma.",
  },
  {
    id: "prag",
    question: "Zašto je prag 60?",
    answer: "Područje se izdvaja kao pogodno kada je ocjena 60 ili veća. To je privremeni prag, čeka potvrdu agronoma.",
  },
];

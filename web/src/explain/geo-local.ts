// Answers GEO can give without the backend: fixed templates (not a model). Shown when the server is not reachable.
import { CANNOT_SEE } from "./templates";
import { confidenceTextV2 } from "./classes";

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
    answer: `${confidenceTextV2("visoka")} ${confidenceTextV2("srednja")} ${confidenceTextV2("niska")}`,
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
      "Svaka kultura ima svoje granice za svaku osobinu mjesta, od zimskog i kasnog mraza i toplote do nagiba, visine i kiselosti zemljišta, po pravilima FAO procjene zemljišta. Svaka osobina dobije ocjenu od 0 do 100, a najslabija najviše odlučuje, pa iz njih nastaje indeks i klasa: vrlo pogodno, pogodno uz ograničenja, manje pogodno ili nepogodno. Gdje preovladava šuma, mjesto je najviše manje pogodno, jer bi prije sadnje trebalo krčenje, a postojeći zasadi zadržavaju ocjenu. Izgrađeno, voda, putevi i nacionalni parkovi nemaju ocjenu. Granice su privremene i čekaju potvrdu agronoma.",
  },
  {
    id: "prag",
    question: "Kada je mjesto pogodno?",
    answer: "Indeks iznad 75 je vrlo pogodno, od 50 pogodno uz ograničenja, od 25 manje pogodno, a ispod toga nepogodno. Područje na karti čine susjedne ćelije koje su vrlo pogodne ili pogodne uz ograničenja, ukupno bar 2000 m².",
  },
];

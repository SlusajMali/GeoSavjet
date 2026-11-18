// GEO panel without the DOM: starter questions per page, the status machine and the texts for each state.
// Kept separate so the rules are unit-tested (geo-chat-model.test.ts) and the panel file stays about markup and motion.
import type { GeoHealth, GeoSection, ReplyKind } from "../agent/geo";

export interface SectionCopy {
  /** wing colour of the GEO satellite (see site/geo.ts) */
  sec: string;
  lede: string;
  starters: string[];
}

export const SECTION_COPY: Record<GeoSection, SectionCopy> = {
  poljoprivreda: {
    sec: "sec-agri",
    lede: "Pitajte o kulturama, mrazu, zemljištu, podrškama ili o tome kako se računa ocjena. Odgovaram iz agronomskih dokumenata i kažem odakle.",
    starters: ["Koliko je maslina osjetljiva na mraz?", "Kako zaštititi voćnjak od proljećnog mraza?", "Šta znači pouzdanost ocjene?", "Koje podrške nudi IPARD III?"],
  },
  poslovna: {
    sec: "sec-poslovna",
    lede: "Pitajte kako alat bira mjesto za lokal, odakle su podaci o stanovništvu i konkurenciji i šta karta ne vidi.",
    starters: ["Kako se računa ocjena lokacije?", "Zašto je udaljenost vazdušna, a ne po putu?", "Šta alat ne vidi kod izbora lokala?"],
  },
  solarni: {
    sec: "sec-solarni",
    lede: "Pitajte kako se računa prinos solarne elektrane, koliko se model slaže s PVGIS-om i šta karta ne vidi.",
    starters: ["Kako se računa prinos po kWp?", "Koliko se model razlikuje od PVGIS-a?", "Šta model ne vidi kod solarne elektrane?"],
  },
  voda: {
    sec: "sec-voda",
    lede: "Pitajte šta znače hlorofil i mutnoća na karti, s čim se vrijednosti porede i zašto karta ne kaže da je voda sigurna.",
    starters: ["Šta znači hlorofil na karti?", "Da li karta kaže je li voda sigurna?", "Zašto se poredi s istim mjesecom ranijih godina?"],
  },
  ekoloska: {
    sec: "sec-ekoloska",
    lede: "Pitajte o klimatskim promjenama, prilagođavanju i ekološkoj državi. Odgovaram iz dokumenata s izvorom.",
    starters: ["Kako se Crna Gora prilagođava klimatskim promjenama?", "Koji su klimatski rizici za poljoprivredu?", "Šta znači da je Crna Gora ekološka država?"],
  },
  opste: {
    sec: "sec-agri",
    lede: "Pitajte o podacima i alatima sajta: poljoprivreda, poslovne lokacije, solarna energija i voda.",
    starters: ["Odakle su podaci na sajtu?", "Da li je ovo vještačka inteligencija?", "Ko donosi odluku, ja ili aplikacija?"],
  },
};

/** "daily": the site-wide daily cap is used up (only learnt from a reply, cleared on the next UTC day by a new health check) */
export type Status = "checking" | GeoHealth;

export interface PanelState {
  open: boolean;
  view: "chat" | "list";
  status: Status;
  busy: boolean;
}

export type Action =
  | { type: "open" }
  | { type: "close" }
  | { type: "view"; view: "chat" | "list" }
  | { type: "health"; status: Status }
  | { type: "send" }
  | { type: "reply"; kind: ReplyKind | "local" };

export const initialState = (): PanelState => ({ open: false, view: "chat", status: "checking", busy: false });

export function reduce(s: PanelState, a: Action): PanelState {
  switch (a.type) {
    case "open":
      return { ...s, open: true };
    case "close":
      return { ...s, open: false, view: "chat" };
    case "view":
      return { ...s, view: a.view };
    case "health":
      return { ...s, status: a.status };
    case "send":
      return s.busy ? s : { ...s, busy: true, view: "chat" };
    case "reply": {
      // an answer proves the server is fine; these three kinds change what the panel can do next
      const status: Status =
        a.kind === "nokey" || a.kind === "region" || a.kind === "down" || a.kind === "daily" ? a.kind
        : a.kind === "local" || a.kind === "limit" || a.kind === "busy" ? s.status
        : "ready";
      return { ...s, busy: false, status };
    }
  }
}

/** may the visitor type a free question? (fixed off-topic answers work offline, but a disabled field is clearer) */
export const canType = (s: PanelState) => !s.busy && (s.status === "ready" || s.status === "checking");

export const STATUS_TEXT: Record<Exclude<Status, "ready">, string> = {
  checking: "",
  nokey: "GEO još nije uključen na ovom sajtu: ključ nije podešen na serveru. Ostatak sajta radi normalno.",
  region: "GEO nije dostupan iz vaše zemlje: besplatni jezički model koji koristimo ne smije se nuditi posjetiocima iz EU, EEA, Velike Britanije i Švicarske.",
  down: "GEO se trenutno ne javlja. Ostatak sajta radi normalno, a GEO možete pokušati ponovo malo kasnije.",
  daily: "GEO je za danas iskoristio dnevni limit, pokušajte sutra. Ostatak sajta radi normalno.",
};

export const PLACEHOLDER: Record<Status, string> = {
  checking: "Pitajte GEO",
  ready: "Pitajte GEO",
  nokey: "GEO još nije uključen",
  region: "GEO nije dostupan iz vaše zemlje",
  down: "GEO se trenutno ne javlja",
  daily: "Dnevni limit je iskorišten",
};

/** short label for a fixed reply, shown above its text */
export const KIND_LABEL: Partial<Record<ReplyKind | "local", string>> = {
  general: "opšte znanje modela, nije iz naših izvora",
  offtopic: "van teme",
  nodata: "nema izvora",
  limit: "previše pitanja",
  daily: "dnevni limit",
  busy: "zauzet",
  down: "bez veze",
  nokey: "nije uključen",
  region: "nedostupno",
  local: "šablon, ne model",
};

// GEO's guide to the site's own controls, by their visible names and where they sit. The handler adds the guide of the
// current page as a numbered "GeoSavjet" source when the question is about using the site or the visitor's parcel, so an
// answer from it is credited to our site, not to "opšte znanje". Names were read from the live pages on 2026-12-02.
// UPDATE when the Moja parcela redesign (vol3 task 19) lands: its buttons and step names may change.

export const SITE_GUIDE_TITLE = "GeoSavjet: vodič kroz sajt";

const PARCELA = [
  "Moja parcela (kartica \"Moja parcela\" u zaglavlju, pored Pametne poljoprivrede): pregled jedne sačuvane parcele. Na vrhu je red s nazivom, kulturom, opštinom i površinom, ako je granica ucrtana. Ispod su dugmad \"Označi granice\" (ili \"Uredi granice\" kad granica postoji) i \"Promijeni parcelu\".",
  "Koraci, redom niz stranicu: Danas, Dnevnik, Narednih 7 dana, Sezona.",
  "Danas: karta parcele s oznakom \"Vaša parcela\", Dnevni izvještaj (Glavni rizik, Šta uraditi danas, Voda narednih 7 dana, Zaštita) i dugme \"Zalio sam danas\" sa + i − za milimetre, pa \"Poništi\".",
  "Granica parcele: dugme \"Označi granice\" ispod naslova otvara uređivač na karti Danas. Dodirnite uglove parcele redom, ugao pomjerate prevlačenjem, \"Dodaj ugao u sredini karte\", \"Poništi zadnji ugao\", \"Zatvori oblik\", pa \"Sačuvaj granice\" ili \"Odustani\". Najmanje 3, najviše 12 uglova. Sačuvana granica je bijela linija na karti, a površinu sajt računa iz uglova. Granica se čuva samo u ovom pregledaču.",
  "Zone: kad je granica ucrtana, satelit Sentinel-2 dijeli parcelu na kvadrate od 20 x 20 m i boji ih \"slabije od prosjeka\" ili \"jače od prosjeka\" na karti Danas i u koraku Sezona. Bez granice zone se ne računaju (naslov \"Zone traže granice parcele\"), a satelit čita samo jedan kvadrat od 20 x 20 m oko tačke. Ako unutar granice stane manje od 12 punih kvadrata, parcela je premala za zone.",
  "Sezona: grafikon zelenila (NDVI) kroz sezonu i opis zona. Dnevnik: \"Zapiši u dnevnik\", vrste unosa prskanje, navodnjavanje, đubrenje, obrada, berba, pa \"Upiši u dnevnik\"; \"Preuzmi dnevnik\" i \"Učitaj dnevnik\" čuvaju kopiju. Narednih 7 dana: prognoza i radar kiše s dugmetom \"Pusti\".",
  "Svaki panel ima jedan link \"Kako znamo\" s izvorima, koliko smo sigurni i šta ne vidimo. Vlasništvo parcele sajt ne prikazuje; za to postoji eKatastar Uprave za nekretnine.",
].join("\n");

const AGRI = [
  "Pametna poljoprivreda: izaberete kulturu u mreži slika, pa opštinu na karti ili u listi, pa \"Imam svoju parcelu\" ili \"Pronađi mi najbolja područja\". Rezultat je karta opštine s obojenim zonama; klik na zonu otvara savjet s ocjenom i dugmetom \"Sačuvaj kao moju parcelu\", koje parcelu prenosi u Moju parcelu.",
  PARCELA,
  "Obavještenja (kartica u zaglavlju): Moje parcele, Najnovije, E-mail, Aplikacija; filteri Sve, Opasnosti, Mirno; \"Otvori Moju parcelu\" vodi na parcelu.",
].join("\n");

const SOLAR = [
  "Solarni potencijal: prekidač \"Elektrana na zemlji\" i \"Moj krov\". Na karti se bira podloga \"Karta\" ili \"Satelit\" i sloj \"Pogodne ćelije\", \"Prinos\" ili \"Svi uslovi\"; \"Isključi zaštićena područja iz OSM-a\" skriva zaštićena područja, a \"Početne vrijednosti\" vraća podešavanja.",
  "Klik na šestougao na karti otvara \"Odabrano na karti\" s procjenom, a \"Odaberi ovaj šestougao\" ga uzima za proračun; \"Prema PVGIS-u\" prikazuje proizvodnju koju vraća PVGIS. \"Moj krov\" računa proizvodnju za vaš krov.",
].join("\n");

const GUIDE: Record<string, string> = {
  poljoprivreda: AGRI,
  solarni: SOLAR,
  poslovna: "Poslovna lokacija: izaberete vrstu posla, karta šestouglova pokazuje potražnju umanjenu za konkurenciju i tri najbolja mjesta; \"Šta stoji iza ocjene\" objašnjava ocjenu.",
  voda: "Monitoring kvaliteta vode: karta voda s dijelovima Jezera, Rijeke i More, i \"Šta satelit ne vidi\".",
  ekoloska: "Ekološka svijest: priča u deset slajdova.",
  opste: "Stranice u podnožju: Pitanja, Način računanja, Privatnost, Uslovi. Zaglavlje vodi na Pametnu poljoprivredu, Moju parcelu, Obavještenja, Solarni potencijal, Poslovnu lokaciju, Monitoring vode i Ekološku svijest.",
};

/** the guide for one page; every page also gets the short map of the whole site */
export function siteGuide(section: string): string {
  const own = GUIDE[section] ?? "";
  return section === "opste" || !own ? GUIDE.opste : `${own}\n${GUIDE.opste}`;
}

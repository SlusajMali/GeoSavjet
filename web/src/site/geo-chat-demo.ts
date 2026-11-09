// Dev-only worst-case data for the GEO panel (?geo=demo, break-ui pass): 33 conversations, very long titles and answers,
// an unbreakable URL, many sources, every fixed state. Writes to this browser's localStorage, never shipped as a default.
import { OFF_TOPIC, NO_DATA } from "../agent/guard";
import { ChatStore, browserStorage } from "../agent/history";

export function seedDemo(): void {
  let t = Date.now() - 40 * 3_600_000;
  const store = new ChatStore(browserStorage(), undefined, () => (t += 60_000));
  store.clear();
  for (let i = 0; i < 34; i++) {
    const c = store.create("poljoprivreda");
    store.add(c, { role: "user", text: i === 33 ? "Najnoviji razgovor" : `Pitanje broj ${i + 1} o maslinama, mrazu i navodnjavanju na padinama iznad Skadarskog jezera, s mnogo detalja` });
    store.add(c, { role: "geo", text: "Kratak odgovor [1].", kind: "answer", sources: [{ n: 1, title: "FAO" }] });
  }
  const c = store.create("poljoprivreda");
  store.add(c, { role: "user", text: "Kakoseštitimaslinaodmrazaakojetemperaturaispodminussedamstepeniiduvajakvjetarsasjevera?" });
  store.add(c, {
    role: "geo", kind: "answer",
    text: "Maslina strada kad temperatura padne ispod minus sedam stepeni, a mlade grane i plodovi stradaju i ranije [1][2]. ".repeat(4) +
      "\n\nZaštita počinje izborom mjesta: padine na kojima hladan vazduh otiče, dalje od uvala i dolina gdje se skuplja [2]. " +
      "Izvor: https://www.fao.org/4/y7223e/y7223e00.pdf#aVeryLongUnbreakableAnchorThatGoesOnAndOnWithoutAnySpaceAtAll\n\n" +
      "Odluku o sredstvima i dozama donosi agronom [3].",
    sources: [
      { n: 1, title: "Olive growing in Montenegro, review (Markoč et al., Agriculture and Forestry, 2024)", url: "https://www.agricultforest.ac.me/" },
      { n: 2, title: "Frost protection: fundamentals, practice and economics, Vol. 1 (FAO)", url: "https://www.fao.org/4/y7223e/y7223e00.pdf" },
      { n: 3, title: "Program razvoja poljoprivrede i ruralnih područja Crne Gore u okviru IPARD III 2021-2027 (v1.3), Ministarstvo poljoprivrede, šumarstva i vodoprivrede" },
    ],
    note: "Provjerite brojeve u izvoru: neki broj iz odgovora ne piše doslovno u izvodima.",
  });
  store.add(c, { role: "user", text: "koji si model" });
  store.add(c, { role: "geo", text: OFF_TOPIC, kind: "offtopic" });
  store.add(c, { role: "user", text: "Kolika je cijena sadnice dunje u Beranama?" });
  store.add(c, { role: "geo", text: NO_DATA, kind: "nodata" });
  store.add(c, { role: "user", text: "Još jedno?" });
  store.add(c, { role: "geo", text: "GEO je za danas iskoristio dnevni limit, pokušajte sutra.", kind: "daily" });
}

// Grape varieties with a documented Montenegrin site, from docs/research/2026-11-19-grape-white.md and
// docs/research/2026-11-19-grape-dark.md. Only what those sources give: where grown, hectares, ripening. A value the
// research marks "nema izvora" is left out. Everything listed is "stvarni podatak" (published figure or company statement).

export interface Grape { name: string; where: string; ha?: string; ripening?: string; source: string; url: string }
export interface GrapeGroup { title: "Bijele sorte" | "Crne sorte"; grapes: Grape[] }

const MADZGALJ = "https://agrif.bg.ac.rs/uploads/files/strane/Fakultet/Uvid_javnosti/Doktorske_disertacije/Valerija_Madzgalj_disertacija_PF.pdf";
const PLANTAZE = "https://www.plantaze.com/?p=5971";
const MIJOVIC = "https://agris.fao.org/search/ru/records/647231f22c1d629bc978b5b5";
const JANCIC = "https://phaidrabg.bg.ac.rs/open/o:29585";
const PEJOVIC = "https://agris.fao.org/search/en/records/647228ad77fd37171a730ebe";

export const GRAPE_GROUPS: GrapeGroup[] = [
  {
    title: "Bijele sorte",
    grapes: [
      { name: "Krstač", where: "Ćemovsko polje kod Podgorice, a ranije Doljani i Beri", ha: "85,34 ha (godina nije navedena)",
        ripening: "šarak 27. jula, puna zrelost 15. avgusta (jedna sezona, 2017)", source: "Madžgalj, doktorska disertacija, 2022", url: MADZGALJ },
      { name: "Žižak", where: "Ćemovsko polje, a manje parcele u Piperima, Crmnici i Zagaraču", ha: "10,98 ha na Ćemovskom polju",
        ripening: "šarak 28. jula, puna zrelost 15. septembra (jedna sezona, 2017)", source: "Madžgalj, doktorska disertacija, 2022", url: MADZGALJ },
      { name: "Chardonnay", where: "Ćemovsko polje (Plantaže)", ha: "120 ha klona R8 (podatak iz 1998)",
        source: "Savić, Poljoprivreda 47, 1998; Plantaže", url: PLANTAZE },
      { name: "Sauvignon blanc", where: "Ćemovsko polje (Plantaže)", source: "Plantaže", url: "https://www.plantaze.com/en/how-are-white-wines-produced/" },
      { name: "Malvazija", where: "Ćemovsko polje (Tuzi, Dinoš, Nikolj crkva)", ripening: "berba u drugoj polovini septembra",
        source: "Plantaže, opis proizvoda", url: "https://stari.plantaze.com/en/product/crnogorska-malvazija/" },
      { name: "Pinot blanc", where: "Ćemovsko polje (Plantaže)", source: "Plantaže", url: PLANTAZE },
      { name: "Afus Ali (stolno grožđe)", where: "podgoričko vinogorje (ogledi)", ripening: "rana grupa",
        source: "Mijović i drugi, Poljoprivreda 47, 1998", url: MIJOVIC },
      { name: "Muscat plevenski (stolno grožđe)", where: "podgoričko vinogorje (ogledi)", ripening: "rana grupa",
        source: "Mijović i drugi, Poljoprivreda 47, 1998", url: MIJOVIC },
      { name: "Smederevski muskat (stolno grožđe)", where: "podgoričko vinogorje (ogledi)", ripening: "srednje rana do srednje kasna grupa",
        source: "Mijović i drugi, Poljoprivreda 47, 1998", url: MIJOVIC },
    ],
  },
  {
    title: "Crne sorte",
    grapes: [
      { name: "Vranac", where: "srednja i južna Crna Gora, najviše oko Skadarskog jezera; Ćemovsko polje", ha: "1 792,93 ha, oko 70 % zasada",
        ripening: "šarak 13. do 24. jula, berba 5. septembra (Podgorica, 2015 i 2016)", source: "Jančić, doktorska disertacija, 2022", url: JANCIC },
      { name: "Kratošija", where: "svi vinogradarski rejoni, ali danas malo zastupljena i uglavnom u mješavini s Vrancem",
        source: "Acta Horticulturae 640; Sci. Rep. 2020", url: "https://ishs.org/ishs-article/640_26/" },
      { name: "Cabernet Sauvignon", where: "Ćemovsko polje (Plantaže); ogled kod Podgorice 1996", ripening: "sazrijeva poslije Vranca",
        source: "Pejović i drugi, 1996; Plantaže", url: PEJOVIC },
      { name: "Cabernet franc", where: "ogled kod Podgorice 1996", ripening: "sazrijeva poslije Vranca",
        source: "Pejović i drugi, 1996", url: PEJOVIC },
      { name: "Merlot", where: "Ćemovsko polje (Plantaže)", source: "Plantaže", url: PLANTAZE },
      { name: "Marselan", where: "Ćemovsko polje (Plantaže)", source: "Plantaže", url: PLANTAZE },
      { name: "Petit Verdot", where: "Ćemovsko polje (Plantaže)", source: "Plantaže", url: PLANTAZE },
    ],
  },
];

const STVARNI = "stvarni podatak";

/** One variety as plain text, each value keeping its label. */
export function grapeText(g: Grape): string {
  const parts = [`Gdje: ${g.where} (${STVARNI})`];
  if (g.ha) parts.push(`Površina: ${g.ha} (${STVARNI})`);
  if (g.ripening) parts.push(`Zrenje: ${g.ripening} (${STVARNI})`);
  return parts.join(". ") + ".";
}

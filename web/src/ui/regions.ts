// The three regions of Montenegro and the landscape photo that belongs to each (user-supplied photos, see design/figma.md round 3).
export type Region = "primorski" | "sredisnji" | "sjeverni";

const COAST = new Set(["bar", "budva", "herceg_novi", "kotor", "tivat", "ulcinj"]);
const CENTRE = new Set(["podgorica", "cetinje", "danilovgrad", "niksic", "tuzi", "zeta"]);

/** Every other municipality of the 25 lies in the north. */
export function regionOf(slug: string): Region {
  if (COAST.has(slug)) return "primorski";
  if (CENTRE.has(slug)) return "sredisnji";
  return "sjeverni";
}

export const REGION_NAME: Record<Region, string> = {
  primorski: "Primorski region",
  sredisnji: "Središnji region",
  sjeverni: "Sjeverni region",
};

const base = import.meta.env?.BASE_URL ?? "/";

export const REGION_PHOTO: Record<Region, string> = {
  primorski: `${base}img/agri_primorje.jpg`,
  sredisnji: `${base}img/agri_sredisnji.jpg`,
  sjeverni: `${base}img/agri_sjever.jpg`,
};

/** Photo for the "nema rezultata" screen (mountains). */
export const EMPTY_PHOTO = `${base}img/agri_nema.jpg`;

/** Crop photos, same files as the landing page tiles. The *_plod / *_grozd files are CC0 or public-domain photos from
 *  Wikimedia Commons (sources in design/ASSETS.md); the rest are Vasilije's own. */
export const CROP_PHOTO: Record<string, string> = {
  vinova_loza: "crop_vinova_grozd.jpg", maslina: "crop_maslina_plod.jpg", jabuka: "crop_jabuka.jpg", sljiva: "crop_sljiva.jpg",
  kruska: "crop_kruska_plod.jpg", dunja: "crop_dunja_plod.jpg", breskva: "crop_breskva.jpg",
  // 2026-11-18, the FAO ECOCROP crops: CC0 or public-domain Commons photos, sources in DATA.md
  tresnja: "crop_tresnja_plod.jpg", kajsija: "crop_kajsija_plod.jpg", orah: "crop_orah_plod.jpg", lijeska: "crop_lijeska_plod.jpg",
  smokva: "crop_smokva_plod.jpg", nar: "crop_nar_plod.jpg", mandarina: "crop_mandarina_plod.jpg",
};
export const cropPhoto = (id: string) => `${base}img/${CROP_PHOTO[id] ?? "crop_jos.jpg"}`;

/** Small line under a crop name, as on the landing page. */
export const CROP_REGION_NOTE: Record<string, string> = {
  vinova_loza: "cijela Crna Gora", maslina: "primorje", jabuka: "sjever", sljiva: "sjever", kruska: "sjever", dunja: "sjever", breskva: "primorje",
  // global FAO ECOCROP ranges, no Montenegrin plantations to check them against
  tresnja: "nije provjereno u Crnoj Gori", kajsija: "nije provjereno u Crnoj Gori", orah: "nije provjereno u Crnoj Gori", lijeska: "nije provjereno u Crnoj Gori",
  smokva: "nije provjereno u Crnoj Gori", nar: "nije provjereno u Crnoj Gori", mandarina: "nije provjereno u Crnoj Gori",
};

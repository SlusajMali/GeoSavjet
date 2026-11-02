// The three regions of Montenegro and the landscape photo that belongs to each (user-supplied photos, see design/figma.md round 3).
export type Region = "primorski" | "sredisnji" | "sjeverni";

const COAST = new Set(["bar", "budva", "herceg_novi", "kotor", "tivat", "ulcinj"]);
const CENTRE = new Set(["podgorica", "cetinje", "danilovgrad", "niksic"]);

/** Every other municipality of the 23 lies in the north. */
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

/** Crop photos, same files as the landing page tiles. */
export const CROP_PHOTO: Record<string, string> = {
  vinova_loza: "crop_vinova.jpg", maslina: "crop_maslina.jpg", jabuka: "crop_jabuka.jpg", sljiva: "crop_sljiva.jpg",
  kruska: "crop_kruska.jpg", dunja: "crop_dunja.jpg", breskva: "crop_breskva.jpg",
};
export const cropPhoto = (id: string) => `${base}img/${CROP_PHOTO[id] ?? "crop_jos.jpg"}`;

/** Small line under a crop name, as on the landing page. */
export const CROP_REGION_NOTE: Record<string, string> = {
  vinova_loza: "sjever i primorje", maslina: "primorje", jabuka: "sjever", sljiva: "sjever", kruska: "sjever", dunja: "sjever", breskva: "primorje",
};

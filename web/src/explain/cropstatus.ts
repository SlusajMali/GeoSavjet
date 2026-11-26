// Bosnian lines for the satellite crop status. What the picture shows only: no fertiliser, no product, no dose.

export const INDEX_NOTE = {
  ndvi: "Zelenilo (NDVI) pokazuje koliko je lisne mase na parceli. Veća vrijednost znači gušće i zdravije zeleno.",
  ndre: "Hlorofil (NDRE) pokazuje zelenilo listova iz crvenog ruba svjetlosti. Samo posredno govori o ishrani biljke.",
  ndmi: "Voda u listu (NDMI) pokazuje koliko vlage je u lišću. Niža vrijednost od uobičajene može značiti sušu.",
} as const;

export const ZONE_LABEL = ["", "slabije od prosjeka parcele", "kao prosjek", "jače od prosjeka parcele"] as const;
export const UNIFORM = "Parcela je ujednačena.";
export const TOO_SMALL = "Parcela je premala za zone, prikazujemo samo prosjek.";
export const NO_CLEAR_SCENE = "Za ovu parcelu nema snimka bez oblaka u zadnje vrijeme, pa nemamo stvarne podatke.";
export const DROUGHT_LINE = "Znak sušnog stresa: voda u listu je niža nego prošle godine u isto doba, a posljednjih 30 dana je palo malo kiše. Ovo je procjena.";

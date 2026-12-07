// Text behind every "Kako znamo" link: where the data comes from, how sure we are, what we cannot see, credits.
// One entry per panel so a source line is written once. No products, doses or dates that are not in the repo.
import { SOURCES as POSLOVNA_SOURCES } from "./location-tool";
import { ALERT_NOTE } from "./parcel";
import { CANNOT_SEE } from "./templates";
import { VARIETY_NOTE } from "./varieties";
import { ADVISOR_NOTE, IRRIGATION_LIMITS } from "./warnings";
import { HEAVY_RAIN_MM, STORM_GUST_KMH } from "../mail/danger";

export type PanelId = "agri-popup" | "agri-v2" | "mp-danas" | "mp-dnevnik" | "mp-7dana" | "mp-sezona" | "obavjestenja" | "solarni" | "voda" | "poslovna";
export interface PanelSources { sources: { text: string; url?: string }[]; confidence: string; cannotSee: string[]; credits: { text: string; url?: string }[];
  /** link to the method page under the credits */
  method?: string }

const OPEN_METEO = { text: "Open-Meteo: prognoza za ovu sedmicu, osvježava se jednom na sat", url: "https://open-meteo.com/" };
const ENSEMBLE = { text: "ECMWF IFS ansambl (preko Open-Meteo): vjerovatnoća mraza po noćima", url: "https://open-meteo.com/en/docs/ensemble-api" };
const OPEN_METEO_CREDIT = { text: "Weather data by Open-Meteo.com (CC BY 4.0).", url: "https://open-meteo.com/" };
const COPERNICUS = { text: `Contains modified Copernicus Sentinel data ${new Date().getFullYear()}.` };
const DEM_CREDIT = { text: "Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA." };
const OSM = { text: "Podloga karte: OpenStreetMap." };
const OSM_DATA = { text: "Sadrži podatke OpenStreetMap contributors (ODbL).", url: "https://www.openstreetmap.org/copyright" };
const PARCEL_CANNOT_SEE = [ALERT_NOTE, IRRIGATION_LIMITS];

export const SOURCES: Record<PanelId, PanelSources> = {
  "agri-popup": {
    sources: [
      { text: "Copernicus DEM: teren, nagib i ekspozicija, 30 m", url: "https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model" },
      { text: "ESA WorldCover: šuma, njive i naselja, 10 m", url: "https://esa-worldcover.org/" },
      { text: "ERA5-Land: klima i kasni mraz, prosjek 1991-2020", url: "https://cds.climate.copernicus.eu/" },
      { text: "SoilGrids: pH tla, modelirano", url: "https://soilgrids.org/" },
      OPEN_METEO,
      { text: "Parcele: Uprava za nekretnine, do njih dolazimo preko eMape (emapa.me), uz dozvolu kompanije TELETEH DOO. Podaci su od 20.11.2026, pa kasnije promjene ne vidimo", url: "https://emapa.me/" },
    ],
    confidence: `Ocjena je procjena iz satelitskih snimaka i modela terena, ne mjerenje na vašoj parceli. pH tla je modeliran. Težine su privremene, čeka potvrdu agronoma. ${VARIETY_NOTE} Površina parcele u spisku je preklop parcele sa zonom, ne cijela parcela. Vlasnike ne prikazujemo, oni se vide samo na eMapi. Isti broj parcele postoji u više katastarskih opština, zato link vodi tačno na mjesto na karti.`,
    cannotSee: CANNOT_SEE,
    credits: [
      OPEN_METEO_CREDIT,
      DEM_CREDIT,
      { text: "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium." },
      { text: "Contains modified Copernicus Climate Change Service information 1991-2020." },
      { text: "SoilGrids 2.0 (ISRIC, CC BY 4.0): Poggio i saradnici 2021, SOIL 7: 217-240.", url: "https://soilgrids.org/" },
      OSM,
    ],
  },
  // model v2 suitability (approved screen design/pencil/img/v2-kako-znamo-*.png); replaces "agri-popup" at the B10 swap
  "agri-v2": {
    sources: [
      { text: "CHELSA: klima 1981-2010, 1 km", url: "https://chelsa-climate.org/" },
      { text: "ERA5-Land: kasni mraz i zimska hladnoća, 1991-2020", url: "https://cds.climate.copernicus.eu/" },
      { text: "Copernicus DEM: teren, nagib i okrenutost, 30 m", url: "https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model" },
      { text: "CORINE 2018: goli kamen i kamenjar", url: "https://land.copernicus.eu/en/products/corine-land-cover" },
      { text: "HWSD v2: tipična tla ovog kraja", url: "https://www.fao.org/soils-portal/data-hub/soil-maps-and-databases/harmonized-world-soil-database-v20/en/" },
      { text: "SoilGrids: kiselost zemljišta, modelirano", url: "https://soilgrids.org/" },
      { text: "ESA WorldCover: šuma, njive i naselja, 10 m", url: "https://esa-worldcover.org/" },
      { text: "Prostorni plan Crne Gore (PPCG): gradsko i seosko građevinsko zemljište, preko eMape", url: "https://emapa.me/" },
      { text: "OpenStreetMap i Overture: zgrade, putevi, groblja i ustanove", url: "https://www.openstreetmap.org/" },
      { text: "Registar zaštićenih područja (EPA): nacionalni parkovi, rezervati i parkovi prirode", url: "https://epa.org.me/" },
      OPEN_METEO,
      { text: "Parcele: Uprava za nekretnine, do njih dolazimo preko eMape (emapa.me), uz dozvolu kompanije TELETEH DOO. Podaci su od 20.11.2026, pa kasnije promjene ne vidimo", url: "https://emapa.me/" },
    ],
    confidence: "Ocjena je procjena iz karata i satelitskih snimaka, ne mjerenje na vašoj parceli. Granice su privremene i čekaju potvrdu agronoma. Zelenilo sa satelita ne ulazi u ocjenu, jer pokazuje šta danas raste, a ne kakvo je zemljište. Njega pratite u Mojoj parceli. Površina parcele u spisku je preklop parcele sa zonom, ne cijela parcela. Vlasnike ne prikazujemo, oni se vide samo na eMapi.",
    cannotSee: ["Dubinu zemlje na samoj parceli", "Kamen na površinama manjim od 25 ha", "Bunare i navodnjavanje", "Podzemnu vodu", "Male hladne udoline i mrazne džepove"],
    credits: [
      { text: "Klima: CHELSA (CC0)." },
      { text: "Pokrivač zemljišta: CORINE Land Cover 2018, Copernicus Land Monitoring Service." },
      { text: "Tla: HWSD v2, FAO i IIASA, CC BY-NC-SA 3.0 IGO." },
      { text: "SoilGrids 2.0 (ISRIC, CC BY 4.0)." },
      { text: "Contains modified Copernicus Climate Change Service information 1991-2020." },
      DEM_CREDIT,
      { text: "Karta: OpenStreetMap (ODbL).", url: "https://www.openstreetmap.org/copyright" },
      OPEN_METEO_CREDIT,
      { text: "Sadrži modifikovane Copernicus Sentinel-2 podatke." },
    ],
    method: "/racun.html?s=poljoprivreda",
  },
  "mp-danas": {
    sources: [OPEN_METEO, ENSEMBLE, { text: "Sentinel-2 L2A (Microsoft Planetary Computer): zone zelenila po kvadratima od 20 m, kad je ucrtana granica parcele", url: "https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a" }],
    confidence: `Procjena po šablonskim pravilima, ne vještačka inteligencija. ${ADVISOR_NOTE}`,
    cannotSee: [...PARCEL_CANNOT_SEE, "Bolesti i štetočine na licu mjesta, ni stanje tla na vašoj parceli.", "Prognoza važi za ćeliju modela od 1 do 11 km, ne za samu parcelu."],
    credits: [OPEN_METEO_CREDIT, COPERNICUS],
  },
  "mp-dnevnik": {
    sources: [{ text: "Vaši unosi: dnevnik se čuva samo u ovom pregledaču i nikome se ne šalje" }, { text: "Zalio sam: zalivanja koja ste upisali na stranici Danas pojavljuju se i ovdje" }],
    confidence: "Dnevnik je tačan onoliko koliko ga vi vodite. Mi ga samo bilježimo i ne ocjenjujemo.",
    cannotSee: ["Ono što niste upisali.", "Da li je rad stvarno obavljen kako je upisano.", "Preparate i doze: ne preporučujemo ih, upisujete ono što ste sami uradili."],
    credits: [],
  },
  "mp-7dana": {
    sources: [OPEN_METEO, ENSEMBLE, { text: "RainViewer: radar padavina", url: "https://www.rainviewer.com/" }],
    confidence: `Prognoza je modelska i vrijedi za ćeliju modela, ne za samu parcelu. ${ADVISOR_NOTE}`,
    cannotSee: PARCEL_CANNOT_SEE,
    credits: [OPEN_METEO_CREDIT, { text: "Weather data by RainViewer.", url: "https://www.rainviewer.com/" }],
  },
  obavjestenja: {
    sources: [
      { text: "Open-Meteo: prognoza za danas i naredna dva dana, za tačku svake sačuvane parcele, pitamo je kad otvorite ovu stranicu", url: "https://open-meteo.com/" },
      { text: `Pravila za mraz i vrućinu ista su kao na stranici Danas; jaka kiša je od ${HEAVY_RAIN_MM} mm za dan, olujni vjetar od udara od ${STORM_GUST_KMH} km/h (privremene granice)` },
    ],
    confidence: `Upozorenja su iz modelske prognoze i važe za ćeliju modela od 1 do 11 km, ne za samu parcelu. Računa ih vaš pregledač po stalnim pravilima. ${ADVISOR_NOTE}`,
    cannotSee: [ALERT_NOTE, "Grad i stanje na samoj parceli.", "Ništa dok je stranica zatvorena: obavještenja na telefon (push) zasad ne šaljemo, za to služi e-mail."],
    credits: [OPEN_METEO_CREDIT],
  },
  "mp-sezona": {
    sources: [
      { text: "Sentinel-2 L2A: zelenilo (NDVI) po kvadratima od 20 m, oblaci i sjene isključeni, očitano s Microsoft Planetary Computera", url: "https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a" },
      { text: "Grafikon: medijana zelenila cijele parcele, zadnjih 12 mjeseci naspram godine ranije" },
    ],
    confidence: "Zelenilo je stvarni satelitski podatak, ali govori o zelenilu, ne o zdravlju. Zone su poređene samo s prosjekom ove parcele, a kvadrati od 20 m miješaju lišće, tlo i travu među redovima.",
    cannotSee: ["Bolesti, štetočine i stanje pojedinih biljaka.", "Uzrok slabije zone.", "Travu među redovima, koja se miješa u signal.", ALERT_NOTE],
    credits: [COPERNICUS],
  },
  solarni: {
    sources: [
      { text: "Copernicus DEM GLO-30: teren, nagib i zasjenjenje terenom", url: "https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model" },
      { text: "ESA WorldCover 2021: vrsta zemljišta, 10 m", url: "https://esa-worldcover.org/" },
      { text: "PVGIS: procjena proizvodnje", url: "https://re.jrc.ec.europa.eu/pvg_tools/" },
      { text: "OpenStreetMap: dalekovodi i trafostanice", url: "https://www.openstreetmap.org/" },
      { text: "Obrisi zgrada: OpenStreetMap i Overture Maps (uz obrise koje je Microsoft iscrtao iz satelitskih snimaka), ODbL. Dio obrisa je iscrtan automatski, pa mala zgrada može biti netačno ucrtana ili izostati.", url: "https://overturemaps.org/" },
      { text: "Open-Meteo: trenutno vrijeme na izabranom mjestu", url: "https://open-meteo.com/" },
    ],
    confidence: "Procjena za šestougao, ne za parcelu. Odluku donosi čovjek, uz pregled na terenu.",
    cannotSee: [
      "Zasjenjenje zgradama i drvećem: model vidi samo oblik terena.",
      "Priključak na mrežu i njegov kapacitet: vidimo samo upisane dalekovode i trafostanice, ne i slobodnu snagu.",
      "Vlasništvo nad zemljištem: provjerite u katastru (Uprava za nekretnine).",
      "Dozvole, prostorne planove i zaštićena područja.",
    ],
    credits: [OSM, OSM_DATA, OPEN_METEO_CREDIT, DEM_CREDIT, { text: "PVGIS © European Union, 2001-2025.", url: "https://re.jrc.ec.europa.eu/pvg_tools/" }],
  },
  voda: {
    sources: [
      { text: "Sentinel-2: površina i boja vode, oblaci isključeni", url: "https://sentinels.copernicus.eu/" },
      { text: "Open-Meteo: temperatura mora i talasi", url: "https://open-meteo.com/" },
      { text: "Morsko dobro: ocjene kupališta", url: "https://monitoring.morskodobro.me/" },
      { text: "ZHMS: laboratorijski izvještaj 2025. i uživo stanice za vodostaj i temperaturu vode", url: "https://www.meteo.co.me/" },
    ],
    confidence: "Satelit vidi samo površinu vode. Ovo nije službeni nalaz ni dozvola za kupanje ili piće.",
    cannotSee: [
      "Bakterije i mikrobiološku ispravnost vode.",
      "Hranjive materije, teške metale, naftu i druge zagađivače.",
      "Dubinu i sve što je ispod površine.",
      "Šta se dešava pod oblacima, ledom ili snijegom.",
    ],
    credits: [OPEN_METEO_CREDIT, COPERNICUS, OSM, OSM_DATA],
  },
  poslovna: {
    sources: POSLOVNA_SOURCES.slice(0, 7).map((s) => ({ text: `${s.what}: ${s.source}` })),
    confidence: "Broj mušterija i konkurencije je procjena iz javnih podataka. Gdje je označeno kao demo, nije provjereno.",
    cannotSee: ["Zakupninu, vlasnike lokala i dozvole.", "Stvarni promet i navike kupaca.", "Lokale koji nisu upisani u OpenStreetMap."],
    credits: [OSM, OSM_DATA],
  },
};

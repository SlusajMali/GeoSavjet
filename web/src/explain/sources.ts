// Text behind every "Kako znamo" link: where the data comes from, how sure we are, what we cannot see, credits.
// One entry per panel so a source line is written once. No products, doses or dates that are not in the repo.
import { SOURCES as POSLOVNA_SOURCES } from "./location-tool";
import { ALERT_NOTE } from "./parcel";
import { CANNOT_SEE } from "./templates";
import { VARIETY_NOTE } from "./varieties";
import { ADVISOR_NOTE, IRRIGATION_LIMITS } from "./warnings";

export type PanelId = "agri-popup" | "mp-danas" | "mp-7dana" | "mp-sezona" | "solarni" | "voda" | "poslovna";
export interface PanelSources { sources: { text: string; url?: string }[]; confidence: string; cannotSee: string[]; credits: string[] }

const OPEN_METEO = { text: "Open-Meteo: prognoza za ovu sedmicu, osvježava se jednom na sat", url: "https://open-meteo.com/" };
const ENSEMBLE = { text: "ECMWF IFS ansambl (preko Open-Meteo): vjerovatnoća mraza po noćima", url: "https://open-meteo.com/en/docs/ensemble-api" };
const OPEN_METEO_CREDIT = "Weather data by Open-Meteo.com (CC BY 4.0).";
const COPERNICUS = "Sadrži modifikovane Copernicus Sentinel-2 podatke 2026.";
const OSM = "Podloga karte: OpenStreetMap.";
const PARCEL_CANNOT_SEE = [ALERT_NOTE, IRRIGATION_LIMITS];

export const SOURCES: Record<PanelId, PanelSources> = {
  "agri-popup": {
    sources: [
      { text: "Copernicus DEM: teren, nagib i ekspozicija, 30 m", url: "https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model" },
      { text: "ESA WorldCover: šuma, njive i naselja, 10 m", url: "https://esa-worldcover.org/" },
      { text: "ERA5-Land: klima i kasni mraz, prosjek 1991-2020", url: "https://cds.climate.copernicus.eu/" },
      { text: "SoilGrids: pH tla, modelirano", url: "https://soilgrids.org/" },
      OPEN_METEO,
    ],
    confidence: `Ocjena je procjena iz satelitskih snimaka i modela terena, ne mjerenje na vašoj parceli. pH tla je modeliran. Težine su privremene, čeka potvrdu agronoma. ${VARIETY_NOTE}`,
    cannotSee: CANNOT_SEE,
    credits: [OPEN_METEO_CREDIT, COPERNICUS, OSM],
  },
  "mp-danas": {
    sources: [OPEN_METEO, ENSEMBLE],
    confidence: `Procjena po šablonskim pravilima, ne vještačka inteligencija. ${ADVISOR_NOTE}`,
    cannotSee: PARCEL_CANNOT_SEE,
    credits: [OPEN_METEO_CREDIT],
  },
  "mp-7dana": {
    sources: [OPEN_METEO, ENSEMBLE, { text: "RainViewer: radar padavina", url: "https://www.rainviewer.com/" }],
    confidence: `Prognoza je modelska i vrijedi za ćeliju modela, ne za samu parcelu. ${ADVISOR_NOTE}`,
    cannotSee: PARCEL_CANNOT_SEE,
    credits: [OPEN_METEO_CREDIT, "Weather data by RainViewer."],
  },
  "mp-sezona": {
    sources: [
      { text: "Sentinel-2: biljni indeks NDVI, oblaci isključeni", url: "https://sentinels.copernicus.eu/" },
      { text: "Open-Meteo: arhiva vremena od 1. marta", url: "https://open-meteo.com/" },
    ],
    confidence: "NDVI je stvarni satelitski podatak, ali govori o zelenilu, ne o zdravlju. Zbir temperatura je procjena iz arhive modela.",
    cannotSee: ["Bolesti, štetočine i stanje pojedinih biljaka.", "Travu među redovima, koja se miješa u signal.", ALERT_NOTE],
    credits: [OPEN_METEO_CREDIT, COPERNICUS],
  },
  solarni: {
    sources: [
      { text: "Copernicus DEM GLO-30: teren, nagib i zasjenjenje terenom", url: "https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model" },
      { text: "ESA WorldCover 2021: vrsta zemljišta, 10 m", url: "https://esa-worldcover.org/" },
      { text: "PVGIS: procjena proizvodnje", url: "https://re.jrc.ec.europa.eu/pvg_tools/" },
      { text: "OpenStreetMap: dalekovodi i trafostanice", url: "https://www.openstreetmap.org/" },
    ],
    confidence: "Procjena za šestougao, ne za parcelu. Odluku donosi čovjek, uz pregled na terenu.",
    cannotSee: [
      "Zasjenjenje zgradama i drvećem: model vidi samo oblik terena.",
      "Priključak na mrežu i njegov kapacitet: vidimo samo upisane dalekovode i trafostanice, ne i slobodnu snagu.",
      "Vlasništvo nad zemljištem: provjerite u katastru (Uprava za nekretnine).",
      "Dozvole, prostorne planove i zaštićena područja.",
    ],
    credits: [OSM, "Sadrži podatke OpenStreetMap contributors (ODbL)."],
  },
  voda: {
    sources: [
      { text: "Sentinel-2: površina i boja vode, oblaci isključeni", url: "https://sentinels.copernicus.eu/" },
      { text: "Open-Meteo: temperatura mora i talasi", url: "https://open-meteo.com/" },
      { text: "ZHMS: podaci o jezerima i rijekama" },
    ],
    confidence: "Satelit vidi samo površinu vode. Ovo nije službeni nalaz ni dozvola za kupanje ili piće.",
    cannotSee: [
      "Bakterije i mikrobiološku ispravnost vode.",
      "Hranjive materije, teške metale, naftu i druge zagađivače.",
      "Dubinu i sve što je ispod površine.",
      "Šta se dešava pod oblacima, ledom ili snijegom.",
    ],
    credits: [OPEN_METEO_CREDIT, COPERNICUS],
  },
  poslovna: {
    sources: POSLOVNA_SOURCES.slice(0, 7).map((s) => ({ text: `${s.what}: ${s.source}` })),
    confidence: "Broj mušterija i konkurencije je procjena iz javnih podataka. Gdje je označeno kao demo, nije provjereno.",
    cannotSee: ["Zakupninu, vlasnike lokala i dozvole.", "Stvarni promet i navike kupaca.", "Lokale koji nisu upisani u OpenStreetMap."],
    credits: [OSM, "Sadrži podatke OpenStreetMap contributors (ODbL)."],
  },
};

export const BLEND_ID = "blend";

export type ModelInfo = {
  id: string;
  name: string;
  provider: string;
  region: string;
  blend: boolean;
  group: "global" | "regional";
};

// Ids verified against the live Open-Meteo forecast API (November 2026).
// Discontinued feeds (BOM ACCESS, KMA, NAM, GraphCast, GeoSphere AROME) are omitted.
// `blend` is one flagship per forecasting center. Regional nests stay selectable
// so a miss outside their domain can be shown, without giving that center a second vote.
export const MODELS: ModelInfo[] = [
  { id: "ecmwf_ifs", name: "ECMWF IFS", provider: "ECMWF", region: "Global · 9 km", blend: true, group: "global" },
  { id: "ncep_gfs_seamless", name: "GFS", provider: "NOAA", region: "Global · NOAA seamless", blend: true, group: "global" },
  { id: "icon_seamless", name: "ICON", provider: "DWD", region: "Global · DWD seamless", blend: true, group: "global" },
  { id: "cmc_gem_seamless", name: "GEM", provider: "ECCC", region: "Global · ECCC seamless", blend: true, group: "global" },
  { id: "ukmo_seamless", name: "UKMO", provider: "Met Office", region: "Global · UKMO seamless", blend: true, group: "global" },
  { id: "meteofrance_seamless", name: "Météo-France", provider: "Météo-France", region: "Global · ARPEGE/AROME", blend: true, group: "global" },
  { id: "jma_seamless", name: "JMA", provider: "JMA", region: "Global · JMA seamless", blend: true, group: "global" },
  { id: "cma_grapes_global", name: "CMA GRAPES", provider: "CMA", region: "Global · 15 km", blend: true, group: "global" },
  { id: "ecmwf_aifs025_single", name: "ECMWF AIFS", provider: "ECMWF", region: "Global · AI 0.25°", blend: false, group: "global" },
  { id: "ncep_aigfs025", name: "AIGFS", provider: "NOAA", region: "Global · AI 0.25°", blend: false, group: "global" },
  { id: "ncep_hgefs025_ensemble_mean", name: "HGEFS mean", provider: "NOAA", region: "Global · ensemble mean", blend: false, group: "global" },
  { id: "icon_eu", name: "ICON-EU", provider: "DWD", region: "Europe", blend: false, group: "regional" },
  { id: "icon_d2", name: "ICON-D2", provider: "DWD", region: "Central Europe", blend: false, group: "regional" },
  { id: "ncep_hrrr_conus", name: "HRRR", provider: "NOAA", region: "United States", blend: false, group: "regional" },
  { id: "ncep_rrfs_conus", name: "RRFS", provider: "NOAA", region: "United States", blend: false, group: "regional" },
  { id: "ncep_nbm_conus", name: "NBM", provider: "NOAA", region: "United States", blend: false, group: "regional" },
  { id: "cmc_gem_hrdps", name: "GEM HRDPS", provider: "ECCC", region: "Canada", blend: false, group: "regional" },
  { id: "jma_msm", name: "JMA MSM", provider: "JMA", region: "Japan", blend: false, group: "regional" },
  { id: "meteofrance_arome_france", name: "AROME", provider: "Météo-France", region: "France", blend: false, group: "regional" },
  { id: "ukmo_uk_deterministic_2km", name: "UKMO UK 2 km", provider: "Met Office", region: "United Kingdom", blend: false, group: "regional" },
  { id: "metno_nordic", name: "MET Nordic", provider: "MET Norway", region: "Nordics", blend: false, group: "regional" },
  { id: "knmi_harmonie_arome_netherlands", name: "KNMI HARMONIE", provider: "KNMI", region: "Netherlands", blend: false, group: "regional" },
  { id: "dmi_harmonie_arome_europe", name: "DMI HARMONIE", provider: "DMI", region: "Europe", blend: false, group: "regional" },
  { id: "meteoswiss_icon_seamless", name: "MeteoSwiss ICON", provider: "MeteoSwiss", region: "Switzerland", blend: false, group: "regional" },
  { id: "italia_meteo_arpae_icon_2i", name: "ARPAE ICON", provider: "ItaliaMeteo", region: "Italy", blend: false, group: "regional" },
  { id: "geosphere_claef_austria", name: "C-LAEF", provider: "GeoSphere", region: "Austria", blend: false, group: "regional" },
];

export const MODEL_BY_ID = new Map(MODELS.map((model) => [model.id, model]));

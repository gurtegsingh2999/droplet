export type UnitSystem = {
  temperature: "celsius" | "fahrenheit";
  wind: "kmh" | "mph";
  precipitation: "mm" | "inch";
};

export type Place = {
  key: string;
  name: string;
  admin: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  postal?: string;
};

export type DayReading = {
  date: string;
  weatherCode: number | null;
  tempMax: number | null;
  tempMin: number | null;
  apparentMax: number | null;
  apparentMin: number | null;
  precipSum: number | null;
  precipProb: number | null;
  windMax: number | null;
  gustMax: number | null;
  sunrise: string | null;
  sunset: string | null;
  uvMax: number | null;
  snowSum: number | null;
};

export type ModelRun = {
  id: string;
  name: string;
  provider: string;
  region: string;
  blend: boolean;
  group: "global" | "regional";
  available: boolean;
  hourlyTemp: (number | null)[];
  hourlyApparent: (number | null)[];
  hourlyHumidity: (number | null)[];
  hourlyPrecip: (number | null)[];
  hourlyCode: (number | null)[];
  hourlyCloud: (number | null)[];
  hourlyPressure: (number | null)[];
  hourlyWind: (number | null)[];
  hourlyDir: (number | null)[];
  hourlyGust: (number | null)[];
  hourlyIsDay: (number | null)[];
  hourlySnow: (number | null)[];
  days: DayReading[];
};

export type Bundle = {
  timezone: string;
  timezoneAbbreviation: string;
  elevation: number | null;
  units: UnitSystem;
  times: string[];
  dates: string[];
  models: ModelRun[];
};

export type HourPoint = {
  time: string;
  temp: number | null;
  code: number | null;
  isDay: boolean | null;
};

export type Reading = {
  temperature: number | null;
  apparent: number | null;
  humidity: number | null;
  precipitation: number | null;
  weatherCode: number | null;
  cloud: number | null;
  pressure: number | null;
  windSpeed: number | null;
  windDirection: number | null;
  windGust: number | null;
  isDay: boolean | null;
  uv: number | null;
};

export type SpreadRow = {
  id: string;
  name: string;
  high: number | null;
  low: number | null;
  missingDay: boolean;
};

export type Spread = {
  rows: SpreadRow[];
  excluded: string[];
  used: number;
  flagships: number;
  lowMin: number | null;
  lowMax: number | null;
  highMin: number | null;
  highMax: number | null;
  scaleMin: number | null;
  scaleMax: number | null;
};

export type ForecastView = {
  kind: "forecast";
  sourceLabel: string;
  sourceNote: string;
  today: string;
  current: Reading;
  hours: HourPoint[];
  days: DayReading[];
  dayIndex: number;
  spread: Spread | null;
};

export type GapView = {
  kind: "gap";
  modelName: string;
  provider: string;
  region: string;
  blend: boolean;
};

export type View = ForecastView | GapView;

import { unitsForCountry } from "./format";
import { isObj } from "./http";
import { MODELS } from "./models";
import type { Bundle, DayReading, ModelRun, Place, UnitSystem } from "./types";

const HOURLY = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "precipitation",
  "weather_code",
  "cloud_cover",
  "pressure_msl",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "is_day",
  "snowfall",
].join(",");

const DAILY = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "apparent_temperature_max",
  "apparent_temperature_min",
  "precipitation_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
  "sunrise",
  "sunset",
  "uv_index_max",
  "snowfall_sum",
].join(",");

const cache = new Map<string, Bundle>();
const CACHE_LIMIT = 8;

function cacheKey(place: Place, units: UnitSystem): string {
  return `${place.latitude.toFixed(3)}|${place.longitude.toFixed(3)}|${units.temperature}|${units.wind}|${units.precipitation}`;
}

function remember(key: string, bundle: Bundle): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, bundle);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function peekForecast(place: Place): Bundle | null {
  return cache.get(cacheKey(place, unitsForCountry(place.countryCode))) ?? null;
}

function numSeries(bucket: Record<string, unknown>, variable: string, id: string, len: number): (number | null)[] {
  const raw = bucket[`${variable}_${id}`];
  const out: (number | null)[] = Array.from({ length: len }, () => null);
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < len && i < raw.length; i += 1) {
    const value = raw[i];
    if (typeof value === "number" && Number.isFinite(value)) out[i] = value;
  }
  return out;
}

function strSeries(bucket: Record<string, unknown>, variable: string, id: string, len: number): (string | null)[] {
  const raw = bucket[`${variable}_${id}`];
  const out: (string | null)[] = Array.from({ length: len }, () => null);
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < len && i < raw.length; i += 1) {
    const value = raw[i];
    if (typeof value === "string" && value) out[i] = value;
  }
  return out;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseBundle(data: unknown, units: UnitSystem): Bundle {
  if (!isObj(data) || !isObj(data.hourly) || !isObj(data.daily)) {
    throw new Error("The forecast came back incomplete.");
  }
  const times = strings(data.hourly.time);
  const dates = strings(data.daily.time);
  if (!times.length || !dates.length) throw new Error("The forecast came back incomplete.");

  const hourly = data.hourly;
  const daily = data.daily;
  const models: ModelRun[] = MODELS.map((info) => {
    const days: DayReading[] = dates.map((date, index) => ({
      date,
      weatherCode: numSeries(daily, "weather_code", info.id, dates.length)[index] ?? null,
      tempMax: numSeries(daily, "temperature_2m_max", info.id, dates.length)[index] ?? null,
      tempMin: numSeries(daily, "temperature_2m_min", info.id, dates.length)[index] ?? null,
      apparentMax: numSeries(daily, "apparent_temperature_max", info.id, dates.length)[index] ?? null,
      apparentMin: numSeries(daily, "apparent_temperature_min", info.id, dates.length)[index] ?? null,
      precipSum: numSeries(daily, "precipitation_sum", info.id, dates.length)[index] ?? null,
      precipProb: numSeries(daily, "precipitation_probability_max", info.id, dates.length)[index] ?? null,
      windMax: numSeries(daily, "wind_speed_10m_max", info.id, dates.length)[index] ?? null,
      gustMax: numSeries(daily, "wind_gusts_10m_max", info.id, dates.length)[index] ?? null,
      sunrise: strSeries(daily, "sunrise", info.id, dates.length)[index] ?? null,
      sunset: strSeries(daily, "sunset", info.id, dates.length)[index] ?? null,
      uvMax: numSeries(daily, "uv_index_max", info.id, dates.length)[index] ?? null,
      snowSum: numSeries(daily, "snowfall_sum", info.id, dates.length)[index] ?? null,
    }));
    const hourlyTemp = numSeries(hourly, "temperature_2m", info.id, times.length);
    const available = hourlyTemp.some((value) => value != null) || days.some((day) => day.tempMax != null || day.tempMin != null);
    return {
      id: info.id,
      name: info.name,
      provider: info.provider,
      region: info.region,
      blend: info.blend,
      group: info.group,
      available,
      hourlyTemp,
      hourlyApparent: numSeries(hourly, "apparent_temperature", info.id, times.length),
      hourlyHumidity: numSeries(hourly, "relative_humidity_2m", info.id, times.length),
      hourlyPrecip: numSeries(hourly, "precipitation", info.id, times.length),
      hourlyCode: numSeries(hourly, "weather_code", info.id, times.length),
      hourlyCloud: numSeries(hourly, "cloud_cover", info.id, times.length),
      hourlyPressure: numSeries(hourly, "pressure_msl", info.id, times.length),
      hourlyWind: numSeries(hourly, "wind_speed_10m", info.id, times.length),
      hourlyDir: numSeries(hourly, "wind_direction_10m", info.id, times.length),
      hourlyGust: numSeries(hourly, "wind_gusts_10m", info.id, times.length),
      hourlyIsDay: numSeries(hourly, "is_day", info.id, times.length),
      hourlySnow: numSeries(hourly, "snowfall", info.id, times.length),
      days,
    };
  });

  return {
    timezone: typeof data.timezone === "string" && data.timezone ? data.timezone : "UTC",
    timezoneAbbreviation: typeof data.timezone_abbreviation === "string" ? data.timezone_abbreviation : "",
    elevation: typeof data.elevation === "number" ? data.elevation : null,
    units,
    times,
    dates,
    models,
  };
}

function forecastUrl(place: Place, units: UnitSystem): string {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", place.latitude.toFixed(4));
  url.searchParams.set("longitude", place.longitude.toFixed(4));
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("timeformat", "iso8601");
  url.searchParams.set("temperature_unit", units.temperature);
  url.searchParams.set("wind_speed_unit", units.wind);
  url.searchParams.set("precipitation_unit", units.precipitation);
  url.searchParams.set("hourly", HOURLY);
  url.searchParams.set("daily", DAILY);
  url.searchParams.set("models", MODELS.map((model) => model.id).join(","));
  return url.toString();
}

export async function loadForecast(place: Place, signal: AbortSignal): Promise<Bundle> {
  const units = unitsForCountry(place.countryCode);
  const key = cacheKey(place, units);
  const cached = cache.get(key);
  if (cached) return cached;

  const res = await fetch(forecastUrl(place, units), { signal, headers: { Accept: "application/json" } });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!res.ok) {
    const reason = isObj(body) && typeof body.reason === "string" ? body.reason : `Forecast request failed (${res.status}).`;
    throw new Error(reason);
  }
  const bundle = parseBundle(body, units);
  if (bundle.models.some((model) => model.available)) remember(key, bundle);
  return bundle;
}

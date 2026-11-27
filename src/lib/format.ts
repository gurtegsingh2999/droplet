import type { Place, UnitSystem } from "./types";

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] as const;

export function unitsForCountry(countryCode: string | undefined): UnitSystem {
  if (countryCode === "US") {
    return { temperature: "fahrenheit", wind: "mph", precipitation: "inch" };
  }
  return { temperature: "celsius", wind: "kmh", precipitation: "mm" };
}

export function formatTemp(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value)}°`;
}

export function formatSpan(min: number | null, max: number | null): string {
  if (min == null || max == null) return "—";
  const a = Math.round(min);
  const b = Math.round(max);
  return a === b ? `${a}°` : `${a}–${b}°`;
}

export function compassLabel(deg: number): string {
  const wrapped = ((deg % 360) + 360) % 360;
  return COMPASS[Math.round(wrapped / 22.5) % 16];
}

export function formatWind(speed: number | null, dir: number | null, units: UnitSystem): string {
  if (speed == null) return "—";
  const unit = units.wind === "mph" ? "mph" : "km/h";
  const from = dir == null ? "" : ` from ${compassLabel(dir)}`;
  return `${Math.round(speed)} ${unit}${from}`;
}

export function formatPrecip(value: number | null, units: UnitSystem): string {
  if (value == null) return "—";
  if (units.precipitation === "inch") {
    if (value === 0) return "0 in";
    if (value < 0.01) return "<0.01 in";
    return `${value.toFixed(2)} in`;
  }
  if (value === 0) return "0 mm";
  if (value < 0.1) return "<0.1 mm";
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} mm`;
}

export function formatPrecipCompact(value: number | null, units: UnitSystem): string | null {
  if (value == null || value <= 0) return null;
  return formatPrecip(value, units);
}

export function formatPercent(value: number | null): string {
  if (value == null) return "—";
  return `${Math.round(value)}%`;
}

export function formatPressure(value: number | null): string {
  if (value == null) return "—";
  return `${Math.round(value)} hPa`;
}

export function formatUv(value: number | null): string {
  if (value == null) return "—";
  return value.toFixed(1);
}

export function formatCoords(lat: number, lon: number): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}

export function placeLabel(place: Place): string {
  const parts = [place.name];
  if (place.admin && place.admin.toLowerCase() !== place.name.toLowerCase()) parts.push(place.admin);
  if (place.country && place.country.toLowerCase() !== place.name.toLowerCase()) parts.push(place.country);
  return parts.join(", ");
}

export function placeMeta(place: Place): string {
  const admin = place.admin && place.admin.toLowerCase() !== place.name.toLowerCase() ? place.admin : "";
  return [admin, place.country, place.postal].filter(Boolean).join(" · ");
}

export function placeWhere(place: Place): string {
  const admin = place.admin && place.admin.toLowerCase() !== place.name.toLowerCase() ? place.admin : "";
  return [place.postal, admin, place.country].filter(Boolean).join(" · ");
}

function safeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return timeZone;
  } catch {
    return "UTC";
  }
}

export function civilNow(timeZone: string, date = new Date()): { stamp: string; day: string } {
  const zone = safeZone(timeZone);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  let hour = parts.hour ?? "00";
  if (hour === "24") hour = "00";
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  return { stamp: `${day}T${hour}:00`, day };
}

export function formatPlaceClock(timeZone: string, date = new Date()): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: safeZone(timeZone),
    weekday: "long",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function utcCivil(isoDate: string, hour = 12, minute = 0): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1, hour, minute));
}

export function formatCivilTime(isoLocal: string): string {
  const [date, time] = isoLocal.split("T");
  if (!date || !time) return isoLocal;
  const [hour, minute] = time.split(":").map(Number);
  const options: Intl.DateTimeFormatOptions = { timeZone: "UTC", hour: "numeric" };
  if (minute) options.minute = "2-digit";
  return new Intl.DateTimeFormat(undefined, options).format(utcCivil(date, hour || 0, minute || 0));
}

export function formatWeekday(date: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "short" }).format(utcCivil(date));
}

export function formatDayNum(date: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: "UTC", day: "numeric" }).format(utcCivil(date));
}

export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(utcCivil(date));
}

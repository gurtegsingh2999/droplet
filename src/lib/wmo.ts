const TEXT: Record<number, string> = {
  0: "Clear",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Light freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light showers",
  81: "Showers",
  82: "Heavy showers",
  85: "Light snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Thunderstorm with heavy hail",
};

export type IconKind =
  | "clear"
  | "clear-night"
  | "partly"
  | "partly-night"
  | "cloud"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "showers"
  | "snow-showers"
  | "thunder"
  | "unknown";

export function weatherText(code: number | null): string {
  if (code == null) return "Conditions unavailable";
  return TEXT[code] ?? "Weather";
}

export function iconKind(code: number | null, isDay: boolean | null): IconKind {
  const night = isDay === false;
  if (code == null) return "unknown";
  if (code === 0) return night ? "clear-night" : "clear";
  if (code === 1 || code === 2) return night ? "partly-night" : "partly";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code >= 61 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "showers";
  if (code === 85 || code === 86) return "snow-showers";
  if (code >= 95) return "thunder";
  return "unknown";
}

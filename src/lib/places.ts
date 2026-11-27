import { isAbort, isObj } from "./http";
import type { Place } from "./types";

type PostalRequest = { country: string; code: string };

const FIVE_DIGIT = ["us", "de", "fr", "it", "es", "mx"];
const FOUR_DIGIT = ["au", "at", "ch", "be", "dk", "no", "nz", "hu", "nl", "za"];
const SIX_DIGIT = ["in", "ru", "cn", "sg"];

export function placeKey(place: { name: string; countryCode: string; latitude: number; longitude: number }): string {
  return `${place.countryCode}|${place.name}|${place.latitude.toFixed(4)}|${place.longitude.toFixed(4)}`;
}

export function isPostalQuery(query: string): boolean {
  return classify(query).kind === "postal";
}

function classify(raw: string): { kind: "postal"; requests: PostalRequest[] } | { kind: "city" } {
  const trimmed = raw.trim();
  const compact = trimmed.toUpperCase().replace(/\s+/g, "");

  const us = trimmed.match(/^(\d{5})(?:-\d{4})?$/);
  if (us) return { kind: "postal", requests: FIVE_DIGIT.map((country) => ({ country, code: us[1] })) };

  if (/^[A-Z]\d[A-Z](\d[A-Z]\d)?$/.test(compact)) {
    return { kind: "postal", requests: [{ country: "ca", code: compact.slice(0, 3) }] };
  }

  const uk = compact.match(/^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})?$/);
  if (uk && /[A-Z]/.test(compact) && /\d/.test(compact)) {
    return { kind: "postal", requests: [{ country: "gb", code: uk[1] }] };
  }

  if (/^\d{4}[A-Z]{2}$/.test(compact)) {
    return { kind: "postal", requests: [{ country: "nl", code: compact.slice(0, 4) }] };
  }

  const japan = compact.match(/^(\d{3})-?(\d{4})$/);
  if (japan) return { kind: "postal", requests: [{ country: "jp", code: `${japan[1]}-${japan[2]}` }] };

  const poland = compact.match(/^(\d{2})-(\d{3})$/);
  if (poland) return { kind: "postal", requests: [{ country: "pl", code: `${poland[1]}-${poland[2]}` }] };

  if (/^\d{4}$/.test(compact)) return { kind: "postal", requests: FOUR_DIGIT.map((country) => ({ country, code: compact })) };
  if (/^\d{6}$/.test(compact)) return { kind: "postal", requests: SIX_DIGIT.map((country) => ({ country, code: compact })) };
  return { kind: "city" };
}

function tidyName(name: string): string {
  const head = name.split("(")[0]?.trim() ?? name;
  return head || name;
}

function mapZippo(data: unknown): Place[] {
  if (!isObj(data) || !Array.isArray(data.places)) return [];
  const country = typeof data.country === "string" ? data.country : "";
  const countryCode = typeof data["country abbreviation"] === "string" ? data["country abbreviation"].toUpperCase() : "";
  const postal = typeof data["post code"] === "string" ? data["post code"] : undefined;
  const places: Place[] = [];
  for (const raw of data.places) {
    if (!isObj(raw)) continue;
    const latitude = Number(raw.latitude);
    const longitude = Number(raw.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const name = tidyName(typeof raw["place name"] === "string" ? raw["place name"] : "Unknown");
    const state = typeof raw.state === "string" ? raw.state : "";
    const abbr = typeof raw["state abbreviation"] === "string" ? raw["state abbreviation"] : "";
    places.push({
      key: placeKey({ name, countryCode, latitude, longitude }),
      name,
      admin: state || abbr,
      country,
      countryCode,
      latitude,
      longitude,
      postal,
    });
  }
  return places;
}

function dedupe(places: Place[]): Place[] {
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const place of places) {
    if (seen.has(place.key)) continue;
    seen.add(place.key);
    out.push(place);
  }
  return out;
}

async function zippoMany(requests: PostalRequest[], signal: AbortSignal): Promise<Place[]> {
  let failures = 0;
  const batches = await Promise.all(
    requests.map(async (request) => {
      try {
        const res = await fetch(`https://api.zippopotam.us/${request.country}/${encodeURIComponent(request.code)}`, {
          signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) return [];
        return mapZippo(await res.json());
      } catch (error) {
        if (isAbort(error)) throw error;
        failures += 1;
        return [];
      }
    }),
  );
  const places = dedupe(batches.flat());
  if (places.length === 0 && failures > 0 && failures === requests.length) {
    throw new Error("The postal service didn't respond.");
  }
  places.sort((a, b) => {
    if (a.countryCode === "US" && b.countryCode !== "US") return -1;
    if (b.countryCode === "US" && a.countryCode !== "US") return 1;
    return a.country.localeCompare(b.country) || a.name.localeCompare(b.name);
  });
  return places.slice(0, 8);
}

async function searchCities(query: string, signal: AbortSignal): Promise<Place[]> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "6");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Place search failed (${res.status}).`);
  const data: unknown = await res.json();
  if (!isObj(data) || !Array.isArray(data.results)) return [];
  const places: Place[] = [];
  for (const raw of data.results) {
    if (!isObj(raw)) continue;
    const latitude = Number(raw.latitude);
    const longitude = Number(raw.longitude);
    const name = typeof raw.name === "string" ? raw.name : "";
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const countryCode = typeof raw.country_code === "string" ? raw.country_code.toUpperCase() : "";
    places.push({
      key: placeKey({ name, countryCode, latitude, longitude }),
      name,
      admin: typeof raw.admin1 === "string" ? raw.admin1 : "",
      country: typeof raw.country === "string" ? raw.country : "",
      countryCode,
      latitude,
      longitude,
      timezone: typeof raw.timezone === "string" ? raw.timezone : undefined,
    });
  }
  return places;
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const kind = classify(trimmed);
  if (kind.kind === "postal") return zippoMany(kind.requests, signal);
  return searchCities(trimmed, signal);
}

function coordinatePlace(latitude: number, longitude: number): Place {
  return {
    key: placeKey({ name: "Your location", countryCode: "", latitude, longitude }),
    name: "Your location",
    admin: "",
    country: "",
    countryCode: "",
    latitude,
    longitude,
  };
}

export async function placeFromGeolocation(latitude: number, longitude: number, signal: AbortSignal): Promise<Place> {
  try {
    const url = new URL("https://photon.komoot.io/reverse");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("lang", "en");
    const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
    if (!res.ok) return coordinatePlace(latitude, longitude);
    const data: unknown = await res.json();
    const feature = isObj(data) && Array.isArray(data.features) ? data.features[0] : null;
    const props = isObj(feature) && isObj(feature.properties) ? feature.properties : null;
    if (!props) return coordinatePlace(latitude, longitude);
    const text = (key: string) => (typeof props[key] === "string" ? props[key] : "");
    const name = text("city") || text("town") || text("village") || text("name") || text("county") || "Your location";
    const countryCode = text("countrycode").toUpperCase();
    const postal = text("postcode");
    return {
      key: placeKey({ name, countryCode, latitude, longitude }),
      name,
      admin: text("state") || text("county"),
      country: text("country"),
      countryCode,
      latitude,
      longitude,
      postal: postal || undefined,
    };
  } catch (error) {
    if (isAbort(error)) throw error;
    return coordinatePlace(latitude, longitude);
  }
}

export function preferExample(query: string, found: Place[]): Place | undefined {
  const needle = query.trim().toLowerCase();
  if (needle === "tokyo") return found.find((place) => place.countryCode === "JP") ?? found[0];
  if (needle === "london") return found.find((place) => place.countryCode === "GB") ?? found[0];
  if (needle === "sydney") return found.find((place) => place.countryCode === "AU") ?? found[0];
  return found[0];
}

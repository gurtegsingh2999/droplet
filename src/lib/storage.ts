import { BLEND_ID, MODEL_BY_ID } from "./models";
import type { Place } from "./types";

const STORAGE_KEY = "isobar.desk.v1";

export type Desk = {
  place: Place | null;
  modelId: string;
};

function isPlace(value: unknown): value is Place {
  if (!value || typeof value !== "object") return false;
  const place = value as Partial<Place>;
  return (
    typeof place.key === "string" &&
    typeof place.name === "string" &&
    typeof place.latitude === "number" &&
    typeof place.longitude === "number" &&
    typeof place.countryCode === "string"
  );
}

function normalizePlace(place: Place): Place {
  return {
    ...place,
    admin: place.admin ?? "",
    country: place.country ?? "",
  };
}

export function loadDesk(): Desk | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    const record = data as { place?: unknown; modelId?: unknown };
    const place = isPlace(record.place) ? normalizePlace(record.place) : null;
    const modelId = typeof record.modelId === "string" && (record.modelId === BLEND_ID || MODEL_BY_ID.has(record.modelId))
      ? record.modelId
      : BLEND_ID;
    return { place, modelId };
  } catch {
    return null;
  }
}

export function saveDesk(desk: Desk): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(desk));
  } catch {
    // Private mode and full storage still leave the desk usable for this visit.
  }
}

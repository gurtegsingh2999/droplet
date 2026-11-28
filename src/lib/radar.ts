import { isObj } from "./http";

const INDEX_URL = "https://api.rainviewer.com/public/weather-maps.json";
const DEFAULT_HOST = "https://tilecache.rainviewer.com";

/** Closest zoom RainViewer still serves. */
export const RADAR_ZOOM = 7;
/** Centered widget image. One request per frame, aligned to this many web-mercator pixels. */
export const RADAR_SIZE = 512;

export type RadarFrame = { time: number; path: string };

export type RadarIndex = {
  host: string;
  frames: RadarFrame[];
};

export type MapTile = {
  key: string;
  url: string;
  left: number;
  top: number;
  size: number;
};

function safeHost(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_HOST;
  try {
    const url = new URL(value);
    const name = url.hostname.toLowerCase();
    const allowed = name === "tilecache.rainviewer.com" || name.endsWith(".rainviewer.com");
    if (url.protocol !== "https:" || !allowed) return DEFAULT_HOST;
    return url.origin;
  } catch {
    return DEFAULT_HOST;
  }
}

function safePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!/^\/v2\/radar\/[A-Za-z0-9._-]+$/.test(value)) return null;
  return value;
}

export function project(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const x = ((longitude + 180) / 360) * n;
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  const rad = (clamped * Math.PI) / 180;
  const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n;
  return { x, y };
}

export function parseRadarIndex(data: unknown): RadarIndex {
  const host = isObj(data) ? safeHost(data.host) : DEFAULT_HOST;
  const radar = isObj(data) && isObj(data.radar) ? data.radar : null;
  const past = radar && Array.isArray(radar.past) ? radar.past : [];
  const frames: RadarFrame[] = [];
  for (const item of past) {
    if (!isObj(item)) continue;
    const path = safePath(item.path);
    if (!path) continue;
    const time = typeof item.time === "number" && Number.isFinite(item.time) ? item.time : 0;
    frames.push({ time, path });
  }
  frames.sort((a, b) => a.time - b.time);
  return { host, frames };
}

export async function loadRadarIndex(signal: AbortSignal): Promise<RadarIndex> {
  const res = await fetch(INDEX_URL, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Radar didn't load (${res.status}).`);
  return parseRadarIndex(await res.json());
}

export function radarImageUrl(host: string, frame: RadarFrame, latitude: number, longitude: number): string {
  const lat = latitude.toFixed(4);
  const lon = longitude.toFixed(4);
  return `${host}${frame.path}/${RADAR_SIZE}/${RADAR_ZOOM}/${lat}/${lon}/2/1_1.png`;
}

export function basemapTiles(latitude: number, longitude: number, viewSize: number): MapTile[] {
  const zoom = RADAR_ZOOM;
  const center = project(latitude, longitude, zoom);
  const scale = viewSize / RADAR_SIZE;
  const tilePx = 256 * scale;
  const half = RADAR_SIZE / 256 / 2;
  const x0 = Math.floor(center.x - half);
  const x1 = Math.floor(center.x + half);
  const y0 = Math.floor(center.y - half);
  const y1 = Math.floor(center.y + half);
  const n = 2 ** zoom;
  const tiles: MapTile[] = [];
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      if (y < 0 || y >= n) continue;
      const wrapped = ((x % n) + n) % n;
      const left = viewSize / 2 + (x * 256 - center.x * 256) * scale;
      const top = viewSize / 2 + (y * 256 - center.y * 256) * scale;
      tiles.push({
        key: `${wrapped}:${y}`,
        url: `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${zoom}/${y}/${wrapped}`,
        left,
        top,
        size: tilePx + 1,
      });
    }
  }
  return tiles;
}

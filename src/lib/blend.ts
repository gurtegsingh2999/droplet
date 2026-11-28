import { civilNow } from "./format";
import { BLEND_ID } from "./models";
import type { Bundle, DayReading, ForecastView, GapView, HourPoint, ModelRun, Reading, Spread, View } from "./types";

// Blend rule: one flagship per center (models with blend: true). A center is
// included only when it returns at least one real temperature for this point.
// Each hour and each day, a value is the unweighted mean of members that have
// a finite number at that time. Nulls are skipped, never treated as zero.
// Wind direction is the vector mean. Weather code is the mode; ties keep the
// earlier center (ECMWF first). Regional and AI models are not averaged.

function finite(values: (number | null | undefined)[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) out.push(value);
  }
  return out;
}

function mean(values: (number | null | undefined)[]): number | null {
  const xs = finite(values);
  if (!xs.length) return null;
  return xs.reduce((sum, value) => sum + value, 0) / xs.length;
}

function vectorMean(dirs: (number | null | undefined)[]): number | null {
  const xs = finite(dirs);
  if (!xs.length) return null;
  let south = 0;
  let east = 0;
  for (const deg of xs) {
    const rad = (deg * Math.PI) / 180;
    south += Math.sin(rad);
    east += Math.cos(rad);
  }
  if (Math.abs(south) < 1e-6 && Math.abs(east) < 1e-6) return null;
  return ((Math.atan2(south, east) * 180) / Math.PI + 360) % 360;
}

function majority(entries: { code: number | null; rank: number }[]): number | null {
  const counts = new Map<number, { n: number; rank: number }>();
  for (const entry of entries) {
    if (entry.code == null) continue;
    const prev = counts.get(entry.code);
    if (!prev) counts.set(entry.code, { n: 1, rank: entry.rank });
    else {
      prev.n += 1;
      prev.rank = Math.min(prev.rank, entry.rank);
    }
  }
  let best: number | null = null;
  let bestN = -1;
  let bestRank = Infinity;
  for (const [code, stat] of counts) {
    if (stat.n > bestN || (stat.n === bestN && stat.rank < bestRank)) {
      best = code;
      bestN = stat.n;
      bestRank = stat.rank;
    }
  }
  return best;
}

function flag(values: (number | null)[]): boolean | null {
  const code = majority(values.map((value, rank) => ({ code: value === 0 || value === 1 ? value : null, rank })));
  if (code == null) return null;
  return code === 1;
}

function daylight(stamp: string, sunrise: string | null, sunset: string | null): boolean | null {
  if (!sunrise || !sunset) return null;
  const hour = stamp.slice(11, 16);
  const rise = sunrise.slice(11, 16);
  const set = sunset.slice(11, 16);
  if (hour.length < 5 || rise.length < 5 || set.length < 5) return null;
  if (set > rise) return hour >= rise && hour < set;
  return hour >= rise || hour < set;
}

export function hourIndex(times: string[], timeZone: string, date = new Date()): number {
  const { stamp } = civilNow(timeZone, date);
  let best = 0;
  for (let i = 0; i < times.length; i += 1) {
    if (times[i] <= stamp) best = i;
    else break;
  }
  return best;
}

function sharedHour(members: ModelRun[], times: string[], target: number): number {
  const has = (index: number) => members.some((member) => member.hourlyTemp[index] != null);
  if (has(target)) return target;
  for (let distance = 1; distance < times.length; distance += 1) {
    if (target - distance >= 0 && has(target - distance)) return target - distance;
    if (target + distance < times.length && has(target + distance)) return target + distance;
  }
  return target;
}

function nearestHour(temps: (number | null)[], target: number): number {
  if (temps[target] != null) return target;
  for (let distance = 1; distance < temps.length; distance += 1) {
    if (target - distance >= 0 && temps[target - distance] != null) return target - distance;
    if (target + distance < temps.length && temps[target + distance] != null) return target + distance;
  }
  return target;
}

function firstString(values: (string | null | undefined)[]): string | null {
  for (const value of values) if (value) return value;
  return null;
}

function blendDay(members: ModelRun[], index: number, date: string): DayReading {
  const day = (member: ModelRun) => member.days[index];
  return {
    date,
    weatherCode: majority(members.map((member, rank) => ({ code: day(member)?.weatherCode ?? null, rank }))),
    tempMax: mean(members.map((member) => day(member)?.tempMax)),
    tempMin: mean(members.map((member) => day(member)?.tempMin)),
    apparentMax: mean(members.map((member) => day(member)?.apparentMax)),
    apparentMin: mean(members.map((member) => day(member)?.apparentMin)),
    precipSum: mean(members.map((member) => day(member)?.precipSum)),
    precipProb: mean(members.map((member) => day(member)?.precipProb)),
    windMax: mean(members.map((member) => day(member)?.windMax)),
    gustMax: mean(members.map((member) => day(member)?.gustMax)),
    sunrise: firstString(members.map((member) => day(member)?.sunrise)),
    sunset: firstString(members.map((member) => day(member)?.sunset)),
    uvMax: mean(members.map((member) => day(member)?.uvMax)),
    snowSum: mean(members.map((member) => day(member)?.snowSum)),
  };
}

function readingAt(members: ModelRun[], index: number, stamp: string, sunrise: string | null, sunset: string | null, uv: number | null): Reading {
  const isDay = flag(members.map((member) => member.hourlyIsDay[index] ?? null)) ?? daylight(stamp, sunrise, sunset);
  return {
    temperature: mean(members.map((member) => member.hourlyTemp[index])),
    apparent: mean(members.map((member) => member.hourlyApparent[index])),
    humidity: mean(members.map((member) => member.hourlyHumidity[index])),
    precipitation: mean(members.map((member) => member.hourlyPrecip[index])),
    weatherCode: majority(members.map((member, rank) => ({ code: member.hourlyCode[index] ?? null, rank }))),
    cloud: mean(members.map((member) => member.hourlyCloud[index])),
    pressure: mean(members.map((member) => member.hourlyPressure[index])),
    windSpeed: mean(members.map((member) => member.hourlyWind[index])),
    windDirection: vectorMean(members.map((member) => member.hourlyDir[index])),
    windGust: mean(members.map((member) => member.hourlyGust[index])),
    isDay,
    uv,
  };
}

function hoursFrom(members: ModelRun[], times: string[], start: number): HourPoint[] {
  const points: HourPoint[] = [];
  for (let step = 0; step < 12; step += 1) {
    const index = start + step;
    if (index >= times.length) break;
    const stamp = times[index] ?? "";
    points.push({
      time: stamp,
      temp: mean(members.map((member) => member.hourlyTemp[index])),
      code: majority(members.map((member, rank) => ({ code: member.hourlyCode[index] ?? null, rank }))),
      isDay: flag(members.map((member) => member.hourlyIsDay[index] ?? null)),
    });
  }
  return points;
}

function spreadFor(members: ModelRun[], excluded: string[], index: number, flagships: number): Spread {
  const rows = members.map((member) => {
    const day = member.days[index];
    const high = day?.tempMax ?? null;
    const low = day?.tempMin ?? null;
    return { id: member.id, name: member.name, high, low, missingDay: high == null && low == null };
  });
  const lows = finite(rows.map((row) => row.low));
  const highs = finite(rows.map((row) => row.high));
  const scale = finite(rows.flatMap((row) => [row.low, row.high]));
  return {
    rows,
    excluded,
    used: members.length,
    flagships,
    lowMin: lows.length ? Math.min(...lows) : null,
    lowMax: lows.length ? Math.max(...lows) : null,
    highMin: highs.length ? Math.min(...highs) : null,
    highMax: highs.length ? Math.max(...highs) : null,
    scaleMin: scale.length ? Math.min(...scale) : null,
    scaleMax: scale.length ? Math.max(...scale) : null,
  };
}

function singleDays(model: ModelRun): DayReading[] {
  return model.days;
}

export function todayIndex(bundle: Bundle, date = new Date()): number {
  const today = civilNow(bundle.timezone, date).day;
  const index = bundle.dates.indexOf(today);
  return index >= 0 ? index : 0;
}

export function buildView(bundle: Bundle, modelId: string, dayIndex: number, date = new Date()): View {
  const today = civilNow(bundle.timezone, date).day;
  const todayAt = Math.max(0, bundle.dates.indexOf(today));
  const selected = Math.min(Math.max(dayIndex, 0), Math.max(bundle.dates.length - 1, 0));
  const target = hourIndex(bundle.times, bundle.timezone, date);

  if (modelId === BLEND_ID) {
    const flagships = bundle.models.filter((model) => model.blend);
    const members = flagships.filter((model) => model.available);
    if (!members.length) {
      return { kind: "gap", modelName: "Blended", provider: "", region: "No flagship model returned data for this point.", blend: true };
    }
    const hour = sharedHour(members, bundle.times, target);
    const days = bundle.dates.map((d, index) => blendDay(members, index, d));
    const stamp = bundle.times[hour] ?? "";
    const current = readingAt(members, hour, stamp, days[todayAt]?.sunrise ?? null, days[todayAt]?.sunset ?? null, days[todayAt]?.uvMax ?? null);
    const excluded = flagships.filter((model) => !model.available).map((model) => model.name);
    const used = members.length;
    const sourceNote = used === flagships.length ? `Mean of ${used} flagship models` : `Mean of ${used} of ${flagships.length} flagship models`;
    const view: ForecastView = {
      kind: "forecast",
      sourceLabel: "Blended",
      sourceNote,
      today,
      current,
      hours: hoursFrom(members, bundle.times, hour),
      days,
      dayIndex: selected,
      spread: spreadFor(members, excluded, selected, flagships.length),
    };
    return view;
  }

  const model = bundle.models.find((item) => item.id === modelId);
  if (!model || !model.available) {
    const gap: GapView = {
      kind: "gap",
      modelName: model?.name ?? "This model",
      provider: model?.provider ?? "",
      region: model?.region ?? "",
      blend: false,
    };
    return gap;
  }
  const hour = nearestHour(model.hourlyTemp, target);
  const days = singleDays(model);
  const stamp = bundle.times[hour] ?? "";
  const solo = [model];
  const view: ForecastView = {
    kind: "forecast",
    sourceLabel: model.name,
    sourceNote: `${model.provider} · ${model.region}`,
    today,
    current: readingAt(solo, hour, stamp, days[todayAt]?.sunrise ?? null, days[todayAt]?.sunset ?? null, days[todayAt]?.uvMax ?? null),
    hours: hoursFrom(solo, bundle.times, hour),
    days,
    dayIndex: selected,
    spread: null,
  };
  return view;
}

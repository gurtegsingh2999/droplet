import { civilNow } from "./format";
import { BLEND_ID } from "./models";
import type { Bundle, ModelRun, UnitSystem } from "./types";

// The closure number moves in steps of 10, or 20 when the storm is still far
// away. Lead time and model agreement decide how sharp the call is allowed to be.
// A single model, a split, or a storm more than two days out cannot be "likely".

const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const ICE_CODES = new Set([56, 57, 66, 67]);

export type ClosureCallName = "Too early" | "Leaning open" | "Leaning closed" | "Likely open" | "Likely closed";

export type WinterBrief = {
  detail: string | null;
  closure: { call: ClosureCallName; percent: number; day: string } | null;
};

type Firmness = "early" | "soft" | "firm";
type Split = "none" | "amount" | "whether";
type Slot = { date: string; hour: number; snow: number; ice: boolean; tempF: number | null; gustMph: number | null };

type Morning = {
  date: string;
  inches: number;
  iceHours: number;
  commuteShare: number;
  tempF: number | null;
  gustMph: number | null;
  leadHours: number;
  split: Split;
  tempOnly: boolean;
  score: number;
};

export function winterBrief(bundle: Bundle, modelId: string, now = new Date()): WinterBrief {
  const members = selectedMembers(bundle, modelId);
  if (!members.length) return { detail: null, closure: null };
  const clock = civilNow(bundle.timezone, now);
  const today = clock.day;
  const hourNow = Number(clock.stamp.slice(11, 13)) || 0;
  const morning = nextMorning(bundle, members, today, hourNow);
  const detail = snowDetail(bundle, members, today, morning);
  if (!morning) return { detail, closure: null };
  return { detail, closure: project(morning, members.length, today) };
}

function selectedMembers(bundle: Bundle, modelId: string): ModelRun[] {
  if (modelId === BLEND_ID) return bundle.models.filter((model) => model.blend && model.available);
  const model = bundle.models.find((item) => item.id === modelId && item.available);
  return model ? [model] : [];
}

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1));
  utc.setUTCDate(utc.getUTCDate() + days);
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function longWeekday(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1)));
}

function dayLabel(iso: string, today: string): string {
  return iso === today ? "today" : longWeekday(iso);
}

function toInches(value: number, units: UnitSystem): number {
  return units.precipitation === "inch" ? value : value / 2.54;
}

function toF(value: number, units: UnitSystem): number {
  return units.temperature === "fahrenheit" ? value : (value * 9) / 5 + 32;
}

function toMph(value: number, units: UnitSystem): number {
  return units.wind === "mph" ? value : value / 1.609;
}

function known(values: (number | null | undefined)[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) out.push(value);
  }
  return out;
}

function avg(values: (number | null | undefined)[]): number | null {
  const xs = known(values);
  if (!xs.length) return null;
  return xs.reduce((sum, value) => sum + value, 0) / xs.length;
}

function slotsFor(bundle: Bundle, members: ModelRun[], dates: Set<string>): Slot[] {
  const slots: Slot[] = [];
  bundle.times.forEach((stamp, index) => {
    if (stamp.length < 13) return;
    const date = stamp.slice(0, 10);
    const hour = Number(stamp.slice(11, 13));
    if (!dates.has(date) || !Number.isFinite(hour)) return;
    const iceVotes = members.filter((member) => member.hourlyCode[index] != null);
    const temps = known(members.map((member) => member.hourlyTemp[index])).map((value) => toF(value, bundle.units));
    const gusts = known(members.map((member) => member.hourlyGust[index] ?? member.hourlyWind[index])).map((value) => toMph(value, bundle.units));
    slots.push({
      date,
      hour,
      snow: avg(members.map((member) => member.hourlySnow[index])) ?? 0,
      ice: iceVotes.length > 0 && iceVotes.filter((member) => ICE_CODES.has(member.hourlyCode[index] ?? -1)).length / iceVotes.length >= 0.5,
      tempF: temps.length ? Math.min(...temps) : null,
      gustMph: gusts.length ? Math.max(...gusts) : null,
    });
  });
  return slots;
}

function memberInches(member: ModelRun, bundle: Bundle, accept: (date: string, hour: number) => boolean): number | null {
  let total = 0;
  let any = false;
  bundle.times.forEach((stamp, index) => {
    if (stamp.length < 13) return;
    const date = stamp.slice(0, 10);
    const hour = Number(stamp.slice(11, 13));
    if (!accept(date, hour)) return;
    const value = member.hourlySnow[index];
    if (value == null) return;
    any = true;
    total += toInches(value, bundle.units);
  });
  return any ? total : null;
}

function splitOf(amounts: number[]): Split {
  if (amounts.length < 2) return "none";
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  if (min < 0.25 && max >= 1) return "whether";
  if (max - min >= 2) return "amount";
  return "none";
}

function hoursBetween(fromDay: string, fromHour: number, toDay: string, toHour: number): number {
  const start = Date.parse(`${fromDay}T${String(fromHour).padStart(2, "0")}:00:00Z`);
  const end = Date.parse(`${toDay}T${String(toHour).padStart(2, "0")}:00:00Z`);
  return (end - start) / 36e5;
}

function nextMorning(bundle: Bundle, members: ModelRun[], today: string, hourNow: number): Morning | null {
  const start = hourNow >= 12 ? 1 : 0;
  const found: Morning[] = [];
  for (let offset = start; offset <= start + 3; offset += 1) {
    const date = addDays(today, offset);
    const prev = addDays(date, -1);
    const accept = (day: string, hour: number) => (day === prev && hour >= 18) || (day === date && hour <= 11);
    const slots = slotsFor(bundle, members, new Set([prev, date])).filter((slot) => accept(slot.date, slot.hour));
    if (!slots.length) continue;
    const inches = slots.reduce((sum, slot) => sum + toInches(slot.snow, bundle.units), 0);
    const commute = slots.filter((slot) => slot.date === date && slot.hour >= 5 && slot.hour <= 9).reduce((sum, slot) => sum + toInches(slot.snow, bundle.units), 0);
    const iceHours = slots.filter((slot) => slot.ice).length;
    const temps = known(slots.map((slot) => slot.tempF));
    const gusts = known(slots.map((slot) => slot.gustMph));
    const tempF = temps.length ? Math.min(...temps) : null;
    const gustMph = gusts.length ? Math.max(...gusts) : null;
    const totals = known(members.map((member) => memberInches(member, bundle, accept)));
    const tempOnly = inches < 0.25 && iceHours === 0 && tempF != null && tempF <= -10;
    const windHazard = gustMph != null && gustMph >= 40 && tempF != null && tempF <= 20 && inches >= 0.1;
    if (inches < 0.25 && iceHours === 0 && !tempOnly && !windHazard) continue;
    const morning: Morning = {
      date,
      inches,
      iceHours,
      commuteShare: inches > 0 ? commute / inches : 0,
      tempF,
      gustMph,
      leadHours: Math.max(0, hoursBetween(today, hourNow, date, 7)),
      split: totals.length >= 2 ? splitOf(totals) : "none",
      tempOnly,
      score: 0,
    };
    morning.score = rawScore(morning);
    found.push(morning);
  }
  const serious = found.find((morning) => morning.score >= 50 && morning.split !== "whether");
  return serious ?? found[0] ?? null;
}

function rawScore(morning: Morning): number {
  let score = Math.max(snowBand(morning.inches), morning.iceHours >= 3 ? 80 : morning.iceHours > 0 ? 60 : 0);
  if (score === 0 && morning.inches >= 0.05) score = 20;
  if (morning.commuteShare >= 0.4 && morning.inches >= 0.25) score += 10;
  if ((morning.gustMph ?? 0) >= 40 && (morning.inches >= 0.25 || morning.iceHours > 0 || (morning.tempF ?? 99) <= 20)) score += 10;
  if ((morning.gustMph ?? 0) >= 55 && morning.inches >= 0.25) score += 10;
  if ((morning.tempF ?? 99) <= -10 && (morning.inches >= 0.25 || morning.iceHours > 0 || (morning.gustMph ?? 0) >= 30)) score += 10;
  if (morning.tempOnly) score = Math.max(score, (morning.tempF ?? 0) <= -20 ? 30 : 20);
  return Math.min(90, score);
}

function snowBand(inches: number): number {
  if (inches < 0.25) return 0;
  if (inches < 1) return 30;
  if (inches < 3) return 50;
  if (inches < 6) return 70;
  return 80;
}

function project(morning: Morning, memberCount: number, today: string): NonNullable<WinterBrief["closure"]> {
  const day = dayLabel(morning.date, today);
  if (morning.split === "whether") return { call: "Too early", percent: 40, day };
  let firmness = firmnessFor(morning.leadHours, morning.split === "amount", memberCount, morning.inches >= 3 || morning.iceHours >= 2);
  if (morning.tempOnly && firmness === "firm") firmness = "soft";
  const cap = firmness === "firm" ? 90 : 80;
  const percent = Math.min(cap, Math.max(20, firmness === "early" ? Math.floor(morning.score / 20) * 20 : Math.round(morning.score / 10) * 10));
  return { call: callFor(percent, firmness, morning.leadHours), percent, day };
}

function firmnessFor(leadHours: number, amountSplit: boolean, memberCount: number, strong: boolean): Firmness {
  if (amountSplit || leadHours > 48) return "early";
  if (leadHours > 24) return "soft";
  if (memberCount < 2 && !(leadHours <= 12 && strong)) return "soft";
  return "firm";
}

function callFor(percent: number, firmness: Firmness, leadHours: number): ClosureCallName {
  if (firmness === "early") return percent >= 60 ? "Leaning closed" : "Too early";
  if (firmness === "soft") {
    if (percent >= 60) return "Leaning closed";
    if (percent <= 30 || (percent <= 40 && leadHours <= 18)) return "Leaning open";
    return "Too early";
  }
  if (percent >= 70) return "Likely closed";
  if (percent >= 50) return "Leaning closed";
  if (percent <= 20) return "Likely open";
  if (percent <= 40) return "Leaning open";
  return "Too early";
}

function snowDetail(bundle: Bundle, members: ModelRun[], today: string, morning: Morning | null): string | null {
  const focus = morning && morning.inches >= 0.15 ? morning.date : snowDay(bundle, members, today);
  if (!focus) {
    if (morning && morning.iceHours > 0) return freezingLine(morning.date, today);
    return null;
  }
  const prev = addDays(focus, -1);
  const slots = slotsFor(bundle, members, new Set([prev, focus])).filter((slot) => slot.date === focus || (slot.date === prev && slot.hour >= 18));
  const floor = bundle.units.precipitation === "inch" ? 0.01 : 0.05;
  const hits = slots.filter((slot) => slot.snow >= floor);
  const inches = (hits.length ? hits : slots.filter((slot) => slot.date === focus)).reduce((sum, slot) => sum + toInches(slot.snow, bundle.units), 0);
  const accept = (date: string, hour: number) => hits.some((hit) => hit.date === date && hit.hour === hour) || (!hits.length && date === focus);
  const totals = known(members.map((member) => memberInches(member, bundle, accept)));
  const low = totals.length ? Math.min(...totals) : inches;
  const high = totals.length ? Math.max(...totals) : inches;
  const spread = totals.length >= 2 && (low < 0.25 && high >= 1 || high - low >= 2);
  const timing = hits.length ? timingWords(hits, today) : dayLabel(focus, today);
  const ice = hits.some((slot) => slot.ice) || (morning?.date === focus && morning.iceHours > 0);
  const amount = amountWords(spread ? low : inches, spread ? high : inches, bundle.units);
  let text: string;
  if (!spread && inches < 0.15) text = timing ? `Snow possible ${timing}.` : "Snow possible.";
  else if (!spread && amount === "a dusting") text = timing ? `A dusting of snow ${timing}.` : "A dusting of snow.";
  else text = timing ? `Snow ${amount}, mostly ${timing}.` : `Snow ${amount}.`;
  if (ice) text = text.replace(/\.$/, ", with freezing rain.");
  else if (morning && morning.iceHours > 0 && morning.date !== focus) text = `${text} ${freezingLine(morning.date, today)}`;
  return text;
}

function snowDay(bundle: Bundle, members: ModelRun[], today: string): string | null {
  const days = bundle.dates.filter((date) => date >= today).slice(0, 5);
  let best: { date: string; inches: number } | null = null;
  for (const date of days) {
    const amounts = known(members.map((member) => member.days.find((day) => day.date === date)?.snowSum)).map((value) => toInches(value, bundle.units));
    const inches = amounts.length ? amounts.reduce((sum, value) => sum + value, 0) / amounts.length : 0;
    const coded = members.some((member) => SNOW_CODES.has(member.days.find((day) => day.date === date)?.weatherCode ?? -1));
    if (inches < 0.2 && !coded) continue;
    if (!best || inches > best.inches) best = { date, inches };
  }
  return best?.date ?? null;
}

function freezingLine(date: string, today: string): string {
  const day = dayLabel(date, today);
  return day === "today" ? "Freezing rain this morning." : `Freezing rain ${day} morning.`;
}

function amountWords(low: number, high: number, units: UnitSystem): string {
  const label = units.precipitation === "inch" ? "in" : "cm";
  const native = (inches: number) => (units.precipitation === "inch" ? inches : inches * 2.54);
  const coarse = (inches: number) => {
    const value = native(inches);
    if (value < (label === "in" ? 0.5 : 1)) return 0;
    return Math.max(1, Math.round(value));
  };
  const a = coarse(Math.min(low, high));
  const b = coarse(Math.max(low, high));
  if (b === 0) return "a dusting";
  if (a === 0 && b === 1) return `under 1 ${label}`;
  if (a === 0) return `up to ${b} ${label}`;
  if (a === b) return `about ${b} ${label}`;
  return `${a}–${b} ${label}`;
}

function timingWords(hits: Slot[], today: string): string {
  const groups = new Map<string, { date: string; kind: "overnight" | "morning" | "afternoon" | "evening"; snow: number }>();
  for (const hit of hits) {
    const kind = hit.hour < 6 ? "overnight" : hit.hour < 12 ? "morning" : hit.hour < 18 ? "afternoon" : "evening";
    const key = `${hit.date}:${kind}`;
    const group = groups.get(key) ?? { date: hit.date, kind, snow: 0 };
    group.snow += hit.snow;
    groups.set(key, group);
  }
  const ranked = [...groups.values()].sort((a, b) => b.snow - a.snow);
  const top = ranked[0];
  if (!top) return "";
  const second = ranked[1];
  if (!second || second.snow < top.snow * 0.45) return bucketPhrase(top.date, top.kind, today);
  const order = ["overnight", "morning", "afternoon", "evening"];
  const earlier = top.date < second.date || (top.date === second.date && order.indexOf(top.kind) < order.indexOf(second.kind));
  const first = earlier ? top : second;
  const last = earlier ? second : top;
  if (first.kind === "overnight" && last.kind === "morning") {
    return last.date === today ? "overnight into this morning" : `overnight into ${longWeekday(last.date)} morning`;
  }
  const left = bucketPhrase(first.date, first.kind, today);
  const right = first.date === last.date && last.date === today ? (last.kind === "evening" ? "tonight" : last.kind) : bucketPhrase(last.date, last.kind, today);
  return left === right ? left : `${left} into ${right}`;
}

function bucketPhrase(date: string, kind: "overnight" | "morning" | "afternoon" | "evening", today: string): string {
  if (date === today) {
    if (kind === "overnight") return "overnight";
    if (kind === "morning") return "this morning";
    if (kind === "afternoon") return "this afternoon";
    return "tonight";
  }
  const day = longWeekday(date);
  if (kind === "overnight") return `overnight into ${day}`;
  if (kind === "evening") return `${day} evening`;
  return `${day} ${kind}`;
}

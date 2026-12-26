import type { Garment } from "@/lib/domain/garment";
import {
  REQUIRED_SLOTS, type FeedbackType, type HourRange, type Occasion, type Outfit, type Place, type Slot, type WeatherSummary,
} from "@/lib/domain/outfit";
import { countOf, garmentName, sentenceCase } from "./labels";

/** The signed-in person's own calendar day, not the server's. */
export function localDay(now: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** "Today", "Yesterday", "Monday 14 December", and the year once it is another one. */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === dayBefore(today)) return "Yesterday";
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: sameYear ? "long" : undefined,
    day: "numeric",
    month: "long",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${day}T00:00:00Z`))
    .replace(",", "");
}

/** The same, inside a sentence: "today", "yesterday", "Monday 14 December". */
export function dayInSentence(day: string, today: string): string {
  const label = dayLabel(day, today);
  return label === "Today" || label === "Yesterday" ? label.toLowerCase() : label;
}

export function occasionLabel(occasion: Occasion): string {
  return sentenceCase(occasion);
}

function hourLabel(hour: number): string {
  // A plan made late in the evening runs past midnight.
  const clock = hour % 24;
  if (clock === 0) return "midnight";
  if (clock === 12) return "noon";
  return clock < 12 ? `${clock} am` : `${clock - 12} pm`;
}

export function hoursText({ from, to }: HourRange): string {
  return `${hourLabel(from)} to ${hourLabel(to)}`;
}

/** 0.5 above or below still reads as the same temperature. */
const degrees = (value: number) => Math.round(value).toString().replace("-", "\u2212").replace(/^\u22120$/, "0");

const FEELS_DIFFERENT = 3;
const WINDY_KMH = 40;

/** The forecast in one short line. Only says what the numbers say. */
export function weatherText(weather: WeatherSummary): string {
  const range = (min: number, max: number) =>
    degrees(min) === degrees(max) ? `${degrees(min)}°` : `${degrees(min)} to ${degrees(max)}°`;
  const parts = [range(weather.temp_min, weather.temp_max)];
  if (weather.temp_min - weather.feels_min >= FEELS_DIFFERENT) parts.push(`feels like ${degrees(weather.feels_min)}°`);
  else if (weather.feels_max - weather.temp_max >= FEELS_DIFFERENT) parts.push(`feels like ${degrees(weather.feels_max)}°`);
  const wet = weather.snow ? "snow" : "rain";
  if (weather.rain_chance >= 60) parts.push(`${wet} likely`);
  else if (weather.rain_chance >= 30) parts.push(`${wet} possible`);
  else if (weather.rain_chance <= 15 && weather.rain_mm === 0) parts.push("dry");
  if (weather.wind_max >= WINDY_KMH) parts.push("windy");
  return parts.join(", ");
}

export function placeText({ name, region, country }: Pick<Place, "name" | "region" | "country">): string {
  return [name, region === name ? null : region, country].filter(Boolean).join(", ");
}

/** "shoes", "trousers and shoes", "a T-shirt, trousers and shoes". */
export function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

const namesOf = (garments: readonly Garment[]) => garments.map(garmentName).join(", ");

/** A plain list, because names are titles with a capital and do not fit into a sentence. */
export function outfitInWords(outfit: Pick<Outfit, "items">): string {
  return namesOf(outfit.items.map(({ garment }) => garment));
}

export function outfitTitle(outfit: Pick<Outfit, "items" | "name">): string {
  return outfit.name ?? (outfitInWords(outfit) || "Empty outfit");
}

export const SLOT_LABELS: Record<Slot, string> = {
  base: "Top",
  mid: "Second layer",
  outerwear: "Outer layer",
  bottom: "Bottoms",
  footwear: "Shoes",
  accessory: "Accessory",
};

const DELETED: Record<(typeof REQUIRED_SLOTS)[number], string> = { base: "top", bottom: "bottoms", footwear: "shoes" };

/** Every outfit starts with a top, bottoms and shoes, so a gap there means that garment was deleted. */
export function deletedText(outfit: Pick<Outfit, "items">): string | null {
  if (outfit.items.length === 0) return "Everything in this outfit was deleted.";
  const gone = REQUIRED_SLOTS.filter((slot) => !outfit.items.some((item) => item.slot === slot));
  if (gone.length === 0) return null;
  const many = gone.length > 1 || gone[0] !== "base";
  return `The ${joinWords(gone.map((slot) => DELETED[slot]))} from this outfit ${many ? "were" : "was"} deleted.`;
}

/** Clothes that belong to the outfit but cannot be put on right now. */
export function awayText(outfit: Pick<Outfit, "items">): string | null {
  const names = (availability: Garment["availability"]) =>
    namesOf(outfit.items.flatMap(({ garment }) => (garment.availability === availability ? garment : [])));
  const laundry = names("laundry");
  const archived = names("archived");
  return [laundry && `In the laundry: ${laundry}.`, archived && `Archived: ${archived}.`].filter(Boolean).join(" ") || null;
}

export function wornText(days: readonly string[], today: string): string | null {
  const latest = [...days].sort().at(-1);
  if (!latest) return null;
  const when = dayInSentence(latest, today);
  const label = when === "today" || when === "yesterday" ? when : `on ${when}`;
  if (days.length === 1) return `Worn once, ${label}`;
  return `Worn ${countOf(days.length, "time")}, most recently ${label}`;
}

/** One entry per day it was worn, newest day first. An outfit worn twice appears twice. */
export function wornByDay(outfits: readonly Outfit[]): { day: string; outfits: Outfit[] }[] {
  const days = new Map<string, Outfit[]>();
  for (const outfit of outfits) {
    for (const day of outfit.worn_days) days.set(day, [...(days.get(day) ?? []), outfit]);
  }
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, worn]) => ({ day, outfits: worn }));
}

/** The reasons for turning an outfit down. `like` has its own button, `not_this_item` asks which one. */
export const REASONS: { type: Exclude<FeedbackType, "like">; label: string }[] = [
  { type: "too_warm", label: "Too warm" },
  { type: "too_cold", label: "Not warm enough" },
  { type: "too_formal", label: "Too smart" },
  { type: "too_casual", label: "Too casual" },
  { type: "dislike_colours", label: "The colours do not work" },
  { type: "not_this_item", label: "One piece is wrong" },
  { type: "dislike", label: "Just not my taste" },
];

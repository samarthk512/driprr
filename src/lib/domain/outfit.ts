import { z } from "zod";
import type { Garment, GarmentRow } from "./garment";

export const OCCASIONS = [
  "casual", "university", "office", "meeting", "date", "party", "gym", "travel", "formal event",
] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** `mid` is a second layer over the base: hoodie, sweatshirt, jumper or cardigan. */
export const SLOTS = ["base", "mid", "outerwear", "bottom", "footwear", "accessory"] as const;
export type Slot = (typeof SLOTS)[number];
/** An outfit without all of these is not complete. */
export const REQUIRED_SLOTS = ["base", "bottom", "footwear"] as const satisfies readonly Slot[];

/** Local calendar day, YYYY-MM-DD. */
export const daySchema = z.iso.date();

/** The part of the day spent out, in local hours, `from` inclusive and `to` exclusive. */
export interface HourRange { from: number; to: number }

/** Summary of the forecast over the hours the user is out. Celsius, millimetres, km/h. */
export interface WeatherSummary {
  place: string;
  hours: HourRange;
  /** Actual air temperature. */
  temp_min: number;
  temp_max: number;
  /** Feels-like temperature. The engine dresses for these. */
  feels_min: number;
  feels_max: number;
  /** Highest hourly chance of rain or snow, 0..100. */
  rain_chance: number;
  rain_mm: number;
  snow: boolean;
  wind_max: number;
  fetched_at: string;
}

// ---------------------------------------------------------------- engine: src/lib/stylist (pure, no I/O)

export type StylistItem = Pick<GarmentRow,
  "id" | "name" | "product" | "category" | "subcategory" | "main_colour" | "secondary_colours" | "pattern" | "material" | "fit"
  | "style_tags" | "seasons" | "warmth" | "formality" | "availability" | "processing_status">;

export type OutfitItems = Partial<Record<Slot, string>>;

/** An outfit the app suggested, worn or not. */
export interface Shown { item_ids: string[]; day: string }

export interface Wear { item_ids: string[]; day: string }

export const FEEDBACK_TYPES = [
  "like", "dislike", "too_formal", "too_casual", "too_warm", "too_cold", "dislike_colours", "not_this_item",
] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];

export interface FeedbackSignal {
  type: FeedbackType;
  /** Set for `not_this_item`. */
  item_id: string | null;
  item_ids: string[];
  occasion: Occasion;
  day: string;
}

export interface StylistInput {
  items: StylistItem[];
  occasion: Occasion;
  /** Null when there is no forecast. The result must then not claim anything about the weather. */
  weather: WeatherSummary | null;
  day: string;
  wears: Wear[];
  feedback: FeedbackSignal[];
  /** Suggestions of the last few days, so the same favourites do not turn up in every outfit. */
  shown?: Shown[];
  /** Outfit keys (see outfitKey) not to offer again. */
  exclude?: string[];
}

export const SCORE_PARTS = ["weather", "occasion", "colour", "style", "rotation", "preference"] as const;
export type ScorePart = (typeof SCORE_PARTS)[number];

/** Facts the engine used, strongest first. `text` is a finished plain sentence. */
export interface Reason { part: ScorePart; text: string }

/** A rule that had to be relaxed because the wardrobe has nothing that meets it. Shown to the user. */
export interface Compromise { rule: "occasion" | "warmth" | "rain" | "heat"; text: string }

export interface SuggestedOutfit {
  key: string;
  items: OutfitItems;
  score: number;
  /** Each 0..1. */
  parts: Record<ScorePart, number>;
  reasons: Reason[];
  compromises: Compromise[];
}

export type StylistResult =
  | { ok: true; outfits: SuggestedOutfit[] }
  /** Not enough clothes. `missing` are required slots with nothing available. */
  | { ok: false; missing: Slot[] };

export interface SwapOption { item_id: string; outfit: SuggestedOutfit }

/** Same clothes, same key, whatever the order. */
export function outfitKey(items: OutfitItems): string {
  return Object.values(items).filter(Boolean).sort().join("+");
}

// ---------------------------------------------------------------- API

export interface Outfit {
  id: string;
  /** In slot order. A deleted garment simply drops out. */
  items: { slot: Slot; garment: Garment }[];
  occasion: Occasion;
  explanation: string;
  /** True once the wording came from the AI. The facts are the engine's either way. */
  explanation_ai: boolean;
  compromises: Compromise[];
  saved: boolean;
  name: string | null;
  worn_days: string[];
  created_at: string;
}

export interface TodayPlan {
  day: string;
  occasion: Occasion;
  /** Null with `weather_status` saying why. */
  weather: WeatherSummary | null;
  weather_status: "ok" | "no_location" | "unavailable";
  /** The first is the recommendation, the rest alternatives (at most 2). */
  outfits: Outfit[];
  missing: Slot[];
}

export const todayRequestSchema = z.object({
  day: daySchema,
  /** Current local hour, so a plan made in the afternoon ignores the morning. */
  hour: z.number().int().min(0).max(23),
  occasion: z.enum(OCCASIONS).optional(),
  /** Ask for different outfits than the ones on show. */
  another: z.literal(true).optional(),
}).strict();

export const swapRequestSchema = z.object({
  day: daySchema,
  outfit_id: z.uuid(),
  slot: z.enum(SLOTS),
  /** Null takes an optional layer off. */
  item_id: z.uuid().nullable(),
}).strict();

export const feedbackRequestSchema = z.object({
  type: z.enum(FEEDBACK_TYPES),
  item_id: z.uuid().optional(),
  day: daySchema,
}).strict().refine((body) => (body.type === "not_this_item") === (body.item_id !== undefined));

export interface Place { name: string; region: string | null; country: string; latitude: number; longitude: number; timezone: string }
export const placeSchema = z.object({
  name: z.string().trim().min(1).max(100),
  region: z.string().max(100).nullable(),
  country: z.string().max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().max(60),
}).strict();

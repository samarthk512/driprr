import type { Outfit, Slot, TodayPlan, WeatherSummary } from "@/lib/domain/outfit";
import { testGarment } from "./test-garment";

const CATEGORY = {
  base: "top", mid: "top", outerwear: "outerwear", bottom: "bottom", footwear: "footwear", accessory: "accessory",
} as const;

/** An outfit of the given slots, with garments called after them. For tests only. */
export function testOutfit(id: string, change: Partial<Outfit> = {}, slots: Slot[] = ["base", "bottom", "footwear"]): Outfit {
  return {
    id,
    items: slots.map((slot) => ({
      slot,
      garment: testGarment({ id: `${id}-${slot}`, name: `${id} ${slot}`, category: CATEGORY[slot] }),
    })),
    occasion: "casual",
    explanation: "The colours go together.",
    explanation_ai: false,
    compromises: [],
    saved: false,
    name: null,
    worn_days: [],
    created_at: "2026-01-01T10:00:00Z",
    ...change,
  };
}

export function testPlan(outfits: Outfit[], change: Partial<TodayPlan> = {}): TodayPlan {
  return {
    day: "2026-03-02", occasion: "casual", weather: null, weather_status: "no_location", outfits, missing: [], ...change,
  };
}

export function testWeather(change: Partial<WeatherSummary> = {}): WeatherSummary {
  return {
    place: "Leeds", hours: { from: 8, to: 20 }, temp_min: 12, temp_max: 17, feels_min: 11, feels_max: 17,
    rain_chance: 10, rain_mm: 0, snow: false, wind_max: 15, fetched_at: "2026-03-02T07:00:00Z", ...change,
  };
}

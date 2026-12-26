import { SLOTS, type Occasion, type WeatherSummary } from "@/lib/domain/outfit";
import type { OutfitRow } from "./store";

/** All that Gemini gets to see, and all that its wording may mention. No place, no photos, no ids. */
export interface WordingFacts {
  occasion: Occasion;
  weather: {
    feels_like_low_c: number; feels_like_high_c: number; rain_chance_percent: number; snow: boolean; wind_kmh: number;
  } | null;
  garments: { name: string; type: string }[];
  reasons: string[];
}

export function wordingFacts(outfit: OutfitRow, weather: WeatherSummary | null): WordingFacts {
  return {
    occasion: outfit.occasion,
    weather: weather && {
      feels_like_low_c: whole(weather.feels_min), feels_like_high_c: whole(weather.feels_max),
      rain_chance_percent: whole(weather.rain_chance), snow: weather.snow, wind_kmh: whole(weather.wind_max),
    },
    garments: SLOTS.flatMap((slot) => {
      const garment = outfit.outfit_items.find((item) => item.slot === slot)?.wardrobe_items;
      if (!garment) return [];
      const type = garment.subcategory && garment.subcategory !== "other" ? garment.subcategory : garment.category ?? "item";
      // Written by the user, or read from a photo. One line of plain text, so it cannot pose as anything else.
      return [{ name: (garment.name ?? type).replace(/[\p{C}\s<>{}[\]"`]+/gu, " ").trim() || type, type }];
    }),
    reasons: outfit.reasons.map(({ text }) => text),
  };
}

/** Adding 0 turns -0 into 0. */
const whole = (value: number) => Math.round(value) + 0;

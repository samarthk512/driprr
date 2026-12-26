import type { HourRange, Place, WeatherSummary } from "@/lib/domain/outfit";

export interface WeatherProvider {
  /** Summary for those hours of that day, in the place's own time. `to` may run past midnight. */
  forecast(place: Place, day: string, hours: HourRange): Promise<WeatherSummary>;
  /** Cities matching the text, best first, at most MAX_PLACES. */
  search(query: string): Promise<Place[]>;
}

/** The provider is unreachable, too slow, not configured, or answered with something unusable. */
export class WeatherUnavailable extends Error {
  override name = "WeatherUnavailable";
}

export const MAX_PLACES = 6;

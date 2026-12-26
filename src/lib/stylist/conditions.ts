import type { WeatherSummary } from "@/lib/domain/outfit";
import { COMFORT, WEATHER } from "./config";

/** What to dress for. Built from the forecast, or from the time of year when there is none. */
export interface Conditions {
  /** False when there is no forecast: then nothing here may become a rule, a reason or a compromise. */
  forecast: boolean;
  /** Feels-like range, moved by what the user said about being too warm or too cold. */
  low: number;
  high: number;
  wet: boolean;
  maybeWet: boolean;
  snow: boolean;
  windy: boolean;
  evening: boolean;
}

/** @param comfort Degrees the user runs warm (positive) or cold (negative). */
export function conditionsFor(weather: WeatherSummary | null, day: string, comfort: number): Conditions {
  if (!weather) {
    const [low, high] = WEATHER.typicalByMonth[Number(day.slice(5, 7)) - 1] ?? [10, 18];
    return { forecast: false, low: low + comfort, high: high + comfort, wet: false, maybeWet: false, snow: false, windy: false, evening: false };
  }
  return {
    forecast: true,
    low: Math.min(weather.feels_min, weather.feels_max) + comfort,
    high: Math.max(weather.feels_min, weather.feels_max) + comfort,
    wet: weather.snow || weather.rain_chance >= WEATHER.wetChance || weather.rain_mm >= WEATHER.wetMm,
    maybeWet: weather.rain_chance >= WEATHER.maybeWetChance,
    snow: weather.snow,
    windy: weather.wind_max >= WEATHER.windy,
    evening: weather.hours.from >= 17,
  };
}

/** Feels-like temperature that clothes with this much insulation are comfortable at. */
export const comfortableAt = (insulation: number): number =>
  COMFORT.at + (COMFORT.insulation - insulation) / COMFORT.perDegree;

const degrees = (value: number) => `${Math.round(value) || 0}°`;

const feelsDifferent = (feels: number, actual: number) => Math.abs(feels - actual) >= 1.5;

/** "at 3°" or "when it feels like -1°", whichever the clothes were chosen for. */
export const atLow = (weather: WeatherSummary): string => (feelsDifferent(weather.feels_min, weather.temp_min)
  ? `when it feels like ${degrees(weather.feels_min)}` : `at ${degrees(weather.temp_min)}`);
export const atHigh = (weather: WeatherSummary): string => (feelsDifferent(weather.feels_max, weather.temp_max)
  ? `when it feels like ${degrees(weather.feels_max)}` : `at ${degrees(weather.temp_max)}`);
/** "when it reaches 17°", for something that changes as the day warms up. */
export const onceWarm = (weather: WeatherSummary): string => (feelsDifferent(weather.feels_max, weather.temp_max)
  ? `when it feels like ${degrees(weather.feels_max)}` : `when it reaches ${degrees(weather.temp_max)}`);

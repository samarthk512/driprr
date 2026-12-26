import { z } from "zod";
import type { HourRange, Place, WeatherSummary } from "@/lib/domain/outfit";
import { addDays, roundPlace, roundTo1 } from "./hours";
import { MAX_PLACES, WeatherUnavailable, type WeatherProvider } from "./types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const SEARCH_URL = "https://geocoding-api.open-meteo.com/v1/search";
const TIMEOUT_MS = 6_000;
const CACHE_MS = 60 * 60 * 1000;
const MAX_CACHED = 500;

const HOURLY = [
  "temperature_2m", "apparent_temperature", "precipitation_probability", "precipitation", "snowfall", "wind_speed_10m",
] as const;
type Series = (typeof HOURLY)[number];

const numbers = z.array(z.number().nullable());
const forecastSchema = z.object({
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: numbers, apparent_temperature: numbers, precipitation_probability: numbers,
    precipitation: numbers, snowfall: numbers, wind_speed_10m: numbers,
  }),
});
/** `results` is left out when nothing matches. Regions and countries are missing for some places. */
const searchSchema = z.object({
  results: z.array(z.object({
    name: z.string().min(1).max(100),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    admin1: z.string().max(100).nullish(),
    country: z.string().max(100).nullish(),
    timezone: z.string().max(60).nullish(),
  })).optional(),
});

interface DayForecast { hourly: z.infer<typeof forecastSchema>["hourly"]; fetchedAt: number }
interface Options { fetch?: typeof fetch; now?: () => number }

/** Open-Meteo.com, free for non-commercial use and without a key. The screen must show the attribution. */
export class OpenMeteoProvider implements WeatherProvider {
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  /** Whole days, so different hours of one day share a request. Promises, so parallel calls do too. */
  private readonly days = new Map<string, { until: number; forecast: Promise<DayForecast> }>();

  constructor(options: Options = {}) {
    this.fetch = options.fetch ?? ((...args) => fetch(...args));
    this.now = options.now ?? Date.now;
  }

  async forecast(place: Place, day: string, hours: HourRange): Promise<WeatherSummary> {
    const { hourly, fetchedAt } = await this.loadDay(roundPlace(place), day);
    const at = readHours(hourly, day);
    const during = range(hours.from, hours.to);
    // Rain, snow and its chance describe the hour that ends at the label.
    const ending = range(hours.from + 1, hours.to + 1);
    const temperature = at("temperature_2m", during);
    const feels = at("apparent_temperature", during);
    return {
      place: place.name,
      hours,
      temp_min: roundTo1(Math.min(...temperature)),
      temp_max: roundTo1(Math.max(...temperature)),
      feels_min: roundTo1(Math.min(...feels)),
      feels_max: roundTo1(Math.max(...feels)),
      rain_chance: Math.round(Math.max(...at("precipitation_probability", ending))),
      rain_mm: roundTo1(at("precipitation", ending).reduce((sum, value) => sum + value, 0)),
      snow: at("snowfall", ending).some((value) => value > 0),
      wind_max: roundTo1(Math.max(...at("wind_speed_10m", during))),
      fetched_at: new Date(fetchedAt).toISOString(),
    };
  }

  async search(query: string): Promise<Place[]> {
    const parameters = new URLSearchParams({ name: query, count: "10", language: "en", format: "json" });
    const { results = [] } = await this.load(`${SEARCH_URL}?${parameters}`, searchSchema);
    const places = new Map<string, Place>();
    for (const { name, admin1, country, timezone, latitude, longitude } of results) {
      if (!timezone) continue; // without it a day has no start
      const place = roundPlace({ name, region: admin1 || null, country: country ?? "", latitude, longitude, timezone });
      const key = [place.name, place.region, place.country].join("|");
      if (!places.has(key)) places.set(key, place);
    }
    return [...places.values()].slice(0, MAX_PLACES);
  }

  private loadDay({ latitude, longitude, timezone }: Place, day: string): Promise<DayForecast> {
    const now = this.now();
    const key = [latitude, longitude, timezone, day].join("|");
    const cached = this.days.get(key);
    if (cached && cached.until > now) return cached.forecast;

    const parameters = new URLSearchParams({
      latitude: String(latitude), longitude: String(longitude), timezone, hourly: HOURLY.join(","),
      // The next day too, for evenings that run past midnight.
      start_date: day, end_date: addDays(day, 1),
      temperature_unit: "celsius", wind_speed_unit: "kmh", precipitation_unit: "mm",
    });
    const forecast = this.load(`${FORECAST_URL}?${parameters}`, forecastSchema)
      .then(({ hourly }) => ({ hourly, fetchedAt: now }));
    this.days.delete(key);
    this.days.set(key, { until: now + CACHE_MS, forecast });
    // A failure is not worth remembering.
    forecast.catch(() => { if (this.days.get(key)?.forecast === forecast) this.days.delete(key); });
    // Map keeps insertion order, so the first key is the oldest.
    if (this.days.size > MAX_CACHED) this.days.delete(this.days.keys().next().value!);
    return forecast;
  }

  private async load<T>(url: string, schema: z.ZodType<T>): Promise<T> {
    let body: unknown;
    try {
      const response = await this.fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
      if (!response.ok) throw new WeatherUnavailable(`Open-Meteo answered HTTP ${response.status}`);
      body = await response.json();
    } catch (error) {
      if (error instanceof WeatherUnavailable) throw error;
      // The original message can hold the URL, and with it the place.
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new WeatherUnavailable(timedOut ? "Open-Meteo timed out" : "Open-Meteo could not be reached or read");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new WeatherUnavailable("Open-Meteo answered in an unexpected format");
    return parsed.data;
  }
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index);

/** Finds values by their time label. Counting positions would go wrong on days when the clocks change. */
function readHours(hourly: DayForecast["hourly"], day: string) {
  const positions = new Map(hourly.time.map((label, index) => [label, index]));
  return (series: Series, hours: number[]): number[] => {
    const values = hours.map((hour) => {
      const label = `${addDays(day, Math.floor(hour / 24))}T${String(hour % 24).padStart(2, "0")}:00`;
      return hourly[series][positions.get(label) ?? -1];
    }).filter((value) => typeof value === "number");
    // One hour can be missing when the clocks go forward. More than that means the data is not usable.
    if (values.length === 0 || values.length < hours.length - 1) {
      throw new WeatherUnavailable(`Open-Meteo has no ${series} for these hours`);
    }
    return values;
  };
}

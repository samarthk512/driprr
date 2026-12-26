import type { HourRange, Place, WeatherSummary } from "@/lib/domain/outfit";
import { roundPlace } from "./hours";
import { MAX_PLACES, WeatherUnavailable, type WeatherProvider } from "./types";

type Climate = Omit<WeatherSummary, "place" | "hours" | "fetched_at">;

const MILD: Climate = {
  temp_min: 12, temp_max: 17, feels_min: 11, feels_max: 16, rain_chance: 10, rain_mm: 0, snow: false, wind_max: 14,
};

/** Each place always has its own kind of weather. Forecasts for Atlantis always fail. */
const PLACES: { place: Place; climate: Climate | null }[] = [
  { place: { name: "London", region: "England", country: "United Kingdom", latitude: 51.5, longitude: -0.1, timezone: "Europe/London" }, climate: MILD },
  {
    place: { name: "Manchester", region: "England", country: "United Kingdom", latitude: 53.5, longitude: -2.2, timezone: "Europe/London" },
    climate: { temp_min: 7, temp_max: 10, feels_min: 4, feels_max: 7, rain_chance: 85, rain_mm: 6.4, snow: false, wind_max: 32 },
  },
  {
    place: { name: "Seville", region: "Andalusia", country: "Spain", latitude: 37.4, longitude: -6, timezone: "Europe/Madrid" },
    climate: { temp_min: 26, temp_max: 36, feels_min: 26, feels_max: 38, rain_chance: 0, rain_mm: 0, snow: false, wind_max: 11 },
  },
  {
    place: { name: "Tromsø", region: "Troms", country: "Norway", latitude: 69.6, longitude: 19, timezone: "Europe/Oslo" },
    climate: { temp_min: -8, temp_max: -3, feels_min: -14, feels_max: -8, rain_chance: 70, rain_mm: 3.1, snow: true, wind_max: 25 },
  },
  { place: { name: "Atlantis", region: null, country: "Nowhere", latitude: 31, longitude: -24, timezone: "Atlantic/Azores" }, climate: null },
];

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/gi, "o").toLowerCase();

/** Fixed weather for tests and offline development. Only with WEATHER_PROVIDER=mock. */
export class MockWeatherProvider implements WeatherProvider {
  async forecast(place: Place, day: string, hours: HourRange): Promise<WeatherSummary> {
    const known = PLACES.find((entry) => entry.place.name === place.name);
    const climate = known ? known.climate : MILD;
    if (!climate) throw new WeatherUnavailable("The mock has no forecast for this place");
    // Days differ by a degree, too little to change a plan.
    const shift = Number(day.slice(-2)) % 2;
    return {
      ...climate,
      temp_min: climate.temp_min + shift, temp_max: climate.temp_max + shift,
      feels_min: climate.feels_min + shift, feels_max: climate.feels_max + shift,
      place: place.name, hours, fetched_at: new Date().toISOString(),
    };
  }

  async search(query: string): Promise<Place[]> {
    return PLACES.map(({ place }) => place).filter(({ name }) => plain(name).startsWith(plain(query)))
      .map(roundPlace).slice(0, MAX_PLACES);
  }
}

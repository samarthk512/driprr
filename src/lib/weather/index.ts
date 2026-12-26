import "server-only";
import { MockWeatherProvider } from "./mock";
import { OpenMeteoProvider } from "./open-meteo";
import { WeatherUnavailable, type WeatherProvider } from "./types";

export * from "./hours";
export * from "./types";

/** Shared, because it holds the forecast cache. */
let openMeteo: OpenMeteoProvider | undefined;

/** Picks the provider from the environment. The mock is never a silent stand-in. */
export function getWeatherProvider(): WeatherProvider {
  const provider = process.env.WEATHER_PROVIDER || "open-meteo";
  if (provider === "mock") return new MockWeatherProvider();
  if (provider !== "open-meteo") throw new WeatherUnavailable("WEATHER_PROVIDER must be open-meteo or mock");
  return (openMeteo ??= new OpenMeteoProvider());
}

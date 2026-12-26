import { afterEach, describe, expect, it, vi } from "vitest";
import type { Place } from "@/lib/domain/outfit";
import { hoursOut, roundPlace } from "./hours";
import { getWeatherProvider } from "./index";
import { MockWeatherProvider } from "./mock";
import { OpenMeteoProvider } from "./open-meteo";
import { WeatherUnavailable } from "./types";

const DAY = "2026-12-26";
const london: Place = { name: "London", region: "England", country: "United Kingdom", latitude: 51.5085, longitude: -0.1257, timezone: "Europe/London" };

/** Two days in the format documented at open-meteo.com/en/docs. Hour h of day one has temperature h, and so on. */
function fixture(change: (hourly: Record<string, unknown[]>) => void = () => undefined) {
  const hours = Array.from({ length: 48 }, (_, index) => index);
  const hourly: Record<string, unknown[]> = {
    time: hours.map((h) => `2026-12-${h < 24 ? 26 : 27}T${String(h % 24).padStart(2, "0")}:00`),
    temperature_2m: hours.map((h) => h + 0.04),
    apparent_temperature: hours.map((h) => h - 3),
    precipitation_probability: hours.map((h) => h),
    precipitation: hours.map((h) => (h === 20 ? 1.5 : h === 8 ? 9 : 0.1)),
    snowfall: hours.map(() => 0),
    wind_speed_10m: hours.map((h) => 48 - h),
  };
  change(hourly);
  return {
    latitude: 51.5, longitude: -0.099999994, generationtime_ms: 0.08, utc_offset_seconds: 0, timezone: "Europe/London",
    timezone_abbreviation: "GMT", elevation: 23, hourly_units: { time: "iso8601", temperature_2m: "°C" }, hourly,
  };
}

function setup(reply: () => Response | Promise<Response> = () => Response.json(fixture())) {
  let time = Date.parse("2026-12-26T07:00:00Z");
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => reply());
  const provider = new OpenMeteoProvider({ fetch: fetch as unknown as typeof globalThis.fetch, now: () => time });
  return { provider, fetch, advance: (ms: number) => { time += ms; }, url: () => new URL(fetch.mock.calls[0][0]) };
}

describe("hoursOut", () => {
  it.each([
    ["casual", 6, 8, 20], ["office", 13, 13, 20], ["casual", 18, 18, 20], ["casual", 19, 19, 21], ["gym", 22, 22, 24],
    ["casual", 23, 23, 25], ["date", 9, 17, 24], ["party", 22, 22, 24], ["party", 23, 23, 25],
  ] as const)("%s at %d: %d to %d", (occasion, now, from, to) => expect(hoursOut(occasion, now)).toEqual({ from, to }));
});

describe("OpenMeteoProvider.forecast", () => {
  it("asks for the place's own days, with rounded coordinates and no name", async () => {
    const { provider, url } = setup();
    await provider.forecast(london, DAY, { from: 8, to: 20 });
    expect(url().origin + url().pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(Object.fromEntries(url().searchParams)).toMatchObject({
      latitude: "51.5", longitude: "-0.1", timezone: "Europe/London", start_date: DAY, end_date: "2026-12-27",
    });
    expect(url().searchParams.has("name")).toBe(false);
  });

  it("sums up only the hours out", async () => {
    const { provider } = setup();
    expect(await provider.forecast(london, DAY, { from: 8, to: 20 })).toEqual({
      place: "London", hours: { from: 8, to: 20 }, temp_min: 8, temp_max: 19, feels_min: 5, feels_max: 16,
      // Rain is reported for the hour before the label: 20:00 counts, 08:00 does not.
      rain_chance: 20, rain_mm: 2.6, snow: false, wind_max: 40, fetched_at: "2026-12-26T07:00:00.000Z",
    });
  });

  it("runs past midnight", async () => {
    const { provider } = setup();
    expect(await provider.forecast(london, DAY, { from: 23, to: 25 })).toMatchObject({ temp_min: 23, temp_max: 24, rain_chance: 25 });
  });

  it("notices snow", async () => {
    const { provider } = setup(() => Response.json(fixture((hourly) => { hourly.snowfall[12] = 0.3; })));
    expect((await provider.forecast(london, DAY, { from: 8, to: 20 })).snow).toBe(true);
    expect((await provider.forecast(london, DAY, { from: 13, to: 20 })).snow).toBe(false);
  });

  it("copes with the hour that is skipped when the clocks change, but not with real gaps", async () => {
    const without = (...gone: number[]) => setup(() => Response.json(fixture((hourly) => {
      for (const key of Object.keys(hourly)) hourly[key] = hourly[key].filter((_, index) => !gone.includes(index));
    }))).provider.forecast(london, DAY, { from: 8, to: 20 });
    expect(await without(1)).toMatchObject({ temp_min: 8, temp_max: 19 });
    expect(await without(10)).toMatchObject({ temp_min: 8, temp_max: 19 });
    await expect(without(10, 11, 12)).rejects.toBeInstanceOf(WeatherUnavailable);
  });

  it("asks once an hour per place and day, also for parallel requests and other hours", async () => {
    const { provider, fetch, advance } = setup();
    await Promise.all([8, 9, 10].map((from) => provider.forecast(london, DAY, { from, to: 20 })));
    advance(59 * 60_000);
    // A few streets away is the same place once rounded.
    expect((await provider.forecast({ ...london, latitude: 51.52, name: "Holborn" }, DAY, { from: 8, to: 20 })).place).toBe("Holborn");
    expect(fetch).toHaveBeenCalledTimes(1);
    advance(2 * 60_000);
    await provider.forecast(london, DAY, { from: 8, to: 20 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an error status", () => new Response('{"error":true,"reason":"..."}', { status: 400 })],
    ["something else than JSON", () => new Response("<html>")],
    ["missing series", () => Response.json({ hourly: { time: [] } })],
    ["no values", () => Response.json(fixture((hourly) => { hourly.precipitation_probability.fill(null); }))],
    ["a network error", () => { throw new TypeError("fetch failed: 51.5"); }],
    ["a timeout", () => { throw new DOMException("", "TimeoutError"); }],
  ])("reports %s, and tries again next time", async (_what, reply) => {
    const { provider, fetch } = setup(reply);
    const error = await provider.forecast(london, DAY, { from: 8, to: 20 }).catch((problem: Error) => problem);
    expect(error).toBeInstanceOf(WeatherUnavailable);
    expect((error as Error).message).not.toMatch(/51\.5/);
    await expect(provider.forecast(london, DAY, { from: 8, to: 20 })).rejects.toBeInstanceOf(WeatherUnavailable);
    expect(fetch.mock.calls.length).toBe(_what === "no values" ? 1 : 2);
  });
});

describe("OpenMeteoProvider.search", () => {
  const result = { id: 2643743, name: "London", latitude: 51.50853, longitude: -0.12574, elevation: 25, country_code: "GB", timezone: "Europe/London", country: "United Kingdom", admin1: "England", population: 8961989 };

  it("returns rounded places and leaves out doubles and places without a time zone", async () => {
    const { provider, url } = setup(() => Response.json({
      results: [result, { ...result, id: 2 }, { ...result, name: "Nowhere", timezone: undefined }, { ...result, name: "Londen", admin1: undefined, country: undefined }],
      generationtime_ms: 1,
    }));
    expect(await provider.search("lond & on")).toEqual([
      { name: "London", region: "England", country: "United Kingdom", latitude: 51.5, longitude: -0.1, timezone: "Europe/London" },
      { name: "Londen", region: null, country: "", latitude: 51.5, longitude: -0.1, timezone: "Europe/London" },
    ]);
    expect(url().origin).toBe("https://geocoding-api.open-meteo.com");
    expect(url().searchParams.get("name")).toBe("lond & on");
  });

  it("returns at most six, and none when nothing matches", async () => {
    const many = Array.from({ length: 10 }, (_, index) => ({ ...result, admin1: `Region ${index}` }));
    expect(await setup(() => Response.json({ results: many })).provider.search("London")).toHaveLength(6);
    expect(await setup(() => Response.json({ generationtime_ms: 1 })).provider.search("qqqq")).toEqual([]);
  });
});

describe("getWeatherProvider", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the mock only when asked", () => {
    vi.stubEnv("WEATHER_PROVIDER", "mock");
    expect(getWeatherProvider()).toBeInstanceOf(MockWeatherProvider);
    vi.stubEnv("WEATHER_PROVIDER", "");
    expect(getWeatherProvider()).toBeInstanceOf(OpenMeteoProvider);
    expect(getWeatherProvider()).toBe(getWeatherProvider());
    vi.stubEnv("WEATHER_PROVIDER", "other");
    expect(() => getWeatherProvider()).toThrow(WeatherUnavailable);
  });

  it("the mock finds places without accents and knows one place that always fails", async () => {
    const mock = new MockWeatherProvider();
    const [tromso] = await mock.search("tromso");
    expect(await mock.forecast(tromso, DAY, { from: 8, to: 20 })).toMatchObject({ place: "Tromsø", snow: true });
    const [atlantis] = await mock.search("Atl");
    await expect(mock.forecast(atlantis, DAY, { from: 8, to: 20 })).rejects.toBeInstanceOf(WeatherUnavailable);
  });
});

it("roundPlace never gives minus zero", () => {
  expect(Object.is(roundPlace({ ...london, longitude: -0.04 }).longitude, 0)).toBe(true);
});

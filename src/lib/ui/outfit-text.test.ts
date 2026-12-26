import { describe, expect, it } from "vitest";
import {
  awayText, dayLabel, deletedText, hoursText, joinWords, localDay, outfitInWords, outfitTitle, placeText, weatherText, wornByDay,
  wornText,
} from "./outfit-text";
import { testOutfit, testWeather } from "./test-outfit";

describe("days and hours", () => {
  it("uses the local calendar day", () => {
    expect(localDay(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
    expect(localDay(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });
  it("names days", () => {
    expect(dayLabel("2026-03-02", "2026-03-02")).toBe("Today");
    expect(dayLabel("2026-02-28", "2026-03-01")).toBe("Yesterday");
    expect(dayLabel("2026-02-23", "2026-03-02")).toBe("Monday 23 February");
    expect(dayLabel("2025-12-31", "2026-03-02")).toBe("31 December 2025");
  });
  it("reads hours, also past midnight", () => {
    expect(hoursText({ from: 8, to: 20 })).toBe("8 am to 8 pm");
    expect(hoursText({ from: 12, to: 24 })).toBe("noon to midnight");
    expect(hoursText({ from: 23, to: 25 })).toBe("11 pm to 1 am");
  });
});

describe("weatherText", () => {
  it("says only what the numbers say", () => {
    expect(weatherText(testWeather())).toBe("12 to 17°, dry");
    expect(weatherText(testWeather({ rain_chance: 20 }))).toBe("12 to 17°");
    expect(weatherText(testWeather({ rain_chance: 10, rain_mm: 0.4 }))).toBe("12 to 17°");
    expect(weatherText(testWeather({ rain_chance: 45 }))).toBe("12 to 17°, rain possible");
    expect(weatherText(testWeather({ rain_chance: 80, wind_max: 48 }))).toBe("12 to 17°, rain likely, windy");
  });
  it("mentions what it feels like only when that differs", () => {
    expect(weatherText(testWeather({ temp_min: -2.4, temp_max: 1.2, feels_min: -7, feels_max: -1, rain_chance: 70, snow: true }))).toBe(
      "\u22122 to 1°, feels like \u22127°, snow likely",
    );
    expect(weatherText(testWeather({ temp_max: 30, feels_max: 34 }))).toBe("12 to 30°, feels like 34°, dry");
  });
  it("collapses a range that rounds to one number", () => {
    expect(weatherText(testWeather({ temp_min: 11.6, temp_max: 12.4, feels_max: 12 }))).toBe("12°, dry");
    expect(weatherText(testWeather({ temp_min: -0.3, temp_max: 0.2, feels_min: -1, feels_max: 0 }))).toBe("0°, dry");
  });
});

describe("outfits in words", () => {
  it("joins words", () => {
    expect(joinWords([])).toBe("");
    expect(joinWords(["a"])).toBe("a");
    expect(joinWords(["a", "b", "c"])).toBe("a, b and c");
  });
  it("names an outfit after its clothes until it has a name", () => {
    const outfit = testOutfit("o");
    expect(outfitInWords(outfit)).toBe("o base, o bottom, o footwear");
    expect(outfitTitle({ ...outfit, name: "Friday" })).toBe("Friday");
    expect(outfitTitle({ ...outfit, items: [] })).toBe("Empty outfit");
  });
  it("says which required clothes are gone", () => {
    expect(deletedText(testOutfit("o"))).toBeNull();
    expect(deletedText(testOutfit("o", {}, ["bottom", "footwear"]))).toBe("The top from this outfit was deleted.");
    expect(deletedText(testOutfit("o", {}, ["base", "mid"]))).toBe("The bottoms and shoes from this outfit were deleted.");
    expect(deletedText(testOutfit("o", {}, []))).toBe("Everything in this outfit was deleted.");
  });
  it("says which clothes are away", () => {
    const outfit = testOutfit("o");
    expect(awayText(outfit)).toBeNull();
    outfit.items[0]!.garment.availability = "laundry";
    outfit.items[2]!.garment.availability = "archived";
    expect(awayText(outfit)).toBe("In the laundry: o base. Archived: o footwear.");
  });
  it("leaves out a region with the same name", () => {
    expect(placeText({ name: "London", region: "England", country: "United Kingdom" })).toBe("London, England, United Kingdom");
    expect(placeText({ name: "Berlin", region: "Berlin", country: "Germany" })).toBe("Berlin, Germany");
    expect(placeText({ name: "Singapore", region: null, country: "Singapore" })).toBe("Singapore, Singapore");
  });
});

describe("worn", () => {
  it("counts and dates", () => {
    expect(wornText([], "2026-03-02")).toBeNull();
    expect(wornText(["2026-03-02"], "2026-03-02")).toBe("Worn once, today");
    expect(wornText(["2026-02-23", "2026-01-05"], "2026-03-02")).toBe("Worn 2 times, most recently on Monday 23 February");
  });
  it("groups by day, newest first, once per day worn", () => {
    const a = testOutfit("a", { worn_days: ["2026-03-01", "2026-02-01"] });
    const b = testOutfit("b", { worn_days: ["2026-03-01"] });
    expect(wornByDay([a, b]).map(({ day, outfits }) => [day, outfits.map(({ id }) => id)])).toEqual([
      ["2026-03-01", ["a", "b"]],
      ["2026-02-01", ["a"]],
    ]);
  });
});

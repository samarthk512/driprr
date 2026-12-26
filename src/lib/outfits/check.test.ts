import { describe, expect, it } from "vitest";
import { findProblem } from "./check";
import type { WordingFacts } from "./facts";

const cool: WordingFacts = {
  occasion: "office",
  weather: { feels_like_low_c: 7, feels_like_high_c: 12, rain_chance_percent: 60, snow: false, wind_kmh: 18 },
  garments: [
    { name: "White Oxford shirt", type: "shirt" }, { name: "Navy jumper", type: "jumper" },
    { name: "Olive waxed jacket", type: "jacket" }, { name: "Beige chinos", type: "chinos" }, { name: "Brown boots", type: "boots" },
  ],
  reasons: ["The navy jumper and beige chinos go well together.", "Rain is likely, so the olive waxed jacket is there to keep you dry."],
};
const noWeather: WordingFacts = {
  ...cool, weather: null, occasion: "casual",
  garments: [{ name: "White t-shirt", type: "t-shirt" }, { name: "Blue jeans", type: "jeans" }, { name: "Grey trainers", type: "trainers" }],
  reasons: ["White and blue is an easy pairing."],
};

describe("findProblem accepts wording that keeps to the facts", () => {
  it.each([
    "The navy jumper keeps you warm over the white shirt, and the olive jacket is there for the rain.",
    "It feels like 7 to 12 degrees today, so you have a jumper under the jacket. The beige chinos keep it smart enough for the office.",
    "It feels like 7° for now and 12° later on, which the navy jumper copes with.",
    "With a 60% chance of rain, the waxed jacket and brown boots are a sensible choice for the office.",
    "Navy and beige go well together, and the boots will cope with a wet day.",
    "The jumper ties in nicely with the beige chinos, and it's warm enough for a cold day.",
    "The navy jumper suits the office, and there are enough layers for a cold day.",
  ])("%s", (text) => expect(findProblem(text, cool)).toBeNull());

  it("works without a forecast", () => {
    expect(findProblem("The white t-shirt and blue jeans are an easy pairing for a casual day.", noWeather)).toBeNull();
    expect(findProblem("Your grey trainers keep the blue jeans and white T-shirt simple and casual.", noWeather)).toBeNull();
  });
});

describe("findProblem refuses", () => {
  it.each([
    ["a garment that is not there", "Add a scarf to the navy jumper and you're set for the office.", /garment: scarf/],
    ["a suit", "The navy jumper and beige chinos are easier to wear than a dark suit.", /garment: suit|colour/],
    ["its plural", "The navy jumper goes with most scarves and with the beige chinos.", /garment/],
    ["another word for something else", "The navy jumper and the beige trousers go well together.", /garment: trousers/],
    ["a colour that is not there", "The grey jumper and beige chinos go well together.", /colour: grey/],
    ["a vague colour claim", "The neutral shades of the jumper and chinos go well together.", /colour: neutral/],
    ["a colour on the wrong garment", "The beige jumper goes well with the chinos for the office.", /pairing/],
    ["the same with a word in between", "The white waxed jacket will keep the rain off you.", /pairing/],
    ["a material nobody mentioned", "The wool jumper goes well with the beige chinos.", /detail: wool/],
    ["a number that is not there", "It feels like 5 degrees, so the navy jumper is a good idea.", /number: 5/],
    ["a number with another meaning", "There is a 12% chance of rain, so take the olive jacket.", /number: 12 percent/],
    ["the wrong end of a range", "It feels like 7 to 15 degrees, so the navy jumper is a good idea.", /number: 15/],
    ["a minus that is not there", "It feels like -7 degrees, so the navy jumper is a good idea.", /number: -7/],
    ["Fahrenheit", "It feels like 12°F today, so the navy jumper is a good idea.", /number/],
    ["a number in words", "It feels like twelve degrees, so the navy jumper is a good idea.", /number: twelve/],
    ["sunshine", "The navy jumper is right for a sunny day at the office.", /weather: sunny/],
    ["snow", "The brown boots will cope with the snow on the way to the office.", /weather: snow/],
    ["wind that is not forecast", "The olive jacket keeps the wind out on the way to the office.", /weather: wind/],
    ["heat", "The white shirt is a good choice for a hot day at the office.", /weather: hot/],
    ["a warm day that is not", "The navy jumper comes off easily on a warm day.", /weather: warm/],
    ["no rain when it is likely", "There is no rain about, so the brown boots will be fine.", /weather: denies/],
    ["a season", "The navy jumper is a good choice for a winter day.", /weather: winter/],
    ["a part of the day", "The navy jumper will see you through a chilly morning.", /time: morning/],
    ["history", "You haven't worn the navy jumper for a while, so it's a good day for it.", /history/],
    ["another occasion", "The navy jumper and beige chinos are smart enough for a wedding.", /occasion|weather/],
    ["hype", "The navy jumper and beige chinos are a perfect match.", /hype/],
    ["shouting", "The navy jumper and beige chinos go well together!", /whole|characters/],
    ["markup", "The **navy** jumper and beige chinos go well together.", /characters/],
    ["a link", "The navy jumper and beige chinos go well, see example.com for more.", /characters/],
    ["three sentences", "Navy suits beige. The boots are sturdy. The jacket keeps you dry.", /sentences/],
    ["half a sentence", "The navy jumper and beige chinos go well together, and", /whole/],
    ["too much", `The navy jumper ${"and the beige chinos ".repeat(12)}go together.`, /length/],
    ["nothing", "", /length/],
  ])("%s", (_what, text, problem) => expect(findProblem(text, cool)).toMatch(problem));

  it("any weather when there is no forecast", () => {
    for (const text of [
      "The white t-shirt and blue jeans are good for a mild day.", "The blue jeans suit the weather, and the trainers are easy.",
      "The white t-shirt will do for 18 degrees or so today.", "The blue jeans are fine in the rain, and the trainers are easy.",
    ]) expect(findProblem(text, noWeather)).toMatch(/weather|number/);
  });

  it("a t-shirt called a shirt", () => {
    expect(findProblem("The white shirt and blue jeans are an easy pairing.", noWeather)).toBe("garment: shirt");
  });
});

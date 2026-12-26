import { describe, expect, it } from "vitest";
import { VisionBadResponse } from "./types";
import { parseAiResult } from "./parse";

const attributes = {
  name: " Navy  checked shirt ", category: "top", subcategory: "shirt", main_colour: "navy", secondary_colours: ["white"],
  pattern: "checked", material: null, fit: "regular", style_tags: ["classic"], seasons: ["summer"], warmth: "light", formality: "casual",
};
const confidence = Object.fromEntries(Object.keys(attributes).map((key) => [key, 0.8]));
const parse = (changes: object = {}, outer: object = {}) => parseAiResult(
  JSON.stringify({ is_garment: true, multiple_garments: false, attributes: { ...attributes, ...changes }, confidence, ...outer }), "m", "t");

describe("parseAiResult", () => {
  it("accepts a good answer, fenced or not, and gives null fields no confidence", () => {
    const result = parse();
    expect(result).toMatchObject({ model: "m", tagged_at: "t", attributes: { name: "Navy checked shirt", category: "top" } });
    expect(result.confidence.name).toBe(0.8);
    expect(result.confidence).not.toHaveProperty("material");
    const fenced = "```json\n" + JSON.stringify({ is_garment: true, multiple_garments: false, attributes, confidence }) + "\n```";
    expect(parseAiResult(fenced, "m", "t")).toEqual(result);
  });

  it("nulls invalid values and drops their confidence, keeping the rest", () => {
    const result = parse({ main_colour: "teal", fit: 3, subcategory: "boots", warmth: "scorching" });
    expect(result.attributes).toMatchObject({ main_colour: null, fit: null, subcategory: null, warmth: null, pattern: "checked" });
    for (const field of ["main_colour", "fit", "subcategory", "warmth"]) expect(result.confidence).not.toHaveProperty(field);
  });

  it("drops the subcategory when the category is unusable", () => {
    expect(parse({ category: "dress" }).attributes).toMatchObject({ category: null, subcategory: null });
  });

  it("repairs spelling, case, duplicates and filler words", () => {
    expect(parse({
      main_colour: "Gray", secondary_colours: ["grey", "White", "white", "teal"], seasons: ["Fall", "summer"], material: "Unknown",
    }).attributes).toMatchObject({ main_colour: "grey", secondary_colours: ["white"], seasons: ["autumn", "summer"], material: null });
  });

  it("cuts long names and ignores impossible confidence", () => {
    const result = parse({ name: "x".repeat(200) }, { confidence: { name: 7, category: "high", pattern: 0.4 } });
    expect(result.attributes.name).toHaveLength(80);
    expect(result.confidence).toEqual({ pattern: 0.4 });
  });

  describe("exact products", () => {
    const jordan = { name: "White leather trainers", brand: "Jordan", product: "Air Jordan 1 High", colourway: "Pine Green" };
    const known = (changes: object, sure: object = {}) =>
      parse({ ...jordan, ...changes }, { confidence: { ...confidence, brand: 0.95, product: 0.9, colourway: 0.8, ...sure } }).attributes;

    it("names the garment after a product it is sure of, without saying the maker twice", () => {
      expect(known({})).toMatchObject({ ...jordan, name: "Air Jordan 1 High" });
      expect(known({ brand: "Nike", product: "Dunk Low" }).name).toBe("Nike Dunk Low");
    });

    it("keeps the description when only the maker is sure", () => {
      expect(known({ brand: "Nike" }, { product: 0.5 })).toMatchObject({ name: "Nike white leather trainers", product: null, colourway: null });
    });

    it("claims nothing it is unsure of", () => {
      const nothing = { name: "White leather trainers", brand: null, product: null, colourway: null };
      expect(known({}, { brand: 0.4 })).toMatchObject(nothing);
      expect(known({}, { brand: undefined })).toMatchObject(nothing);
      expect(known({ brand: "Unbranded" })).toMatchObject(nothing);
      expect(known({}, { colourway: 0.6 })).toMatchObject({ product: "Air Jordan 1 High", colourway: null });
    });
  });

  it("empties everything when there is no garment", () => {
    const result = parse({}, { is_garment: false, multiple_garments: true });
    expect(result).toMatchObject({ is_garment: false, multiple_garments: false, attributes: { name: null, seasons: [] }, confidence: {} });
  });

  it.each(["", "sorry", "[]", "null", "{}", '{"is_garment":"yes"}', '{"is_garment":true}'])("rejects %j", (content) => {
    expect(() => parseAiResult(content, "m", "t")).toThrow(VisionBadResponse);
  });
});

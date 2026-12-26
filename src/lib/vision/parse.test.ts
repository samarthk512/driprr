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

  it("empties everything when there is no garment", () => {
    const result = parse({}, { is_garment: false, multiple_garments: true });
    expect(result).toMatchObject({ is_garment: false, multiple_garments: false, attributes: { name: null, seasons: [] }, confidence: {} });
  });

  it.each(["", "sorry", "[]", "null", "{}", '{"is_garment":"yes"}', '{"is_garment":true}'])("rejects %j", (content) => {
    expect(() => parseAiResult(content, "m", "t")).toThrow(VisionBadResponse);
  });
});

import { describe, expect, it } from "vitest";
import { ATTRIBUTE_FIELDS, garmentPatchSchema, type AiResult } from "@/lib/domain/garment";
import { changedFields, draftFrom, isChanged, missingRequired, needsCheck, reviewOrder, setField } from "./draft";
import { testGarment } from "./test-garment";

const ai = (confidence: AiResult["confidence"]): AiResult => ({
  is_garment: true, multiple_garments: false, attributes: draftFrom(testGarment()), confidence, model: "mock", tagged_at: "",
});

describe("changedFields", () => {
  const garment = testGarment();
  it("is empty when nothing changed, even after a change is undone", () => {
    const back = setField(setField(draftFrom(garment), "fit", "slim"), "fit", "regular");
    expect(changedFields(garment, back)).toEqual({});
    expect(isChanged(garment, back)).toBe(false);
  });
  it("sends only what changed", () => {
    const draft = setField(setField(draftFrom(garment), "name", "  Blue shirt "), "seasons", ["spring"]);
    expect(changedFields(garment, draft)).toEqual({ name: "Blue shirt", seasons: ["spring"] });
  });
  it("ignores order and stray spaces", () => {
    const draft = { ...draftFrom(garment), seasons: ["autumn" as const, "spring" as const], name: "Navy Oxford shirt " };
    expect(isChanged(garment, draft)).toBe(false);
  });
  it("turns emptied text into null, and always passes the API schema", () => {
    const draft = { ...draftFrom(garment), name: " ", style_tags: ["my tag", " my tag ", ""] };
    const patch = changedFields(garment, draft);
    expect(patch).toEqual({ name: null, style_tags: ["my tag"] });
    expect(garmentPatchSchema.safeParse(patch).success).toBe(true);
  });
  it("clears a type that does not belong to the new category", () => {
    expect(changedFields(garment, setField(draftFrom(garment), "category", "bottom"))).toEqual({ category: "bottom", subcategory: null });
    const other = testGarment({ subcategory: "other" });
    expect(changedFields(other, setField(draftFrom(other), "category", "bottom"))).toEqual({ category: "bottom" });
  });
});

it("asks for category and name when they are missing", () => {
  expect(missingRequired(draftFrom(testGarment()))).toEqual([]);
  expect(missingRequired(draftFrom(testGarment({ name: null, category: null })))).toEqual(["category", "name"]);
});

describe("needsCheck", () => {
  const garment = testGarment({
    ai_result: ai({ name: 0.9, category: 0.95, fit: 0.59, warmth: 0.6, secondary_colours: 0.9 }),
    user_confirmed_fields: ["formality"],
  });
  const draft = draftFrom(garment);
  const check = (field: Parameters<typeof needsCheck>[2], from = draft) => needsCheck(garment, from, field);

  it("marks unsure fields", () => {
    expect(check("fit")).toBe(true);
    expect(check("pattern")).toBe(true); // a value without a confidence
  });
  it("leaves sure, confirmed and corrected fields alone", () => {
    expect(check("name")).toBe(false);
    expect(check("warmth")).toBe(false);
    expect(check("formality")).toBe(false);
    expect(check("fit", setField(draft, "fit", "slim"))).toBe(false);
  });
  it("does not nag about blanks a photo cannot answer, only about ones the wardrobe needs", () => {
    const blank = testGarment({ material: null, secondary_colours: [], main_colour: null, warmth: null, ai_result: ai({}) });
    const marked = (field: Parameters<typeof needsCheck>[2], from = blank) => needsCheck(from, draftFrom(from), field);
    expect(marked("material")).toBe(false);
    expect(marked("secondary_colours")).toBe(false);
    expect(marked("main_colour")).toBe(true);
    expect(marked("warmth")).toBe(true);
    expect(marked("warmth", { ...blank, category: "accessory", subcategory: null })).toBe(false);
  });
  it("puts doubtful fields first and keeps every field once", () => {
    const order = reviewOrder(garment);
    expect(order).toHaveLength(ATTRIBUTE_FIELDS.length);
    expect(new Set(order).size).toBe(ATTRIBUTE_FIELDS.length);
    expect(order.indexOf("fit")).toBeLessThan(order.indexOf("name"));
  });
});

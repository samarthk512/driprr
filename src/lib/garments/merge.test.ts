import { describe, expect, it } from "vitest";
import { garmentPatchSchema, TAGGING_VERSION, type AiResult, type GarmentAttributes, type GarmentPatch } from "@/lib/domain/garment";
import { garmentRow } from "./fake-supabase";
import { buildPatchUpdate, buildTaggingUpdate, mergeAiAttributes, statusAfterFailure } from "./merge";

const ai: GarmentAttributes = {
  name: "Navy shirt", brand: null, product: null, colourway: null, category: "top", subcategory: "shirt", main_colour: "navy", secondary_colours: ["white"],
  pattern: "plain", material: null, fit: "slim", style_tags: ["classic"], seasons: ["summer"], warmth: "light", formality: "formal",
};
const result: AiResult = { is_garment: true, multiple_garments: false, attributes: ai, confidence: {}, model: "m", tagged_at: "t" };

describe("mergeAiAttributes", () => {
  it("never touches confirmed fields, even ones the user cleared", () => {
    const row = garmentRow({ name: "Dad's shirt", fit: null, user_confirmed_fields: ["name", "fit"] });
    const update = mergeAiAttributes(row, ai);
    expect(update).not.toHaveProperty("name");
    expect(update).not.toHaveProperty("fit");
    expect(update).toMatchObject({ category: "top", subcategory: "shirt", main_colour: "navy" });
  });

  it("clears an old AI value when the new answer is null", () => {
    expect(mergeAiAttributes(garmentRow({ material: "denim" }), ai)).toMatchObject({ material: null });
  });

  it("drops a subcategory that does not fit the confirmed category", () => {
    const update = mergeAiAttributes(garmentRow({ category: "outerwear", user_confirmed_fields: ["category"] }), ai);
    expect(update).not.toHaveProperty("category");
    expect(update.subcategory).toBeNull();
  });

  it("keeps the category that a confirmed subcategory needs", () => {
    const row = garmentRow({ category: "outerwear", subcategory: "jacket", user_confirmed_fields: ["subcategory"] });
    const update = mergeAiAttributes(row, ai);
    expect(update).not.toHaveProperty("category");
    expect(update).not.toHaveProperty("subcategory");
  });
});

describe("garmentPatchSchema", () => {
  it.each([
    [{ category: "dress" }], [{ user_id: "x" }], [{ processing_status: "ready" }], [{ confirm: false }],
    [{ name: "   " }], [{ notes: "x".repeat(1001) }], [{ secondary_colours: null }], [null], [[]],
  ])("refuses %j", (body) => {
    expect(garmentPatchSchema.safeParse(body).success).toBe(false);
  });
});

describe("buildPatchUpdate", () => {
  const tagged = garmentRow({ processing_status: "needs_review", name: "Shirt", category: "top", subcategory: "shirt" });

  it("marks every attribute sent as confirmed, but not notes or availability", () => {
    const update = buildPatchUpdate(garmentRow({ user_confirmed_fields: ["fit"] }), { name: "A", material: null, notes: "n", availability: "laundry" });
    expect(update.user_confirmed_fields).toEqual(["name", "material", "fit"]);
    expect(update).toMatchObject({ name: "A", material: null, notes: "n", availability: "laundry" });
    expect(buildPatchUpdate(tagged, { notes: "n" })).toEqual({ notes: "n" });
  });

  it("refuses a subcategory from another category", () => {
    expect(() => buildPatchUpdate(tagged, { subcategory: "boots" })).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(() => buildPatchUpdate(tagged, { category: null, subcategory: "shirt" })).toThrow();
  });

  it("clears a subcategory left over from the old category", () => {
    const row = { ...tagged, user_confirmed_fields: ["subcategory" as const] };
    expect(buildPatchUpdate(row, { category: "footwear" })).toEqual({
      category: "footwear", subcategory: null, user_confirmed_fields: ["category"],
    });
  });

  it("confirms reviewed and failed items, using values from the same request", () => {
    expect(buildPatchUpdate(tagged, { confirm: true })).toEqual({ processing_status: "ready", processing_error: null });
    const failed = garmentRow({ processing_status: "failed", processing_error: "x" });
    expect(buildPatchUpdate(failed, { confirm: true, name: "Hat", category: "accessory" }))
      .toMatchObject({ processing_status: "ready", processing_error: null });
  });

  it.each<[string, Parameters<typeof garmentRow>[0], GarmentPatch, string]>([
    ["no name", { processing_status: "needs_review", category: "top" }, { confirm: true }, "invalid_input"],
    ["category removed", { processing_status: "needs_review", name: "A", category: "top" }, { confirm: true, category: null }, "invalid_input"],
    ["not tagged", { processing_status: "uploaded", name: "A", category: "top" }, { confirm: true }, "invalid_input"],
    ["still running", { processing_status: "processing", name: "A", category: "top" }, { confirm: true }, "already_processing"],
  ])("refuses to confirm: %s", (_label, row, patch, code) => {
    expect(() => buildPatchUpdate(garmentRow(row), patch)).toThrow(expect.objectContaining({ code }));
  });
});

describe("status after tagging", () => {
  it("asks for review, or fails when there is no garment and leaves the attributes alone", () => {
    expect(buildTaggingUpdate(garmentRow(), result)).toMatchObject({ processing_status: "needs_review", name: "Navy shirt", ai_result: result });
    const nothing = buildTaggingUpdate(garmentRow({ name: "Mine" }), { ...result, is_garment: false });
    expect(nothing.processing_status).toBe("failed");
    expect(nothing.processing_error).toMatch(/couldn't find a garment/);
    expect(nothing).not.toHaveProperty("name");
  });

  describe("a second look at a garment already in the wardrobe", () => {
    const row = garmentRow({
      processing_status: "processing", name: "White trainers", category: "footwear", subcategory: "trainers", fit: null,
      user_confirmed_fields: ["fit"], ai_result: { ...result, attributes: ai },
    });

    it("improves it without asking for another review, and leaves corrections alone", () => {
      const better = { ...ai, name: "Air Jordan 1 High", product: "Air Jordan 1 High", category: "footwear" as const, subcategory: "trainers" };
      const update = buildTaggingUpdate(row, { ...result, attributes: better }, true);
      expect(update).toMatchObject({ processing_status: "ready", name: "Air Jordan 1 High", product: "Air Jordan 1 High" });
      expect(update).not.toHaveProperty("fit");
    });

    it("never takes away its name or category", () => {
      const update = buildTaggingUpdate(row, { ...result, attributes: { ...ai, name: null, category: null, subcategory: null } }, true);
      for (const field of ["name", "category", "subcategory"]) expect(update).not.toHaveProperty(field);
    });

    it("keeps everything when the AI sees no garment this time, and does not try for ever", () => {
      const update = buildTaggingUpdate(row, { ...result, is_garment: false }, true);
      expect(update).toEqual({ processing_status: "ready", processing_error: null, ai_result: { ...row.ai_result, version: TAGGING_VERSION } });
    });
  });

  it.each([
    ["uploaded", "rate_limited", "uploaded"], ["uploaded", "quota_exceeded", "uploaded"], ["uploaded", "ai_error", "failed"],
    ["failed", "rate_limited", "uploaded"], ["failed", "quota_exceeded", "failed"], ["failed", "ai_error", "failed"],
    ["needs_review", "ai_error", "needs_review"], ["ready", "rate_limited", "ready"], ["ready", "ai_error", "ready"],
    ["processing", "quota_exceeded", "uploaded"], ["processing", "ai_error", "failed"],
  ] as const)("%s + %s -> %s", (status, failure, expected) => {
    const before = garmentRow({ processing_status: status, processing_error: status === "failed" ? "old" : null });
    expect(statusAfterFailure(before, failure).processing_status).toBe(expected);
  });

  it("keeps the old reason on a failed item when the quota is used up", () => {
    const before = garmentRow({ processing_status: "failed", processing_error: "old" });
    expect(statusAfterFailure(before, "quota_exceeded").processing_error).toBe("old");
  });
});

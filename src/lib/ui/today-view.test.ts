import { describe, expect, it } from "vitest";
import { testGarment } from "./test-garment";
import { testOutfit, testPlan } from "./test-outfit";
import { missingHelp, todayView } from "./today-view";

const shirt = testGarment({ id: "shirt" });
const ready = { status: "ready", garments: [shirt] } as const;
const base = { status: "ready", error: null, plan: null, shownId: null, wardrobe: ready } as const;

describe("todayView", () => {
  const outfits = [testOutfit("a"), testOutfit("b", { worn_days: ["2026-03-02"] })];

  it("shows the chosen outfit, or the recommendation", () => {
    expect(todayView({ ...base, plan: testPlan(outfits), shownId: "b" })).toMatchObject({ kind: "outfits", index: 1, worn: { id: "b" } });
    expect(todayView({ ...base, plan: testPlan(outfits), shownId: "gone" })).toMatchObject({ index: 0, shown: { id: "a" } });
  });
  it("only counts an outfit as worn today if it was", () => {
    const plan = testPlan([testOutfit("a", { worn_days: ["2026-03-01"] })]);
    expect(todayView({ ...base, plan })).toMatchObject({ kind: "outfits", worn: null });
  });
  it("tells an empty wardrobe from a gap in it", () => {
    const plan = testPlan([], { missing: ["base", "bottom", "footwear"] });
    expect(todayView({ ...base, plan, wardrobe: { status: "ready", garments: [] } }).kind).toBe("empty");
    expect(todayView({ ...base, plan, wardrobe: { status: "loading", garments: [] } }).kind).toBe("loading");
    expect(todayView({ ...base, plan }).kind).toBe("missing");
    expect(todayView({ ...base, plan, wardrobe: { status: "error", garments: [] } }).kind).toBe("missing");
  });
  it("reports an error, but not to someone without clothes", () => {
    expect(todayView({ ...base, status: "error", error: "x" })).toEqual({ kind: "error", error: "x" });
    expect(todayView({ ...base, status: "error", error: "x", wardrobe: { status: "ready", garments: [] } }).kind).toBe("empty");
    expect(todayView({ ...base, status: "loading" }).kind).toBe("loading");
  });
});

describe("missingHelp", () => {
  const shoes = (change = {}) => testGarment({ category: "footwear", subcategory: "boots", ...change });

  it("names what to add", () => {
    expect(missingHelp(["footwear"], [shirt])).toEqual({ title: "Add a pair of shoes to get outfits", causes: [], fix: "add" });
    expect(missingHelp(["base", "bottom", "footwear"], []).title).toBe(
      "Add a T-shirt or shirt, a pair of trousers and a pair of shoes to get outfits",
    );
  });
  it("points at clothes waiting for review first, then at the laundry", () => {
    const waiting = shoes({ processing_status: "needs_review" });
    const washing = shoes({ availability: "laundry" });
    const both = missingHelp(["footwear"], [waiting, washing, washing]);
    expect(both.fix).toBe("review");
    expect(both.title).toBe("No shoes ready to wear");
    expect(both.causes).toEqual([
      "1 item is waiting for your review. Outfits only use clothes you have checked.",
      "2 items are marked as in the laundry.",
    ]);
    expect(missingHelp(["footwear"], [washing]).fix).toBe("laundry");
  });
  it("counts an item without a category as a possible cause, and ignores ones that cannot help", () => {
    expect(missingHelp(["footwear"], [testGarment({ category: null, processing_status: "needs_review" })]).fix).toBe("review");
    const jumper = testGarment({ subcategory: "jumper", availability: "laundry" });
    expect(missingHelp(["base"], [jumper, shoes({ availability: "archived" })]).fix).toBe("add");
  });
  it("mentions photos still being tagged", () => {
    const help = missingHelp(["footwear"], [testGarment({ category: null, processing_status: "processing" })]);
    expect(help).toMatchObject({ fix: "add", causes: ["1 photo is still being tagged."] });
  });
});

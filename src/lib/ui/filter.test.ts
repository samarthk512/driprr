import { describe, expect, it } from "vitest";
import { applyFilters, categoryCounts, facetOptions, isFiltering, NO_FILTERS, toggle } from "./filter";
import { testGarment } from "./test-garment";

const wardrobe = [
  testGarment({ id: "shirt", name: "Navy Oxford shirt", created_at: "2026-01-01T00:00:00Z" }),
  testGarment({
    id: "jeans", name: "black jeans", category: "bottom", subcategory: "jeans", main_colour: "black", fit: "slim",
    style_tags: ["streetwear"], seasons: ["winter"], created_at: "2026-01-03T00:00:00Z",
  }),
  testGarment({
    id: "tee", name: "Café tee", subcategory: "t-shirt", main_colour: "white", secondary_colours: ["red"], fit: null,
    style_tags: ["minimal", "band merch"], seasons: ["summer"], availability: "laundry", created_at: "2026-01-02T00:00:00Z",
  }),
  testGarment({ id: "old", name: "Old coat", category: "outerwear", subcategory: "coat", availability: "archived" }),
  testGarment({ id: "new", name: null, category: null, subcategory: null, created_at: "2026-01-04T00:00:00Z" }),
];
const ids = (change: Partial<typeof NO_FILTERS>) => applyFilters(wardrobe, { ...NO_FILTERS, ...change }).map(({ id }) => id);

describe("applyFilters", () => {
  it("hides archived items and puts the newest first", () => {
    expect(ids({})).toEqual(["new", "jeans", "tee", "shirt"]);
  });
  it("shows archived items when asked", () => {
    expect(ids({ availability: ["archived"] })).toEqual(["old"]);
    expect(ids({ availability: ["archived", "laundry"] })).toEqual(["tee", "old"]);
  });
  it("sorts by name without regard to case, unnamed items last", () => {
    expect(ids({ sort: "name" })).toEqual(["jeans", "tee", "shirt", "new"]);
  });
  it("searches names and tags, needs every word, ignores accents and case", () => {
    expect(ids({ query: "CAFE" })).toEqual(["tee"]);
    expect(ids({ query: "streetwear" })).toEqual(["jeans"]);
    expect(ids({ query: "shirt navy" })).toEqual(["shirt"]);
    expect(ids({ query: "navy jeans" })).toEqual([]);
    expect(ids({ query: "   " })).toHaveLength(4);
  });
  it("matches main and other colours", () => {
    expect(ids({ colours: ["red"] })).toEqual(["tee"]);
  });
  it("widens within a group and narrows across groups", () => {
    expect(ids({ colours: ["navy", "black"] })).toEqual(["new", "jeans", "shirt"]);
    expect(ids({ colours: ["navy", "black"], fits: ["slim"], seasons: ["winter"] })).toEqual(["jeans"]);
    expect(ids({ category: "top", styles: ["minimal"] })).toEqual(["tee"]);
  });
});

describe("facets", () => {
  it("offers only values in use, known ones first", () => {
    expect(facetOptions(wardrobe, "styles")).toEqual(["minimal", "streetwear", "classic", "band merch"]);
    expect(facetOptions(wardrobe, "fits")).toEqual(["slim", "regular"]);
  });
  it("counts categories under the other filters", () => {
    expect(categoryCounts(wardrobe, { ...NO_FILTERS, category: "bottom" })).toMatchObject({ all: 4, top: 2, bottom: 1, outerwear: 0 });
    expect(categoryCounts(wardrobe, { ...NO_FILTERS, query: "jeans" })).toMatchObject({ all: 1, top: 0, bottom: 1 });
  });
  it("does not treat sorting as filtering", () => {
    expect(isFiltering({ ...NO_FILTERS, sort: "name", query: " " })).toBe(false);
    expect(isFiltering({ ...NO_FILTERS, category: "top" })).toBe(true);
  });
  it("toggles", () => {
    expect(toggle(["a", "b"], "a")).toEqual(["b"]);
    expect(toggle(["a"], "b")).toEqual(["a", "b"]);
  });
});

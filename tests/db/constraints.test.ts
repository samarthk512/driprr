import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ATTRIBUTE_FIELDS } from "@/lib/domain/garment";
import {
  AVAILABILITIES, CATEGORIES, COLOURS, FITS, FORMALITIES, PATTERNS, PROCESSING_STATUSES, SEASONS, STYLE_TAGS,
  SUBCATEGORIES, WARMTHS,
} from "@/lib/domain/taxonomy";
import {
  addItem, CHECK_VIOLATION, cleanUp, createUser, must, newItem, UNIQUE_VIOLATION, type TestUser,
} from "./helpers";

let user: TestUser;
beforeAll(async () => {
  user = await createUser();
});
afterAll(cleanUp);

const insert = (values: Record<string, unknown>) =>
  user.db.from("wardrobe_items").insert(newItem(user.id, values));

const singleValues: [string, readonly string[]][] = [
  ["category", CATEGORIES], ["main_colour", COLOURS], ["pattern", PATTERNS], ["fit", FITS],
  ["warmth", WARMTHS], ["formality", FORMALITIES], ["availability", AVAILABILITIES],
  ["processing_status", PROCESSING_STATUSES],
];
const listValues: [string, readonly string[]][] = [
  ["secondary_colours", COLOURS], ["seasons", SEASONS], ["style_tags", STYLE_TAGS],
  ["user_confirmed_fields", ATTRIBUTE_FIELDS],
];

describe("vocabulary matches src/lib/domain", () => {
  it.each(singleValues)("%s accepts every known value and nothing else", async (column, values) => {
    must(await user.db.from("wardrobe_items").insert(values.map((value) => newItem(user.id, { [column]: value }))));
    expect((await insert({ [column]: "nonsense" })).error?.code).toBe(CHECK_VIOLATION);
    expect((await insert({ [column]: "" })).error?.code).toBe(CHECK_VIOLATION);
  });

  it.each(listValues)("%s accepts every known element", async (column, values) => {
    must(await user.db.from("wardrobe_items").insert(values.map((value) => newItem(user.id, { [column]: [value] }))));
  });

  it.each(["secondary_colours", "seasons", "user_confirmed_fields"])(
    "%s refuses an unknown element, even next to a valid one",
    async (column) => {
      const valid = listValues.find(([name]) => name === column)![1][0];
      expect((await insert({ [column]: [valid, "nonsense"] })).error?.code).toBe(CHECK_VIOLATION);
      expect((await insert({ [column]: [valid, null] })).error?.code).toBe(CHECK_VIOLATION);
    },
  );

  it("subcategory must belong to the category", async () => {
    const rows = Object.entries(SUBCATEGORIES).flatMap(([category, subcategories]) =>
      subcategories.map((subcategory) => newItem(user.id, { category, subcategory })),
    );
    must(await user.db.from("wardrobe_items").insert(rows));
    expect((await insert({ category: "top", subcategory: "jeans" })).error?.code).toBe(CHECK_VIOLATION);
    expect((await insert({ category: null, subcategory: "jeans" })).error?.code).toBe(CHECK_VIOLATION);
  });
});

describe("other limits", () => {
  it.each([
    ["an empty name", { name: "" }],
    ["a name over 80 characters", { name: "x".repeat(81) }],
    ["a material over 40 characters", { material: "x".repeat(41) }],
    ["notes over 1000 characters", { notes: "x".repeat(1001) }],
    ["over 5 secondary colours", { secondary_colours: COLOURS.slice(0, 6) }],
    ["over 10 style tags", { style_tags: Array.from({ length: 11 }, (_, i) => `tag ${i}`) }],
    ["a style tag over 30 characters", { style_tags: ["minimal", "x".repeat(31)] }],
    ["an empty style tag", { style_tags: ["minimal", ""] }],
    ["an ai_result that is not an object", { ai_result: ["nonsense"] }],
  ])("refuses %s", async (_what, values) => {
    expect((await insert(values)).error?.code).toBe(CHECK_VIOLATION);
  });

  it("refuses image paths outside the item's own folder", async () => {
    const path = `${randomUUID()}/${randomUUID()}/original.jpg`;
    expect((await insert({ original_path: path })).error?.code).toBe(CHECK_VIOLATION);
    expect((await insert({ cutout_path: path })).error?.code).toBe(CHECK_VIOLATION);
    expect((await insert({ front_path: path })).error?.code).toBe(CHECK_VIOLATION);
    expect((await insert({ back_path: path })).error?.code).toBe(CHECK_VIOLATION);
  });
});

it("applies the contract's defaults", async () => {
  expect(await addItem(user)).toMatchObject({
    availability: "available", processing_status: "uploaded", secondary_colours: [], style_tags: [], seasons: [],
    user_confirmed_fields: [], ai_result: null, cutout_path: null,
  });
});

it("refuses a second item with the same client_upload_id, but only for the same user", async () => {
  const { client_upload_id } = await addItem(user);
  expect((await insert({ client_upload_id })).error?.code).toBe(UNIQUE_VIOLATION);

  const other = await createUser();
  await addItem(other, { client_upload_id });
});

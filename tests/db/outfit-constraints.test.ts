import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FEEDBACK_TYPES, OCCASIONS, SCORE_PARTS, SLOTS, type Place } from "@/lib/domain/outfit";
import { addItem, admin, CHECK_VIOLATION, cleanUp, createUser, must, PERMISSION_DENIED, type TestUser } from "./helpers";
import { addWardrobe, DAY, entry, found, parts, plan, savePlan, weather, type Wardrobe } from "./outfit-helpers";

let user: TestUser;
let w: Wardrobe;
let outfitId: string;
beforeAll(async () => {
  user = await createUser();
  w = await addWardrobe(user);
  [outfitId] = (await plan(user, [entry(casual())])).outfit_ids;
});
afterAll(cleanUp);

const casual = () => ({ base: w.shirt, bottom: w.jeans, footwear: w.boots });
/** Tries the values on the stored outfit, where every column can be checked on its own. */
const change = async (values: Record<string, unknown>) =>
  (await admin.from("outfits").update(values).eq("id", outfitId)).error?.code;

describe("vocabulary matches src/lib/domain/outfit.ts", () => {
  it("occasions", async () => {
    for (const occasion of OCCASIONS) expect(await change({ occasion }), occasion).toBeUndefined();
    expect(await change({ occasion: "wedding" })).toBe(CHECK_VIOLATION);
    must(await admin.from("daily_plans").insert(OCCASIONS.map((occasion, index) => ({ user_id: user.id, day: `2026-01-0${index + 1}`, occasion }))));
    expect((await savePlan(user, [], { p_day: "2026-02-01", p_occasion: "wedding" })).error?.code).toBe(CHECK_VIOLATION);
  });

  it("slots", async () => {
    const extra = await addItem(user);
    const row = { user_id: user.id, outfit_id: outfitId, item_id: extra.id };
    must(await user.db.from("outfit_items").insert({ ...row, slot: "accessory" }));
    for (const slot of SLOTS.filter((name) => !(name in casual()))) {
      expect((await user.db.from("outfit_items").update({ slot }).eq("item_id", extra.id)).error, slot).toBeNull();
    }
    expect((await user.db.from("outfit_items").update({ slot: "hat" }).eq("item_id", extra.id)).error?.code).toBe(CHECK_VIOLATION);
    must(await user.db.from("wardrobe_items").delete().eq("id", extra.id));
  });

  it("feedback types, with a garment for not_this_item only", async () => {
    const insert = async (type: string, item_id: string | null) =>
      (await user.db.from("outfit_feedback").insert({ user_id: user.id, outfit_id: outfitId, type, item_id, day: DAY })).error?.code;
    for (const type of FEEDBACK_TYPES) {
      const item = type === "not_this_item" ? w.shirt : null;
      expect(await insert(type, item), type).toBeUndefined();
      expect(await insert(type, item ? null : w.shirt), type).toBe(CHECK_VIOLATION);
    }
    expect(await insert("nonsense", null)).toBe(CHECK_VIOLATION);
  });

  it("score parts, reasons and compromises", async () => {
    const [first, ...others] = SCORE_PARTS;
    expect(await change({ parts: { ...parts, [first]: 1 } })).toBeUndefined();
    expect(await change({ reasons: SCORE_PARTS.map((part) => ({ part, text: "Fine." })) })).toBeUndefined();
    expect(await change({ compromises: ["occasion", "warmth", "rain", "heat"].map((rule) => ({ rule, text: "Fine." })) })).toBeUndefined();
    const bad: Record<string, unknown>[] = [
      { parts: {} }, { parts: [] }, { parts: { ...parts, [first]: 1.01 } }, { parts: { ...parts, [first]: "0.5" } }, { parts: { ...parts, extra: 1 } },
      { parts: Object.fromEntries(others.map((part) => [part, 1])) },
      { reasons: {} }, { reasons: ["x"] }, { reasons: [{ part: "mood", text: "Fine." }] }, { reasons: [{ part: "colour" }] },
      { reasons: [{ part: "colour", text: "" }] }, { reasons: [{ part: "colour", text: "x".repeat(401) }] },
      { compromises: [{ rule: "wind", text: "Fine." }] }, { source: "imported" }, { explanation: "" }, { name: "" }, { name: "x".repeat(81) },
      { item_key: "shirt+jeans" }, { item_key: "" },
    ];
    for (const values of bad) expect(await change(values), JSON.stringify(values).slice(0, 80)).toBe(CHECK_VIOLATION);
  });
});

describe("weather in a plan", () => {
  it.each([
    ["no temperature", { temp_min: undefined }], ["a number as text", { feels_max: "14" }], ["over 100% rain", { rain_chance: 101 }],
    ["less than no rain", { rain_mm: -1 }], ["a minimum above the maximum", { temp_min: 30 }], ["no hours", { hours: undefined }],
    ["half the hours", { hours: { from: 8 } }], ["snow as text", { snow: "no" }],
  ])("refuses %s", async (_what, change) => {
    const { error } = await savePlan(user, [], { p_day: "2026-03-01", p_weather: { ...weather, ...change } });
    expect(error?.code).toBe(CHECK_VIOLATION);
  });

  it("refuses something other than an object, a list of outfits that is not one, and over three outfits", async () => {
    expect((await savePlan(user, [], { p_day: "2026-03-01", p_weather: [] })).error?.code).toBe(CHECK_VIOLATION);
    expect((await savePlan(user, {}, { p_day: "2026-03-01" })).error?.code).toBe("22023");
    const four = [w.shirt, w.tee].flatMap((base) => [w.jeans, w.chinos].map((bottom) => entry({ base, bottom, footwear: w.boots })));
    expect((await savePlan(user, four, { p_day: "2026-03-01" })).error?.code).toBe(CHECK_VIOLATION);
  });
});

describe("profiles.place", () => {
  const london: Place = { name: "London", region: "England", country: "United Kingdom", latitude: 51.5, longitude: -0.1, timezone: "Europe/London" };
  const store = async (place: unknown) => (await user.db.from("profiles").update({ place }).eq("id", user.id)).error?.code;

  it("takes a rounded place, and null to forget it", async () => {
    expect(await store(london)).toBeUndefined();
    expect(found(await user.db.from("profiles").select("place").single()).place).toEqual(london);
    expect(await store({ ...london, region: null, latitude: -34, longitude: 151.2 })).toBeUndefined();
    expect(await store(null)).toBeUndefined();
    expect(must(await user.db.from("profiles").select("place").is("place", null))).toHaveLength(1);
  });

  it.each([
    ["exact coordinates", { latitude: 51.5085 }], ["a latitude that does not exist", { latitude: 91 }], ["a longitude as text", { longitude: "0" }],
    ["no name", { name: "" }], ["no time zone", { timezone: undefined }], ["no region", { region: undefined }], ["other fields", { street: "Downing Street" }],
  ])("refuses %s", async (_what, change) => expect(await store({ ...london, ...change })).toBe(CHECK_VIOLATION));

  it("cannot be set for someone else", async () => {
    const other = await createUser();
    expect(must(await other.db.from("profiles").update({ place: london }).eq("id", user.id).select())).toEqual([]);
    expect((await other.db.from("profiles").insert({ id: user.id, place: london })).error?.code).toBe(PERMISSION_DENIED);
  });
});

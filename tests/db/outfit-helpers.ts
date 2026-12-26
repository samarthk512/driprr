import { SCORE_PARTS, type OutfitItems, type WeatherSummary } from "@/lib/domain/outfit";
import { addItem, must, type TestUser } from "./helpers";

export const DAY = "2026-12-26";
export const FOREIGN_KEY_VIOLATION = "23503";

export const parts = Object.fromEntries(SCORE_PARTS.map((part) => [part, 0.5]));
export const weather: WeatherSummary = {
  place: "London", hours: { from: 8, to: 20 }, temp_min: 10, temp_max: 15.5, feels_min: -9, feels_max: 14, rain_chance: 10,
  rain_mm: 0, snow: false, wind_max: 12, fetched_at: "2026-12-26T08:00:00Z",
};

/** An outfit as the app sends it to save_daily_plan. */
export const entry = (items: OutfitItems, values: Record<string, unknown> = {}) => ({
  items, source: "generated", score: 0.71, parts, compromises: [], explanation: "Navy and beige go together.",
  reasons: [{ part: "colour", text: "Navy and beige go together." }], ...values,
});

const ready = { processing_status: "ready" };

/** Garments for a handful of outfits: ids by name. */
export async function addWardrobe(user: TestUser) {
  const add = async (values: Record<string, unknown>) => (await addItem(user, { ...ready, ...values })).id as string;
  const [shirt, tee, jumper, jeans, chinos, boots, trainers] = await Promise.all([
    add({ name: "White shirt", category: "top", subcategory: "shirt", main_colour: "white" }),
    add({ name: "Grey t-shirt", category: "top", subcategory: "t-shirt", main_colour: "grey" }),
    add({ name: "Navy jumper", category: "top", subcategory: "jumper", main_colour: "navy" }),
    add({ name: "Blue jeans", category: "bottom", subcategory: "jeans", main_colour: "blue" }),
    add({ name: "Beige chinos", category: "bottom", subcategory: "chinos", main_colour: "beige" }),
    add({ name: "Brown boots", category: "footwear", subcategory: "boots", main_colour: "brown" }),
    add({ name: "White trainers", category: "footwear", subcategory: "trainers", main_colour: "white" }),
  ]);
  return { shirt, tee, jumper, jeans, chinos, boots, trainers };
}
export type Wardrobe = Awaited<ReturnType<typeof addWardrobe>>;

export interface Plan { day: string; occasion: string; weather: unknown; outfit_ids: string[]; shown_keys: string[]; updated_at: string }

export const savePlan = (user: TestUser, outfits: unknown, values: Record<string, unknown> = {}) =>
  user.db.rpc("save_daily_plan", {
    p_day: DAY, p_occasion: "casual", p_weather: weather, p_outfits: outfits, p_expected: null, ...values,
  });

/** Saves and returns the plan. Fails the test when it was refused or out of date. */
export async function plan(user: TestUser, outfits: unknown, values: Record<string, unknown> = {}): Promise<Plan> {
  const [row] = must(await savePlan(user, outfits, values)) as Plan[];
  if (!row) throw new Error("The plan was out of date.");
  return row;
}

/** Like must(), for a query without a known row type that gives a list or a row. */
export const found = <T>(result: { data: T; error: { message: string } | null }): NonNullable<T> => {
  const data = must(result);
  if (data === null) throw new Error("Nothing was found.");
  return data as NonNullable<T>;
};

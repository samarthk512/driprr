import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { giveFeedback, listOutfits, markWorn, saveOutfit, setPlace, unmarkWorn } from "@/lib/outfits/library";
import { SupabaseOutfitStore } from "@/lib/outfits/store";
import { planToday, swapChoices, swapInPlan } from "@/lib/outfits/today";
import { MockWeatherProvider } from "@/lib/weather/mock";
import { cleanUp, createUser, must, type TestUser } from "./helpers";
import { addWardrobe, DAY, type Wardrobe } from "./outfit-helpers";

// The services against the real database, where the fake in src/lib/outfits could be too kind.

let user: TestUser;
let other: TestUser;
let w: Wardrobe;
let store: SupabaseOutfitStore;
let others: SupabaseOutfitStore;

beforeAll(async () => {
  [user, other] = await Promise.all([createUser(), createUser()]);
  [w] = await Promise.all([addWardrobe(user), addWardrobe(other)]);
  store = new SupabaseOutfitStore({ supabase: user.db, userId: user.id });
  others = new SupabaseOutfitStore({ supabase: other.db, userId: other.id });
  const [london] = await new MockWeatherProvider().search("London");
  await setPlace(store, london);
});
afterAll(cleanUp);

const plan = (request = {}) => planToday({ store, weather: () => new MockWeatherProvider() }, { day: DAY, hour: 8, ...request });
const ids = (outfits: { id: string }[]) => outfits.map(({ id }) => id);

describe("a day with the real database", () => {
  it("gives parallel requests the same plan", async () => {
    const plans = await Promise.all(Array.from({ length: 5 }, () => plan()));
    expect(plans[0]).toMatchObject({ weather: { place: "London" }, weather_status: "ok", missing: [] });
    expect(plans[0].outfits.length).toBeGreaterThan(0);
    for (const other of plans) expect(ids(other.outfits)).toEqual(ids(plans[0].outfits));
    expect(must(await user.db.from("outfits").select())).toHaveLength(plans[0].outfits.length);
  });

  it("counts parallel taps on another as one", async () => {
    const before = await plan();
    const [a, b] = await Promise.all([plan({ another: true }), plan({ another: true })]);
    expect(ids(a.outfits)).toEqual(ids(b.outfits));
    expect(ids(a.outfits)).not.toEqual(ids(before.outfits));
  });

  it("swaps, saves, wears and learns, all repeatable", async () => {
    const [first] = (await plan()).outfits;
    const { options } = await swapChoices({ store }, first.id, "bottom", DAY);
    expect(options.length).toBeGreaterThan(0);
    const request = { day: DAY, outfit_id: first.id, slot: "bottom", item_id: options[0].garment.id } as const;
    const swapped = (await swapInPlan({ store }, request)).outfits[0];
    expect(swapped.items.find(({ slot }) => slot === "bottom")?.garment.id).toBe(options[0].garment.id);

    await Promise.all([saveOutfit(store, swapped.id, "Pub"), saveOutfit(store, swapped.id, "Pub")]);
    const worn = await Promise.all([markWorn(store, swapped.id, DAY), markWorn(store, swapped.id, DAY)]);
    expect(worn[1]).toMatchObject({ saved: true, name: "Pub", worn_days: [DAY] });
    expect(ids(await listOutfits(store, "saved"))).toEqual([swapped.id]);
    expect(ids(await listOutfits(store, "worn"))).toEqual([swapped.id]);

    const garment = swapped.items[0].garment.id;
    const feedback = await Promise.all([1, 2].map(() => giveFeedback(store, swapped.id, { type: "not_this_item", item_id: garment, day: DAY })));
    expect(feedback[0]).toBe(feedback[1]);
    await giveFeedback(store, swapped.id, { type: "like", day: DAY });
    expect(await giveFeedback(store, swapped.id, { type: "like", day: DAY })).toBeTruthy();
    const history = await store.loadHistory(DAY);
    expect(history.wears).toEqual([{ day: DAY, item_ids: expect.arrayContaining([garment]) }]);
    expect(history.feedback).toHaveLength(2);
    expect(history.feedback).toContainEqual({ type: "not_this_item", item_id: garment, day: DAY, occasion: "casual", item_ids: expect.arrayContaining([garment]) });

    await store.removeFeedback(feedback[0]);
    await expect(store.removeFeedback(feedback[0])).rejects.toMatchObject({ code: "not_found" });
    await store.clearFeedback();
    expect((await store.loadHistory(DAY)).feedback).toEqual([]);
    expect((await unmarkWorn(store, swapped.id, DAY)).worn_days).toEqual([]);
  });

  it("finds the forecast an outfit was planned with, and never overwrites newer wording", async () => {
    const [first] = (await plan()).outfits;
    expect((await store.loadPlanWeather(first.id))?.place).toBe("London");
    await store.saveWording(first.id, "something older", "Too late.");
    expect((await store.loadOutfits([first.id]))[0].explanation_ai).toBe(false);
    await store.saveWording(first.id, first.explanation, "By the AI.");
    expect((await store.loadOutfits([first.id]))[0]).toMatchObject({ explanation: "By the AI.", explanation_ai: true });
  });

  it("plans again when a garment is deleted", async () => {
    const [first] = (await plan()).outfits;
    const gone = first.items.find(({ slot }) => slot === "footwear")!.garment.id;
    must(await user.db.from("wardrobe_items").delete().eq("id", gone));
    const next = await plan();
    expect(next.outfits.length).toBeGreaterThan(0);
    for (const outfit of next.outfits) expect(outfit.items.map(({ garment }) => garment.id)).not.toContain(gone);
  });

  it("keeps another user out", async () => {
    const [first] = (await plan()).outfits;
    const notFound = { code: "not_found" };
    await expect(saveOutfit(others, first.id)).rejects.toMatchObject(notFound);
    await expect(markWorn(others, first.id, DAY)).rejects.toMatchObject(notFound);
    await expect(others.addWear(first.id, DAY)).rejects.toMatchObject(notFound);
    await expect(others.addFeedback(first.id, "like", null, DAY)).rejects.toMatchObject(notFound);
    await expect(swapChoices({ store: others }, first.id, "base", DAY)).rejects.toMatchObject(notFound);
    const theirs = await planToday({ store: others, weather: () => new MockWeatherProvider() }, { day: DAY, hour: 8 });
    expect(theirs.weather_status).toBe("no_location");
    await expect(swapInPlan({ store: others }, { day: DAY, outfit_id: first.id, slot: "base", item_id: w.tee })).rejects.toMatchObject(notFound);
    await expect(swapInPlan({ store: others }, { day: DAY, outfit_id: theirs.outfits[0].id, slot: "base", item_id: w.tee })).rejects.toMatchObject(notFound);
  });
});

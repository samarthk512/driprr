import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Place, StylistInput, TodayPlan, WeatherSummary } from "@/lib/domain/outfit";
import * as stylist from "@/lib/stylist";
import { WeatherUnavailable, type WeatherProvider } from "@/lib/weather";
import { FakeStore } from "./fake-store";
import { hasMoved, planToday, swapChoices, swapInPlan } from "./today";

// A plain engine that takes combinations in order, so these tests do not depend on taste.
vi.mock("@/lib/stylist", async () => {
  const { outfitKey } = await import("@/lib/domain/outfit");
  type Input = import("@/lib/domain/outfit").StylistInput;
  type Items = import("@/lib/domain/outfit").OutfitItems;
  const slotFor = (item: Input["items"][number]) =>
    item.category === "top" ? (item.subcategory === "hoodie" ? "mid" : "base") : item.category;
  const usable = (input: Input) => input.items.filter((item) => item.processing_status === "ready" && item.availability === "available");
  const evaluate = (input: Input, items: Items) => ({
    key: outfitKey(items), items, score: 0.5, compromises: [],
    parts: { weather: 0.5, occasion: 0.5, colour: 0.5, style: 0.5, rotation: 0.5, preference: 0.5 },
    reasons: [{ part: "occasion", text: `Good for ${input.occasion}.` }],
  });
  return {
    slotFor, evaluate,
    suggest: vi.fn((input: Input, count = 3) => {
      const by = (slot: string) => usable(input).filter((item) => slotFor(item) === slot);
      const missing = ["base", "bottom", "footwear"].filter((slot) => by(slot).length === 0);
      if (missing.length > 0) return { ok: false, missing };
      const all = by("base").flatMap((base) => by("bottom").flatMap((bottom) => by("footwear").map((footwear) =>
        evaluate(input, { base: base.id, bottom: bottom.id, footwear: footwear.id }))));
      return { ok: true, outfits: all.filter(({ key }) => !input.exclude?.includes(key)).slice(0, count) };
    }),
    swapOptions: (input: Input, outfit: Items, slot: string) => usable(input)
      .filter((item) => slotFor(item) === slot && !Object.values(outfit).includes(item.id))
      .map((item) => ({ item_id: item.id, outfit: evaluate(input, { ...outfit, [slot]: item.id }) })),
  };
});

const DAY = "2026-12-26";
const london: Place = { name: "London", region: null, country: "UK", latitude: 51.5, longitude: -0.1, timezone: "Europe/London" };
const mild: WeatherSummary = {
  place: "London", hours: { from: 8, to: 20 }, temp_min: 10, temp_max: 15, feels_min: 9, feels_max: 14, rain_chance: 10,
  rain_mm: 0, snow: false, wind_max: 12, fetched_at: "t0",
};

let store: FakeStore;
let forecast: ReturnType<typeof vi.fn<WeatherProvider["forecast"]>>;
const suggest = vi.mocked(stylist.suggest);
const plan = (request: Partial<Parameters<typeof planToday>[1]> = {}) =>
  planToday({ store, weather: () => ({ forecast, search: async () => [] }) }, { day: DAY, hour: 8, ...request });
const ids = (today: TodayPlan) => today.outfits.map(({ id }) => id);
const clothes = (today: TodayPlan) => today.outfits.map(({ items }) => items.map(({ garment }) => garment.id).join(" "));
const lastInput = () => suggest.mock.lastCall?.[0] as StylistInput;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  suggest.mockClear();
  store = new FakeStore();
  store.place = london;
  forecast = vi.fn(async (_place, _day, hours) => ({ ...mild, hours }));
  for (const id of ["shirt", "tee"]) store.addGarment(id, "top");
  for (const id of ["jeans", "chinos"]) store.addGarment(id, "bottom");
  store.addGarment("shoes", "footwear");
  store.addGarment("hoodie", "top", { subcategory: "hoodie" });
});
afterEach(() => vi.restoreAllMocks());

describe("planToday", () => {
  it("gives three outfits and shows the same ones when asked again, also later in the day", async () => {
    const first = await plan();
    expect(first).toMatchObject({ day: DAY, occasion: "casual", weather_status: "ok", missing: [], weather: { place: "London" } });
    expect(clothes(first)).toEqual(["shirt jeans shoes", "shirt chinos shoes", "tee jeans shoes"]);
    expect(first.outfits[0]).toMatchObject({ explanation: "Good for casual.", explanation_ai: false, saved: false, worn_days: [] });
    expect(await plan()).toEqual(first);
    expect(await plan({ hour: 15 })).toEqual(first);
    expect(store.saves).toBe(1);
    // Compared over the hours of the stored plan, not over what is left of the day.
    expect(forecast.mock.lastCall?.[2]).toEqual({ from: 8, to: 20 });
  });

  it("remembers the occasion, and plans again for another one", async () => {
    await plan({ occasion: "office" });
    expect((await plan()).occasion).toBe("office");
    expect(store.saves).toBe(1);
    const evening = await plan({ occasion: "party" });
    expect(evening).toMatchObject({ occasion: "party", weather: { hours: { from: 17, to: 24 } } });
    expect(store.saves).toBe(2);
  });

  it("gives the engine the history", async () => {
    store.history = { wears: [{ item_ids: ["shirt"], day: "2026-12-20" }], feedback: [], shown: [] };
    await plan();
    expect(lastInput()).toMatchObject({ day: DAY, occasion: "casual", weather: mild, wears: store.history.wears });
  });

  it.each([
    ["put in the laundry", () => { store.garments.get("jeans")!.availability = "laundry"; }],
    ["archived", () => { store.garments.get("jeans")!.availability = "archived"; }],
    ["deleted", () => { store.garments.delete("jeans"); }],
    ["being tagged again", () => { store.garments.get("jeans")!.processing_status = "processing"; }],
    ["found to be another category", () => { store.garments.get("jeans")!.category = "outerwear"; }],
  ])("plans again when a garment is %s", async (_what, change) => {
    await plan();
    change();
    expect(clothes(await plan())).toEqual(["shirt chinos shoes", "tee chinos shoes"]);
  });

  it("keeps the outfit that is being worn, through laundry and a new forecast, until asked for another", async () => {
    const [worn] = ids(await plan());
    await store.addWear(worn, DAY);
    store.garments.get("jeans")!.availability = "laundry";
    forecast.mockResolvedValue({ ...mild, feels_max: 30 });
    const later = await plan();
    expect(clothes(later)).toEqual(["shirt jeans shoes", "shirt chinos shoes"]);
    expect(later.outfits[0].worn_days).toEqual([DAY]);
    expect(ids(await plan({ another: true }))).not.toContain(worn);
  });

  it("says what is missing, and notices when it has been added", async () => {
    store.garments.delete("shoes");
    expect(await plan()).toMatchObject({ outfits: [], missing: ["footwear"] });
    store.addGarment("boots", "footwear");
    expect(await plan()).toMatchObject({ missing: [], outfits: [{}, {}, {}] });
  });

  it("another: skips all that was shown today, then starts over", async () => {
    const first = await plan();
    const second = await plan({ another: true });
    expect(clothes(second)).toEqual(["tee chinos shoes"]);
    expect(await plan()).toEqual(second);
    const third = await plan({ another: true });
    expect(ids(third)).toEqual(ids(first));
    expect(clothes(await plan({ another: true }))).toEqual(["tee chinos shoes"]);
  });

  it("ends with one plan when two tabs ask at once", async () => {
    const [a, b] = await Promise.all([plan(), plan()]);
    expect(a).toEqual(b);
    expect(store.saves).toBe(1);
  });

  it("counts two simultaneous taps on another as one", async () => {
    await plan();
    let other: TodayPlan | undefined;
    store.beforeSave = async () => { other = await plan({ another: true }); };
    expect(await plan({ another: true })).toEqual(other);
    expect(store.saves).toBe(2);
  });

  it("gives up on endless conflicts", async () => {
    vi.spyOn(store, "savePlan").mockResolvedValue(null);
    await expect(plan()).rejects.toMatchObject({ code: "internal" });
  });
});

describe("weather in the plan", () => {
  it("does without a forecast and says why", async () => {
    store.place = null;
    expect(await plan()).toMatchObject({ weather: null, weather_status: "no_location", outfits: [{}, {}, {}] });
    expect(lastInput().weather).toBeNull();
    store.place = london;
    forecast.mockRejectedValue(new WeatherUnavailable("down"));
    expect(await plan()).toMatchObject({ weather: null, weather_status: "unavailable" });
    expect(store.saves).toBe(1);
  });

  it("survives a provider that is not configured", async () => {
    const tools = { store, weather: () => { throw new WeatherUnavailable("WEATHER_PROVIDER"); } };
    expect(await planToday(tools, { day: DAY, hour: 8 })).toMatchObject({ weather_status: "unavailable", outfits: [{}, {}, {}] });
  });

  it("plans again once a forecast is there, and when the place changes or goes", async () => {
    store.place = null;
    await plan();
    store.place = london;
    expect((await plan()).weather_status).toBe("ok");
    store.place = { ...london, name: "Leeds" };
    forecast.mockResolvedValue({ ...mild, place: "Leeds" });
    expect((await plan()).weather?.place).toBe("Leeds");
    store.place = null;
    expect(await plan()).toMatchObject({ weather: null, weather_status: "no_location" });
    expect(store.saves).toBe(4);
  });

  it("keeps the plan and its forecast through small changes and outages", async () => {
    const first = await plan();
    forecast.mockResolvedValue({ ...mild, feels_max: 16, rain_chance: 30 });
    expect(await plan()).toEqual(first);
    forecast.mockRejectedValue(new WeatherUnavailable("down"));
    expect(await plan()).toEqual(first);
    // A new plan can still use this morning's forecast, but not for another part of the day.
    expect(await plan({ another: true })).toMatchObject({ weather: mild, weather_status: "ok" });
    expect(await plan({ occasion: "date" })).toMatchObject({ weather: null, weather_status: "unavailable" });
  });

  it("plans again when the forecast has really changed", async () => {
    await plan();
    forecast.mockResolvedValue({ ...mild, rain_chance: 80 });
    expect((await plan()).weather?.rain_chance).toBe(80);
    expect(store.saves).toBe(2);
  });

  it.each([
    [{ feels_min: 6 }, false], [{ feels_min: 5 }, true], [{ feels_max: 18 }, true], [{ snow: true }, true],
    [{ rain_chance: 39 }, false], [{ rain_chance: 40 }, true], [{ wind_max: 32 }, true], [{ temp_max: 30 }, false],
  ])("%j matters: %s", (change, matters) => expect(hasMoved(mild, { ...mild, ...change })).toBe(matters));

  it("rain matters sooner when it crosses the engine's line", () => {
    expect(hasMoved({ ...mild, rain_chance: 40 }, { ...mild, rain_chance: 55 })).toBe(true);
    expect(hasMoved({ ...mild, rain_chance: 45 }, { ...mild, rain_chance: 55 })).toBe(false);
  });
});

describe("swapInPlan", () => {
  const swap = (request: Omit<Parameters<typeof swapInPlan>[1], "day">) => swapInPlan({ store }, { day: DAY, ...request });

  it("changes one garment, keeps the position, and can be undone", async () => {
    const first = await plan();
    const [, second] = ids(first);
    const swapped = await swap({ outfit_id: second, slot: "mid", item_id: "hoodie" });
    expect(clothes(swapped)).toEqual(["shirt jeans shoes", "shirt hoodie chinos shoes", "tee jeans shoes"]);
    expect(swapped).toMatchObject({ weather_status: "ok", occasion: "casual" });
    expect(await plan()).toEqual(swapped);
    const back = await swap({ outfit_id: ids(swapped)[1], slot: "mid", item_id: null });
    expect(ids(back)).toEqual(ids(first));
  });

  it("trades places when it leads to another outfit of today", async () => {
    const [a, b, c] = ids(await plan());
    expect(ids(await swap({ outfit_id: a, slot: "bottom", item_id: "chinos" }))).toEqual([b, a, c]);
  });

  it("answers a repeated request with the same plan", async () => {
    const [a] = ids(await plan());
    const request = { outfit_id: a, slot: "mid", item_id: "hoodie" } as const;
    const once = await swap(request);
    expect(await swap(request)).toEqual(once);
    store.beforeSave = null;
    expect(await swap({ outfit_id: ids(once)[0], slot: "mid", item_id: "hoodie" })).toEqual(once);
    expect(store.saves).toBe(2);
  });

  it("starts again from the new plan when it loses a race", async () => {
    const [a, , c] = ids(await plan());
    store.beforeSave = () => swap({ outfit_id: c, slot: "mid", item_id: "hoodie" });
    expect(clothes(await swap({ outfit_id: a, slot: "mid", item_id: "hoodie" })))
      .toEqual(["shirt hoodie jeans shoes", "shirt chinos shoes", "tee hoodie jeans shoes"]);
  });

  it("refuses what is not an outfit", async () => {
    const [a] = ids(await plan());
    store.addGarment("wet", "top", { availability: "laundry" });
    const attempts: [Partial<Parameters<typeof swap>[0]>, string][] = [
      [{ slot: "bottom", item_id: null }, "invalid_input"], [{ slot: "base", item_id: "wet" }, "invalid_input"],
      [{ slot: "base", item_id: "chinos" }, "invalid_input"], [{ slot: "mid", item_id: "shirt" }, "invalid_input"],
      [{ slot: "mid", item_id: "tee" }, "invalid_input"], [{ slot: "mid", item_id: "nobody's" }, "not_found"],
      [{ outfit_id: "unknown" }, "not_found"],
    ];
    for (const [change, code] of attempts) {
      await expect(swap({ outfit_id: a, slot: "mid", item_id: "hoodie", ...change }), JSON.stringify(change)).rejects.toMatchObject({ code });
    }
    await expect(swapInPlan({ store }, { day: "2026-12-25", outfit_id: a, slot: "mid", item_id: "hoodie" })).rejects.toMatchObject({ code: "not_found" });
    expect(store.saves).toBe(1);
  });

  it("lets a garment that is in the laundry be replaced, but not the one next to it", async () => {
    const [a] = ids(await plan());
    store.garments.get("jeans")!.availability = "laundry";
    await expect(swap({ outfit_id: a, slot: "base", item_id: "tee" })).rejects.toMatchObject({ code: "invalid_input" });
    expect(clothes(await swap({ outfit_id: a, slot: "bottom", item_id: "chinos" }))[0]).toBe("shirt chinos shoes");
  });
});

describe("swapChoices", () => {
  it("lists garments, and says whether the slot can be emptied", async () => {
    const [a] = ids(await plan());
    const choices = await swapChoices({ store }, a, "base", DAY);
    expect(choices).toMatchObject({ options: [{ garment: { id: "tee" }, compromises: [] }], removable: false });
    expect(await swapChoices({ store }, a, "mid", DAY)).toMatchObject({ options: [{ garment: { id: "hoodie" } }], removable: false });
    const [withHoodie] = ids(await swapInPlan({ store }, { day: DAY, outfit_id: a, slot: "mid", item_id: "hoodie" }));
    expect(await swapChoices({ store }, withHoodie, "mid", DAY)).toEqual({ options: [], removable: true });
    for (let index = 0; index < 20; index++) store.addGarment(`extra-${index}`, "top");
    expect((await swapChoices({ store }, a, "base", DAY)).options).toHaveLength(12);
    await expect(swapChoices({ store }, "unknown", "base", DAY)).rejects.toMatchObject({ code: "not_found" });
  });
});

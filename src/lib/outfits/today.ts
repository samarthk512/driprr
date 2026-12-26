import "server-only";
import {
  outfitKey, REQUIRED_SLOTS, type HourRange, type Occasion, type Place, type Slot, type StylistInput, type StylistItem,
  type SuggestedOutfit, type TodayPlan, type WeatherSummary, type swapRequestSchema, type todayRequestSchema,
} from "@/lib/domain/outfit";
import type { Category } from "@/lib/domain/taxonomy";
import { ServiceError, internalError, logFailure, notFound } from "@/lib/garments/errors";
import { evaluate, slotFor, suggest, swapOptions } from "@/lib/stylist";
import { WEATHER } from "@/lib/stylist/config";
import { hoursOut, type WeatherProvider } from "@/lib/weather";
import type { z } from "zod";
import type { OutfitRow, OutfitStore, PlanEntry, PlanRow } from "./store";

const MAX_OUTFITS = 3;
const MAX_SWAPS = 12;
const ATTEMPTS = 6;
/** The engine gives its reasons strongest first. More than this is a list, not an explanation. */
const REASONS_SHOWN = 3;

/** How far a forecast may move, over the same hours, before today's plan is made again. */
export const FORECAST_TOLERANCE = { feels: 4, rainChance: 30, rainChanceAcrossWet: 15, wind: 20 };

const SLOT_CATEGORY: Record<Slot, Category> = {
  base: "top", mid: "top", outerwear: "outerwear", bottom: "bottom", footwear: "footwear", accessory: "accessory",
};

export interface TodayTools {
  store: OutfitStore;
  /** Called late, so that a configuration problem is just another missing forecast. */
  weather: () => WeatherProvider;
}

type Forecast = Pick<TodayPlan, "weather" | "weather_status">;

// ---------------------------------------------------------------------------- the plan of the day

/**
 * Today's outfits: the stored ones while they still hold, otherwise new ones. Saving fails if the plan
 * changed since it was read. Then this starts again, so parallel requests all end up with the same plan.
 */
export async function planToday(tools: TodayTools, request: z.infer<typeof todayRequestSchema>): Promise<TodayPlan> {
  const { store } = tools;
  const { day } = request;
  let another = request.another === true;
  let onShow: string[] | undefined;

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const [plan, place] = await Promise.all([store.loadPlan(day), store.loadPlace()]);
    // Two taps on "another" at once count as one: the first one to finish has already changed the outfits.
    if (onShow && another && !plan?.outfit_ids.some((id) => onShow!.includes(id))) another = false;
    onShow ??= plan?.outfit_ids ?? [];

    const occasion = request.occasion ?? plan?.occasion ?? "casual";
    if (plan && !another && plan.occasion === occasion) {
      const outfits = await store.loadOutfits(plan.outfit_ids);
      // What the user is wearing stays on show, whatever the forecast does and even once it is in the laundry.
      const wearing = (outfit: OutfitRow) =>
        outfit.outfit_items.length > 0 && outfit.outfit_wears.some((wear) => wear.day === day);
      if (outfits.some(wearing)) {
        const forecast: Forecast = plan.weather
          ? { weather: plan.weather, weather_status: "ok" }
          : { weather: null, weather_status: place ? "unavailable" : "no_location" };
        const shown = outfits.filter((outfit) => wearing(outfit) || isWearable(outfit));
        return { day, occasion, ...forecast, outfits: await store.present(shown), missing: [] };
      }
      if (outfits.length > 0 && outfits.length === plan.outfit_ids.length && outfits.every(isWearable)) {
        const forecast = await stillHolds(tools, plan, place, hoursOut(occasion, request.hour));
        if (forecast) return { day, occasion, ...forecast, outfits: await store.present(outfits), missing: [] };
      }
    }

    const forecast = await forecastFor(tools, place, day, hoursOut(occasion, request.hour), plan?.weather ?? null);
    const input = await stylistInput(store, occasion, forecast.weather, day);
    let result = suggest({ ...input, ...(another && { exclude: plan?.shown_keys }) }, MAX_OUTFITS);
    const restart = another && result.ok && result.outfits.length === 0;
    if (restart) result = suggest(input, MAX_OUTFITS);
    const suggested = result.ok ? result.outfits.slice(0, MAX_OUTFITS) : [];

    const saved = await store.savePlan({
      day, occasion, weather: forecast.weather, outfits: suggested.map((outfit) => toEntry(outfit, "generated")),
      expected: plan?.updated_at ?? null, restart,
    });
    if (!saved) continue;
    return {
      day, occasion, ...forecast, missing: result.ok ? [] : result.missing,
      outfits: await store.present(await store.loadOutfits(saved.outfit_ids)),
    };
  }
  logFailure("plan day", { code: "too_many_conflicts" });
  throw internalError();
}

/** Every garment is still there, ready, not in the laundry, and still the kind of garment its slot needs. */
export function isWearable(outfit: OutfitRow): boolean {
  const items = Object.fromEntries(outfit.outfit_items.map((item) => [item.slot, item.wardrobe_items.id]));
  return outfitKey(items) === outfit.item_key
    && outfit.outfit_items.every(({ slot, wardrobe_items: garment }) => isReady(garment) && garment.category === SLOT_CATEGORY[slot]);
}

const isReady = (item: Pick<StylistItem, "availability" | "processing_status" | "category">) =>
  item.processing_status === "ready" && item.availability === "available" && item.category !== null;

// ---------------------------------------------------------------------------- weather

/**
 * What to show with the stored plan, or null when it has to be made again. The stored forecast stays on
 * show, because the outfits and their reasons are based on it. Both forecasts are compared over the same
 * hours: otherwise every plan made in the morning would be thrown away in the warmer afternoon.
 */
async function stillHolds(
  tools: TodayTools, plan: PlanRow, place: Place | null, hours: HourRange,
): Promise<Forecast | null> {
  const stored = plan.weather;
  if (!stored) {
    const latest = await lookUp(tools, place, plan.day, hours);
    return latest.weather ? null : latest;
  }
  if (stored.place !== place?.name) return null;
  const latest = await lookUp(tools, place, plan.day, stored.hours);
  return latest.weather && hasMoved(stored, latest.weather) ? null : { weather: stored, weather_status: "ok" };
}

export function hasMoved(before: WeatherSummary, now: WeatherSummary): boolean {
  // A smaller change counts when it crosses the line at which the engine starts dressing for rain.
  const crossesWet = (before.rain_chance >= WEATHER.wetChance) !== (now.rain_chance >= WEATHER.wetChance);
  const rainChance = crossesWet ? FORECAST_TOLERANCE.rainChanceAcrossWet : FORECAST_TOLERANCE.rainChance;
  return before.snow !== now.snow
    || Math.abs(before.feels_min - now.feels_min) >= FORECAST_TOLERANCE.feels
    || Math.abs(before.feels_max - now.feels_max) >= FORECAST_TOLERANCE.feels
    || Math.abs(before.rain_chance - now.rain_chance) >= rainChance
    || Math.abs(before.wind_max - now.wind_max) >= FORECAST_TOLERANCE.wind;
}

/** When the provider is down, an earlier forecast for the same place, day and part of the day will do. */
async function forecastFor(
  tools: TodayTools, place: Place | null, day: string, hours: HourRange, earlier: WeatherSummary | null,
): Promise<Forecast> {
  const latest = await lookUp(tools, place, day, hours);
  const usable = latest.weather_status === "unavailable" && earlier !== null
    && earlier.place === place?.name && earlier.hours.to === hours.to;
  return usable ? { weather: earlier, weather_status: "ok" } : latest;
}

/** Never fails: trouble with the weather must not cost anyone their outfit. */
async function lookUp(tools: TodayTools, place: Place | null, day: string, hours: HourRange): Promise<Forecast> {
  if (!place) return { weather: null, weather_status: "no_location" };
  try {
    return { weather: await tools.weather().forecast(place, day, hours), weather_status: "ok" };
  } catch (error) {
    logFailure("load forecast", error);
    return { weather: null, weather_status: "unavailable" };
  }
}

// ---------------------------------------------------------------------------- swapping one garment

export async function swapInPlan(
  { store }: Pick<TodayTools, "store">, request: z.infer<typeof swapRequestSchema>,
): Promise<TodayPlan> {
  const { day, outfit_id, slot, item_id } = request;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const [plan, [outfit]] = await Promise.all([store.loadPlan(day), store.loadOutfits([outfit_id])]);
    if (!plan || !outfit) throw notFound("outfit");

    const input = await stylistInput(store, plan.occasion, plan.weather, day);
    const items = itemsOf(outfit);
    delete items[slot];
    if (item_id) items[slot] = item_id;
    checkOutfit(items, input.items, item_id);

    const planned = await store.loadOutfits(plan.outfit_ids);
    const from = planned.findIndex(({ id }) => id === outfit_id);
    const twin = planned.findIndex(({ item_key }) => item_key === outfitKey(items));
    // The same request again, or a tab that is behind: the outfit has been replaced already.
    if (from < 0 && twin < 0) throw notFound("outfit");
    if (from < 0 || from === twin) return toToday(store, plan, planned);

    const entries: PlanEntry[] = planned.map(({ id }) => ({ id }));
    // If the change leads to another outfit of today, those two trade places.
    if (twin >= 0) [entries[from], entries[twin]] = [entries[twin], entries[from]];
    else entries[from] = toEntry(evaluate(input, items), "swapped");

    const saved = await store.savePlan({
      day, occasion: plan.occasion, weather: plan.weather, outfits: entries, expected: plan.updated_at,
    });
    if (saved) return toToday(store, saved, await store.loadOutfits(saved.outfit_ids));
  }
  logFailure("swap", { code: "too_many_conflicts" });
  throw internalError();
}

/** Refuses anything that would not be a complete, wearable outfit. */
function checkOutfit(items: Partial<Record<Slot, string>>, wardrobe: StylistItem[], added: string | null): void {
  const invalid = (message: string) => new ServiceError("invalid_input", message);
  if (added && !wardrobe.some(({ id }) => id === added)) throw notFound();
  if (REQUIRED_SLOTS.some((slot) => !items[slot])) throw invalid("An outfit needs a top, bottoms and shoes.");
  if (new Set(Object.values(items)).size < Object.values(items).length) throw invalid("That item is already in this outfit.");
  for (const [slot, id] of Object.entries(items) as [Slot, string][]) {
    const item = wardrobe.find((candidate) => candidate.id === id);
    if (!item || !isReady(item)) throw invalid("Something in this outfit isn't available right now.");
    if (item.category !== SLOT_CATEGORY[slot] || (slot === "mid" && id === added && slotFor(item) !== "mid")) {
      throw invalid("That item doesn't fit there.");
    }
  }
}

async function toToday(store: OutfitStore, plan: PlanRow, outfits: OutfitRow[]): Promise<TodayPlan> {
  const [presented, place] = await Promise.all([store.present(outfits), plan.weather ? null : store.loadPlace()]);
  return {
    day: plan.day, occasion: plan.occasion, weather: plan.weather,
    weather_status: plan.weather ? "ok" : place ? "unavailable" : "no_location",
    outfits: presented, missing: [],
  };
}

export async function swapChoices(
  { store }: Pick<TodayTools, "store">, outfitId: string, slot: Slot, day: string,
) {
  const [plan, [outfit]] = await Promise.all([store.loadPlan(day), store.loadOutfits([outfitId])]);
  if (!outfit) throw notFound("outfit");
  const input = await stylistInput(store, outfit.occasion, plan?.weather ?? null, day);
  const items = itemsOf(outfit);
  const options = swapOptions(input, items, slot).slice(0, MAX_SWAPS);
  const garments = await store.loadGarments(options.map(({ item_id }) => item_id));
  return {
    options: options.flatMap(({ item_id, outfit: { compromises } }) => {
      const garment = garments.find(({ id }) => id === item_id);
      return garment ? [{ garment, compromises }] : [];
    }),
    removable: Boolean(items[slot]) && !(REQUIRED_SLOTS as readonly Slot[]).includes(slot),
  };
}

// ---------------------------------------------------------------------------- shared

const itemsOf = (outfit: OutfitRow): Partial<Record<Slot, string>> =>
  Object.fromEntries(outfit.outfit_items.map((item) => [item.slot, item.wardrobe_items.id]));

async function stylistInput(
  store: OutfitStore, occasion: Occasion, weather: WeatherSummary | null, day: string,
): Promise<StylistInput> {
  const [items, history] = await Promise.all([store.loadStylistItems(), store.loadHistory(day)]);
  return { items, occasion, weather, day, ...history };
}

function toEntry(outfit: SuggestedOutfit, source: "generated" | "swapped"): PlanEntry {
  const { score, parts, reasons, compromises } = outfit;
  // A slot that is present but undefined would become null on its way to the database.
  const items = Object.fromEntries(Object.entries(outfit.items).filter(([, id]) => id));
  return { items, source, score, parts, reasons, compromises, explanation: engineText(outfit) };
}

/** The explanation without AI. */
export function engineText({ reasons }: Pick<SuggestedOutfit, "reasons">): string {
  return reasons.slice(0, REASONS_SHOWN).map(({ text }) => text).join(" ") || "A complete outfit from clothes you have available today.";
}

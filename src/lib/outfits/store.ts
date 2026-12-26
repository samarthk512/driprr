import "server-only";
import type { GarmentRow } from "@/lib/domain/garment";
import {
  SLOTS, type FeedbackSignal, type FeedbackType, type Occasion, type Outfit, type OutfitItems, type Place, type Slot,
  type StylistItem, type Shown, type SuggestedOutfit, type Wear, type WeatherSummary,
} from "@/lib/domain/outfit";
import { failed, toGarments, type Context } from "@/lib/garments/service";
import { logFailure, notFound } from "@/lib/garments/errors";
import { addDays } from "@/lib/weather";

const PAGE_SIZE = 1000;
const WEAR_DAYS = 60;
const FEEDBACK_DAYS = 90;
const SHOWN_DAYS = 4;
const SHOWN_MOST = 60;
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
/** Another request got in between: a garment has just been deleted, or two plans waited for each other. */
const RETRYABLE = [FOREIGN_KEY_VIOLATION, "40P01"];

const OUTFIT = "*, outfit_items(slot, wardrobe_items(*)), outfit_wears(day)";
const STYLIST_ITEM = "id, name, product, category, subcategory, main_colour, secondary_colours, pattern, material, fit, style_tags,"
  + " seasons, warmth, formality, availability, processing_status";

/** Row of public.outfits with its garments and the days it was worn. */
export interface OutfitRow {
  id: string;
  item_key: string;
  occasion: Occasion;
  reasons: SuggestedOutfit["reasons"];
  compromises: SuggestedOutfit["compromises"];
  explanation: string;
  explanation_ai: boolean;
  name: string | null;
  saved_at: string | null;
  created_at: string;
  outfit_items: { slot: Slot; wardrobe_items: GarmentRow }[];
  outfit_wears: { day: string }[];
}

/** Row of public.daily_plans. */
export interface PlanRow {
  day: string;
  occasion: Occasion;
  weather: WeatherSummary | null;
  outfit_ids: string[];
  shown_keys: string[];
  updated_at: string;
}

/** An outfit of a plan: one that stays as it is, or a new one. */
export type PlanEntry = { id: string } | (Pick<SuggestedOutfit, "score" | "parts" | "reasons" | "compromises"> & {
  items: OutfitItems; source: "generated" | "swapped"; explanation: string;
});

export interface PlanWrite {
  day: string;
  occasion: Occasion;
  weather: WeatherSummary | null;
  outfits: PlanEntry[];
  /** updated_at of the plan this one replaces, null when there was none. */
  expected: string | null;
  /** Forgets what was shown earlier today. */
  restart?: boolean;
}

export interface History { wears: Wear[]; feedback: FeedbackSignal[]; shown: Shown[] }

/** Everything the outfit services read and write. An interface, so tests can use a fake. */
export interface OutfitStore {
  loadPlan(day: string): Promise<PlanRow | null>;
  /** Null when another request changed the plan first. Then nothing was written. */
  savePlan(plan: PlanWrite): Promise<PlanRow | null>;
  /** In the order asked for. Unknown ids are left out. */
  loadOutfits(ids: string[]): Promise<OutfitRow[]>;
  listOutfits(view: "saved" | "worn"): Promise<OutfitRow[]>;
  loadStylistItems(): Promise<StylistItem[]>;
  loadHistory(day: string): Promise<History>;
  loadGarments(ids: string[]): Promise<Awaited<ReturnType<typeof toGarments>>>;
  present(rows: OutfitRow[]): Promise<Outfit[]>;

  loadPlace(): Promise<Place | null>;
  savePlace(place: Place | null): Promise<void>;

  /** `name` undefined keeps the name there is. */
  save(id: string, name: string | null | undefined): Promise<void>;
  unsave(id: string): Promise<void>;
  addWear(id: string, day: string): Promise<void>;
  removeWear(id: string, day: string): Promise<void>;
  addFeedback(id: string, type: FeedbackType, itemId: string | null, day: string): Promise<string>;
  removeFeedback(id: string): Promise<void>;
  clearFeedback(): Promise<void>;

  hasConsent(): Promise<boolean>;
  useQuota(limit: number): Promise<boolean>;
  /** Weather of the latest plan that holds this outfit. */
  loadPlanWeather(outfitId: string): Promise<WeatherSummary | null>;
  /** Does nothing if the explanation has changed since `previous` was read. */
  saveWording(id: string, previous: string, wording: string): Promise<void>;
}

interface Answer<T> { data: T | null; error: { code?: string } | null }

/** Runs as the signed-in user, so row level security applies. The user_id filters are a second lock. */
export class SupabaseOutfitStore implements OutfitStore {
  constructor(private readonly context: Context) {}

  private from(table: string) {
    return this.context.supabase.from(table);
  }

  async loadPlan(day: string): Promise<PlanRow | null> {
    return read("load plan", await this.from("daily_plans").select("*")
      .eq("user_id", this.context.userId).eq("day", day).maybeSingle());
  }

  async savePlan(plan: PlanWrite): Promise<PlanRow | null> {
    const { data, error } = await this.context.supabase.rpc("save_daily_plan", {
      p_day: plan.day, p_occasion: plan.occasion, p_weather: plan.weather, p_outfits: plan.outfits,
      p_expected: plan.expected, p_restart: plan.restart ?? false,
    });
    if (error && RETRYABLE.includes(error.code)) return null;
    if (error) throw failed("save plan", error);
    return (data as PlanRow[])[0] ?? null;
  }

  async loadOutfits(ids: string[]): Promise<OutfitRow[]> {
    if (ids.length === 0) return [];
    const rows: OutfitRow[] = read("load outfits", await this.from("outfits").select(OUTFIT)
      .eq("user_id", this.context.userId).in("id", ids)) ?? [];
    return ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
  }

  async listOutfits(view: "saved" | "worn"): Promise<OutfitRow[]> {
    const saved = view === "saved";
    return this.readAll<OutfitRow>("list outfits", (from, to) => {
      const query = this.from("outfits").select(saved ? OUTFIT : OUTFIT.replace("outfit_wears", "outfit_wears!inner"))
        .eq("user_id", this.context.userId);
      return (saved ? query.not("saved_at", "is", null) : query)
        .order("saved_at", { ascending: false }).order("id").range(from, to);
    });
  }

  async loadStylistItems(): Promise<StylistItem[]> {
    return this.readAll<StylistItem>("load items", (from, to) => this.from("wardrobe_items").select(STYLIST_ITEM)
      .eq("user_id", this.context.userId).order("created_at", { ascending: false }).order("id").range(from, to));
  }

  async loadHistory(day: string): Promise<History> {
    // At most 1000 rows each. Newest first, so only the least important ones could ever be missing.
    const [wears, feedback, shown] = await Promise.all([
      this.from("outfit_wears").select("day, outfits(outfit_items(item_id))")
        .eq("user_id", this.context.userId).gte("day", addDays(day, -WEAR_DAYS)).order("day", { ascending: false }),
      this.from("outfit_feedback").select("type, item_id, day, outfits(occasion, outfit_items(item_id))")
        .eq("user_id", this.context.userId).gte("day", addDays(day, -FEEDBACK_DAYS))
        .order("day", { ascending: false }).order("created_at", { ascending: false }),
      this.from("outfits").select("created_at, outfit_items(item_id)")
        .eq("user_id", this.context.userId).eq("source", "generated").gte("created_at", addDays(day, -SHOWN_DAYS))
        .order("created_at", { ascending: false }).limit(SHOWN_MOST),
    ]);
    type Items = { outfit_items: { item_id: string }[] };
    const itemIds = (outfit: Items) => outfit.outfit_items.map(({ item_id }) => item_id);
    const wearRows = read<{ day: string; outfits: Items }[]>("load wears", wears as never) ?? [];
    const feedbackRows = read<(Pick<FeedbackSignal, "type" | "item_id" | "day"> & { outfits: Items & { occasion: Occasion } })[]>(
      "load feedback", feedback as never) ?? [];
    const shownRows = read<(Items & { created_at: string })[]>("load suggestions", shown as never) ?? [];
    return {
      shown: shownRows.map((row) => ({ day: row.created_at.slice(0, 10), item_ids: itemIds(row) })),
      wears: wearRows.map((row) => ({ day: row.day, item_ids: itemIds(row.outfits) })),
      feedback: feedbackRows.map(({ outfits, ...signal }) => ({
        ...signal, occasion: outfits.occasion, item_ids: itemIds(outfits),
      })),
    };
  }

  async loadGarments(ids: string[]) {
    if (ids.length === 0) return [];
    const rows: GarmentRow[] = read("load items", await this.from("wardrobe_items").select("*")
      .eq("user_id", this.context.userId).in("id", ids)) ?? [];
    return toGarments(this.context.supabase, ids.flatMap((id) => rows.find((row) => row.id === id) ?? []));
  }

  async present(rows: OutfitRow[]): Promise<Outfit[]> {
    // The same trousers are often in all three outfits. Sign their picture once.
    const unique = new Map(rows.flatMap((row) => row.outfit_items).map(({ wardrobe_items: row }) => [row.id, row]));
    const garments = new Map((await toGarments(this.context.supabase, [...unique.values()])).map((garment) => [garment.id, garment]));
    return rows.map((row) => ({
      id: row.id,
      items: SLOTS.flatMap((slot) => {
        const garment = garments.get(row.outfit_items.find((item) => item.slot === slot)?.wardrobe_items.id ?? "");
        return garment ? [{ slot, garment }] : [];
      }),
      occasion: row.occasion,
      explanation: row.explanation,
      explanation_ai: row.explanation_ai,
      compromises: row.compromises,
      saved: row.saved_at !== null,
      name: row.name,
      worn_days: row.outfit_wears.map(({ day }) => day).sort().reverse(),
      created_at: row.created_at,
    }));
  }

  async loadPlace(): Promise<Place | null> {
    const profile = read<{ place: Place | null }>("load place", await this.from("profiles").select("place")
      .eq("id", this.context.userId).maybeSingle());
    return profile?.place ?? null;
  }

  async savePlace(place: Place | null): Promise<void> {
    const rows = read<unknown[]>("save place", await this.from("profiles").update({ place })
      .eq("id", this.context.userId).select("id"));
    if (!rows?.length) throw failed("save place", { code: "no_profile" });
  }

  async save(id: string, name: string | null | undefined): Promise<void> {
    // Two steps, so saving again keeps the time of the first save.
    check("save outfit", await this.from("outfits").update({ saved_at: new Date().toISOString() })
      .eq("user_id", this.context.userId).eq("id", id).is("saved_at", null));
    if (name !== undefined) {
      check("name outfit", await this.from("outfits").update({ name }).eq("user_id", this.context.userId).eq("id", id));
    }
  }

  async unsave(id: string): Promise<void> {
    check("unsave outfit", await this.from("outfits").update({ saved_at: null })
      .eq("user_id", this.context.userId).eq("id", id));
  }

  async addWear(id: string, day: string): Promise<void> {
    const { error } = await this.from("outfit_wears").insert({ outfit_id: id, user_id: this.context.userId, day });
    if (error?.code === FOREIGN_KEY_VIOLATION) throw notFound("outfit");
    if (error && error.code !== UNIQUE_VIOLATION) throw failed("add wear", error);
  }

  async removeWear(id: string, day: string): Promise<void> {
    check("remove wear", await this.from("outfit_wears").delete()
      .eq("user_id", this.context.userId).eq("outfit_id", id).eq("day", day));
  }

  async addFeedback(id: string, type: FeedbackType, itemId: string | null, day: string): Promise<string> {
    const { data, error } = await this.from("outfit_feedback")
      .insert({ user_id: this.context.userId, outfit_id: id, type, item_id: itemId, day }).select("id").single();
    if (!error) return data.id;
    if (error.code === FOREIGN_KEY_VIOLATION) throw notFound();
    if (error.code !== UNIQUE_VIOLATION) throw failed("add feedback", error);
    // Said before on the same day: that one counts.
    const query = this.from("outfit_feedback").select("id")
      .eq("user_id", this.context.userId).eq("outfit_id", id).eq("type", type).eq("day", day);
    const earlier = read<{ id: string }>("load feedback",
      await (itemId ? query.eq("item_id", itemId) : query.is("item_id", null)).maybeSingle());
    if (!earlier) throw failed("add feedback", error);
    return earlier.id;
  }

  async removeFeedback(id: string): Promise<void> {
    const rows = read<unknown[]>("remove feedback", await this.from("outfit_feedback").delete()
      .eq("user_id", this.context.userId).eq("id", id).select("id"));
    if (!rows?.length) throw notFound("feedback");
  }

  async clearFeedback(): Promise<void> {
    check("clear feedback", await this.from("outfit_feedback").delete().eq("user_id", this.context.userId));
  }

  async hasConsent(): Promise<boolean> {
    const profile = read<{ ai_consent_at: string | null }>("load consent", await this.from("profiles")
      .select("ai_consent_at").eq("id", this.context.userId).maybeSingle());
    return Boolean(profile?.ai_consent_at);
  }

  async useQuota(limit: number): Promise<boolean> {
    return read<boolean>("quota", await this.context.supabase.rpc("consume_ai_quota", { p_limit: limit })) === true;
  }

  async loadPlanWeather(outfitId: string): Promise<WeatherSummary | null> {
    const plan = read<{ weather: WeatherSummary | null }>("load weather", await this.from("daily_plans").select("weather")
      .eq("user_id", this.context.userId).contains("outfit_ids", [outfitId])
      .order("day", { ascending: false }).limit(1).maybeSingle());
    return plan?.weather ?? null;
  }

  async saveWording(id: string, previous: string, wording: string): Promise<void> {
    const { error } = await this.from("outfits").update({ explanation: wording, explanation_ai: true })
      .eq("user_id", this.context.userId).eq("id", id).eq("explanation_ai", false).eq("explanation", previous);
    if (error) logFailure("save wording", error);
  }

  private async readAll<T>(step: string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string } | null }>) {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const found = read<T[]>(step, await page(from, from + PAGE_SIZE - 1) as Answer<T[]>) ?? [];
      rows.push(...found);
      if (found.length < PAGE_SIZE) return rows;
    }
  }
}

function read<T>(step: string, { data, error }: Answer<T>): T | null {
  if (error) throw failed(step, error);
  return data;
}

function check(step: string, { error }: { error: { code?: string } | null }): void {
  if (error) throw failed(step, error);
}

import type { Garment, GarmentRow } from "@/lib/domain/garment";
import {
  outfitKey, SLOTS, type FeedbackSignal, type FeedbackType, type Outfit, type Place, type Slot, type StylistItem, type Wear,
  type WeatherSummary,
} from "@/lib/domain/outfit";
import { garmentRow } from "@/lib/garments/fake-supabase";
import type { OutfitRow, OutfitStore, PlanRow, PlanWrite } from "./store";

type StoredOutfit = Omit<OutfitRow, "outfit_items" | "outfit_wears"> & { slots: [Slot, string][] };

/** One user's outfits in memory. savePlan follows the database function; tests/db checks the real one. */
export class FakeStore implements OutfitStore {
  garments = new Map<string, GarmentRow>();
  outfits = new Map<string, StoredOutfit>();
  plans = new Map<string, PlanRow>();
  wears: { id: string; day: string }[] = [];
  feedback: { id: string; outfit: string; type: FeedbackType; item: string | null; day: string }[] = [];
  history: { wears: Wear[]; feedback: FeedbackSignal[] } = { wears: [], feedback: [] };
  place: Place | null = null;
  consent = true;
  quotaLeft = 10;
  saves = 0;
  /** Runs just before the next save, to act out a race. Used once. */
  beforeSave: (() => void | Promise<unknown>) | null = null;
  private counter = 0;

  addGarment(id: string, category: GarmentRow["category"], values: Partial<GarmentRow> = {}): string {
    this.garments.set(id, garmentRow({ id, category, name: id, processing_status: "ready", ...values }));
    return id;
  }

  async loadPlan(day: string) { return structuredClone(this.plans.get(day) ?? null); }

  async savePlan({ day, occasion, weather, outfits, expected, restart }: PlanWrite) {
    const hook = this.beforeSave;
    this.beforeSave = null;
    await hook?.();
    const before = this.plans.get(day);
    if ((before?.updated_at ?? null) !== expected) return null;
    const rows = outfits.map((entry) => {
      if ("id" in entry) return this.outfits.get(entry.id)!;
      const item_key = outfitKey(entry.items);
      const known = [...this.outfits.values()].find((row) => row.item_key === item_key && row.occasion === occasion);
      const row: StoredOutfit = {
        id: known?.id ?? `outfit-${++this.counter}`, item_key, occasion, reasons: entry.reasons, compromises: entry.compromises,
        explanation: entry.explanation, explanation_ai: false, name: known?.name ?? null, saved_at: known?.saved_at ?? null,
        created_at: "t0", slots: Object.entries(entry.items) as [Slot, string][],
      };
      this.outfits.set(row.id, row);
      return row;
    });
    const plan: PlanRow = {
      day, occasion, weather, outfit_ids: rows.map(({ id }) => id), updated_at: `t${++this.saves}`,
      shown_keys: [...new Set([...(restart ? [] : before?.shown_keys ?? []), ...rows.map(({ item_key }) => item_key)])],
    };
    this.plans.set(day, plan);
    return structuredClone(plan);
  }

  async loadOutfits(ids: string[]): Promise<OutfitRow[]> {
    return ids.flatMap((id) => {
      const row = this.outfits.get(id);
      if (!row) return [];
      const { slots, ...rest } = row;
      return [{
        ...rest,
        outfit_items: slots.flatMap(([slot, item]) => {
          const garment = this.garments.get(item);
          return garment ? [{ slot, wardrobe_items: garment }] : [];
        }),
        outfit_wears: this.wears.filter((wear) => wear.id === id).map(({ day }) => ({ day })),
      }];
    });
  }

  async listOutfits(view: "saved" | "worn") {
    const rows = await this.loadOutfits([...this.outfits.keys()]);
    return rows.filter((row) => (view === "saved" ? row.saved_at !== null : row.outfit_wears.length > 0));
  }

  async loadStylistItems() { return [...this.garments.values()] as StylistItem[]; }
  async loadHistory() { return this.history; }
  async loadGarments(ids: string[]) { return ids.map((id) => this.garments.get(id) as unknown as Garment); }

  async present(rows: OutfitRow[]): Promise<Outfit[]> {
    return rows.map((row) => ({
      id: row.id, occasion: row.occasion, explanation: row.explanation, explanation_ai: row.explanation_ai,
      compromises: row.compromises, saved: row.saved_at !== null, name: row.name, created_at: row.created_at,
      worn_days: row.outfit_wears.map(({ day }) => day),
      items: SLOTS.flatMap((slot) => row.outfit_items.filter((item) => item.slot === slot)
        .map((item) => ({ slot, garment: item.wardrobe_items as unknown as Garment }))),
    }));
  }

  async loadPlace() { return this.place; }
  async savePlace(place: Place | null) { this.place = place; }

  async save(id: string, name: string | null | undefined) {
    const row = this.outfits.get(id)!;
    row.saved_at ??= `t${++this.saves}`;
    if (name !== undefined) row.name = name;
  }
  async unsave(id: string) { this.outfits.get(id)!.saved_at = null; }
  async addWear(id: string, day: string) {
    if (!this.wears.some((wear) => wear.id === id && wear.day === day)) this.wears.push({ id, day });
  }
  async removeWear(id: string, day: string) { this.wears = this.wears.filter((wear) => wear.id !== id || wear.day !== day); }
  async addFeedback(outfit: string, type: FeedbackType, item: string | null, day: string) {
    const id = `feedback-${this.feedback.length}`;
    this.feedback.push({ id, outfit, type, item, day });
    return id;
  }
  async removeFeedback(id: string) { this.feedback = this.feedback.filter((entry) => entry.id !== id); }
  async clearFeedback() { this.feedback = []; }

  async hasConsent() { return this.consent; }
  async useQuota() { return this.quotaLeft-- > 0; }
  async loadPlanWeather(id: string): Promise<WeatherSummary | null> {
    return [...this.plans.values()].find((plan) => plan.outfit_ids.includes(id))?.weather ?? null;
  }
  async saveWording(id: string, previous: string, wording: string) {
    const row = this.outfits.get(id)!;
    if (row.explanation === previous) Object.assign(row, { explanation: wording, explanation_ai: true });
  }
}

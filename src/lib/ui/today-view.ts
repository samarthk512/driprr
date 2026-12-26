import type { Garment } from "@/lib/domain/garment";
import type { Outfit, Slot, TodayPlan } from "@/lib/domain/outfit";
import { slotFor } from "@/lib/stylist";
import { countOf } from "./labels";
import { joinWords } from "./outfit-text";

export type TodayView =
  | { kind: "loading" }
  | { kind: "error"; error: unknown }
  | { kind: "empty" }
  | { kind: "missing"; help: MissingHelp }
  | { kind: "outfits"; outfits: Outfit[]; shown: Outfit; index: number; worn: Outfit | null };

/** What the home screen should show, from the plan and the wardrobe, which load separately. */
export function todayView({
  status,
  error,
  plan,
  shownId,
  wardrobe,
}: {
  status: "loading" | "ready" | "error";
  error: unknown;
  plan: TodayPlan | null;
  shownId: string | null;
  wardrobe: { status: "loading" | "ready" | "error"; garments: readonly Garment[] };
}): TodayView {
  if (plan && plan.outfits.length > 0) {
    const index = Math.max(0, plan.outfits.findIndex((outfit) => outfit.id === shownId));
    const worn = plan.outfits.find((outfit) => outfit.worn_days.includes(plan.day)) ?? null;
    return { kind: "outfits", outfits: plan.outfits, shown: plan.outfits[index]!, index, worn };
  }
  if (wardrobe.status === "ready" && wardrobe.garments.length === 0) return { kind: "empty" };
  if (status === "error") return { kind: "error", error };
  if (!plan || wardrobe.status === "loading") return { kind: "loading" };
  return { kind: "missing", help: missingHelp(plan.missing, wardrobe.garments) };
}

const ADD: Partial<Record<Slot, string>> = {
  base: "a T-shirt or shirt",
  bottom: "a pair of trousers",
  footwear: "a pair of shoes",
};
const KIND: Partial<Record<Slot, string>> = { base: "T-shirt or shirt", bottom: "trousers", footwear: "shoes" };

export interface MissingHelp {
  title: string;
  /** Likely causes, each a full sentence. */
  causes: string[];
  fix: "review" | "laundry" | "add";
}

const isUntagged = (garment: Garment) => garment.processing_status === "uploaded" || garment.processing_status === "processing";

/**
 * Says exactly which clothes an outfit still needs. When the wardrobe has them but they cannot be used yet, waiting for
 * review or in the laundry, that is the thing to fix, not another photo.
 */
export function missingHelp(missing: readonly Slot[], garments: readonly Garment[]): MissingHelp {
  const wanted = missing.filter((slot) => ADD[slot]);
  const fits = (garment: Garment) => {
    const slot = slotFor(garment);
    return slot !== null && wanted.includes(slot);
  };
  const kept = garments.filter((garment) => garment.availability !== "archived");
  const reviewing = kept.filter((garment) => garment.processing_status === "needs_review");
  // Without a category there is no telling what it is, so it may well be the missing piece.
  const toReview = reviewing.filter((garment) => fits(garment) || garment.category === null);
  const laundry = kept.filter((garment) => garment.processing_status === "ready" && garment.availability === "laundry" && fits(garment));
  const tagging = kept.filter(isUntagged);

  const kinds = joinWords(wanted.map((slot) => KIND[slot]!));
  const causes: string[] = [];
  if (toReview.length > 0) {
    causes.push(
      `${countOf(toReview.length, "item is", "items are")} waiting for your review. Outfits only use clothes you have checked.`,
    );
  }
  if (laundry.length > 0) causes.push(`${countOf(laundry.length, "item is", "items are")} marked as in the laundry.`);
  if (tagging.length > 0) causes.push(`${countOf(tagging.length, "photo is", "photos are")} still being tagged.`);

  const fix = toReview.length > 0 ? "review" : laundry.length > 0 ? "laundry" : "add";
  const title =
    wanted.length === 0
      ? "No outfit could be put together"
      : fix === "add"
        ? `Add ${joinWords(wanted.map((slot) => ADD[slot]!))} to get outfits`
        : `No ${kinds} ready to wear`;
  if (wanted.length === 0 && causes.length === 0) causes.push("Try another occasion, or add more clothes.");
  return { title, causes, fix };
}

import "server-only";
import type { feedbackRequestSchema, Outfit, Place } from "@/lib/domain/outfit";
import { ServiceError, notFound } from "@/lib/garments/errors";
import { roundPlace } from "@/lib/weather";
import type { z } from "zod";
import type { OutfitRow, OutfitStore } from "./store";

// Suggested, saved and worn are separate facts. Each of these changes one of them, and repeating it changes nothing.

export async function requireOutfit(store: OutfitStore, id: string): Promise<OutfitRow> {
  const [outfit] = await store.loadOutfits([id]);
  if (!outfit) throw notFound("outfit");
  return outfit;
}

async function changeOutfit(store: OutfitStore, id: string, change: () => Promise<void>): Promise<Outfit> {
  await requireOutfit(store, id);
  await change();
  return (await store.present([await requireOutfit(store, id)]))[0];
}

export const saveOutfit = (store: OutfitStore, id: string, name?: string | null) =>
  changeOutfit(store, id, () => store.save(id, name));

/** Keeps the name, so that saving again brings it back. */
export const unsaveOutfit = (store: OutfitStore, id: string) => changeOutfit(store, id, () => store.unsave(id));

export const markWorn = (store: OutfitStore, id: string, day: string) =>
  changeOutfit(store, id, () => store.addWear(id, day));

export const unmarkWorn = (store: OutfitStore, id: string, day: string) =>
  changeOutfit(store, id, () => store.removeWear(id, day));

export async function listOutfits(store: OutfitStore, view: "saved" | "worn"): Promise<Outfit[]> {
  // An outfit whose garments have all been deleted has nothing left to show.
  const rows = (await store.listOutfits(view)).filter((row) => row.outfit_items.length > 0);
  const latest = (row: OutfitRow) =>
    view === "saved" ? row.saved_at ?? "" : row.outfit_wears.reduce((last, { day }) => (day > last ? day : last), "");
  return store.present(rows.sort((a, b) => latest(b).localeCompare(latest(a))));
}

export async function giveFeedback(
  store: OutfitStore, id: string, { type, item_id, day }: z.infer<typeof feedbackRequestSchema>,
): Promise<string> {
  const outfit = await requireOutfit(store, id);
  if (item_id && !outfit.outfit_items.some((item) => item.wardrobe_items.id === item_id)) throw notFound();
  return store.addFeedback(id, type, item_id ?? null, day);
}

export async function setPlace(store: OutfitStore, place: Place | null): Promise<void> {
  if (place && !isTimeZone(place.timezone)) throw new ServiceError("invalid_input", "That place has no valid time zone.");
  await store.savePlace(place && roundPlace(place));
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: name });
    return name !== "";
  } catch {
    return false;
  }
}

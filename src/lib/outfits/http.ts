import "server-only";
import { daySchema } from "@/lib/domain/outfit";
import { ServiceError, notFound } from "@/lib/garments/errors";
import { withUser } from "@/lib/garments/http";
import { isUuid } from "@/lib/garments/service";
import type { z } from "zod";
import { SupabaseOutfitStore, type OutfitStore } from "./store";

const DAY_MS = 86_400_000;

/** Runs a handler with the signed-in user's own outfits. */
export const withStore = (handler: (store: OutfitStore) => Promise<Response>) =>
  withUser((context) => handler(new SupabaseOutfitStore(context)));

/** The same, for routes about one outfit or piece of feedback. An id that cannot exist is simply not found. */
export async function withStoreAndId(
  params: Promise<{ id: string }>, what: string, handler: (store: OutfitStore, id: string) => Promise<Response>,
): Promise<Response> {
  const { id } = await params;
  return withStore((store) => {
    if (!isUuid(id)) throw notFound(what);
    return handler(store, id.toLowerCase());
  });
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const field = result.error.issues[0]?.path[0];
  throw new ServiceError("invalid_input", field ? `Please check this field: ${String(field)}.` : "The request was not valid.");
}

/** For taking back an old mistake: any real day will do. */
export const anyDay = (value: unknown): string => parse(daySchema, value);

/** The user's local day can be one off from the UTC day, but not more. */
export function checkDay(value: unknown, now = Date.now()): string {
  const day = daySchema.safeParse(value);
  const today = Date.parse(new Date(now).toISOString().slice(0, 10));
  if (!day.success || Math.abs(Date.parse(day.data) - today) > DAY_MS) {
    throw new ServiceError("invalid_input", "The day must be today. Please check the date on your device.");
  }
  return day.data;
}

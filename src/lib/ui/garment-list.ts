import { TAGGING_VERSION, type Garment } from "@/lib/domain/garment";

const RENEW_BEFORE_MS = 5 * 60_000;

function expiresAt(signedUrl: string): number | null {
  try {
    const payload = new URL(signedUrl).searchParams.get("token")?.split(".")[1];
    if (!payload) return null;
    const { exp } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Every API answer signs image URLs afresh, and a new URL makes the browser download the photo again.
 * Keeps the one already on screen while it points at the same file and has time left.
 */
export function keepUrl(current: string | null, next: string | null, now: number): string | null {
  if (!current || !next || current === next) return next;
  const expiry = expiresAt(current);
  if (expiry === null || expiry - now < RENEW_BEFORE_MS) return next;
  return current.split("?")[0] === next.split("?")[0] ? current : next;
}

function mergeOne(current: Garment | undefined, next: Garment, now: number): Garment {
  if (!current) return next;
  return {
    ...next,
    original_url: keepUrl(current.original_url, next.original_url, now),
    cutout_url: keepUrl(current.cutout_url, next.cutout_url, now),
    front_url: keepUrl(current.front_url, next.front_url, now),
    back_url: keepUrl(current.back_url, next.back_url, now),
  };
}

export function replaceAll(current: readonly Garment[], next: readonly Garment[], now: number): readonly Garment[] {
  const byId = new Map(current.map((garment) => [garment.id, garment]));
  return next.map((garment) => mergeOne(byId.get(garment.id), garment, now));
}

export function upsert(current: readonly Garment[], next: Garment, now: number): readonly Garment[] {
  const existing = current.find((garment) => garment.id === next.id);
  if (!existing) return [next, ...current];
  // Answers can overtake each other: a cutout upload must not undo a tag result that landed first.
  if (Date.parse(next.updated_at) < Date.parse(existing.updated_at)) return current;
  return current.map((garment) => (garment.id === next.id ? mergeOne(garment, next, now) : garment));
}

/**
 * Photos whose tagging never finished, for example because the page was closed. One still marked `processing`
 * counts too: the queue asks the server, which refuses while the first attempt is alive, and then follows it.
 */
export function isWaitingForTags(garment: Garment): boolean {
  return garment.processing_status === "uploaded" || garment.processing_status === "processing";
}

/** Tagged before the app could recognise products. These get a second look on their own. */
export function deservesSecondLook(garment: Garment): boolean {
  return (garment.processing_status === "ready" || garment.processing_status === "needs_review")
    && garment.ai_result !== null && (garment.ai_result.version ?? 1) < TAGGING_VERSION;
}

/** Oldest first, so photos tagged while the user is reviewing join the end of the line. */
export function toReview(garments: readonly Garment[]): Garment[] {
  return garments
    .filter((garment) => garment.processing_status === "needs_review")
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

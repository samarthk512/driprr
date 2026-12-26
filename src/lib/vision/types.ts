import type { AiResult } from "@/lib/domain/garment";

export interface VisionProvider {
  /** Describes the garment in the photo. Rejects with one of the Vision errors below. */
  tagGarment(image: Uint8Array, mime: string): Promise<AiResult>;
}

/** The provider's own rate limit. Trying again after the delay should work. */
export class VisionRateLimited extends Error {
  override name = "VisionRateLimited";
  constructor(readonly retryAfterSeconds: number) {
    super(`Vision provider rate limit, retry after ${retryAfterSeconds}s`);
  }
}

/** The provider is overloaded, unreachable, too slow or not configured. */
export class VisionUnavailable extends Error {
  override name = "VisionUnavailable";
}

/** The provider answered, but not with something usable. */
export class VisionBadResponse extends Error {
  override name = "VisionBadResponse";
}

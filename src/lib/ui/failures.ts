import type { ApiErrorCode } from "@/lib/domain/garment";

/** Everything that can go wrong from the browser's point of view. */
export type FailureCode = ApiErrorCode | "network" | "timeout" | "unreadable_photo";

export class Failure extends Error {
  readonly code: FailureCode;
  readonly retryAfterSeconds?: number;

  constructor(code: FailureCode, message: string = code, retryAfterSeconds?: number) {
    super(message);
    this.name = "Failure";
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function toFailure(error: unknown): Failure {
  if (error instanceof Failure) return error;
  return new Failure("internal", error instanceof Error ? error.message : "unknown");
}

/** Says what happened and what to do next. */
export const FAILURE_COPY: Record<FailureCode, string> = {
  unauthenticated: "You have been signed out. Sign in again to carry on.",
  not_found: "This item is no longer in your wardrobe.",
  invalid_input: "That was not accepted. Check the details and try again.",
  unsupported_image: "This file type is not supported. Use a JPEG, PNG or WebP photo.",
  too_large: "This photo is too large. Take a smaller one and try again.",
  consent_required: "Agree to how photos are used before adding any.",
  already_processing: "This photo is already being tagged. Give it a minute.",
  quota_exceeded: "You have reached today's tagging limit. Try again tomorrow.",
  rate_limited: "The tagging service is busy. Try again in a minute.",
  ai_unavailable: "The tagging service is not responding. Try again in a few minutes.",
  internal: "Something went wrong at our end. Try again.",
  network: "No connection. Check your signal and try again.",
  timeout: "That took too long. Check your signal and try again.",
  unreadable_photo: "This photo could not be opened. Save it as a JPEG and add it again.",
};

export function failureCopy(error: unknown): string {
  const failure = toFailure(error);
  // The image module already explains, in words meant for the user, why a file would not open.
  if (failure.code === "unreadable_photo" && failure.message !== failure.code) return failure.message;
  return FAILURE_COPY[failure.code];
}

import type { ApiError, ApiErrorCode } from "@/lib/domain/garment";

export const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  unauthenticated: 401,
  not_found: 404,
  invalid_input: 400,
  unsupported_image: 415,
  too_large: 413,
  consent_required: 403,
  already_processing: 409,
  quota_exceeded: 429,
  rate_limited: 429,
  ai_unavailable: 503,
  internal: 500,
};

/** Expected failure with a message that is safe to show to the user. */
export class ServiceError extends Error {
  override name = "ServiceError";
  constructor(readonly code: ApiErrorCode, message: string, readonly retryAfterSeconds?: number) {
    super(message);
  }

  toApiError(): ApiError {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.retryAfterSeconds !== undefined && { retry_after_seconds: this.retryAfterSeconds }),
      },
    };
  }
}

export const notFound = (what = "item") => new ServiceError("not_found", `We couldn't find that ${what}.`);
export const internalError = () => new ServiceError("internal", "Something went wrong. Please try again.");

/** Logs which step failed. Never the message: database and storage errors can quote user data. */
export function logFailure(step: string, error: unknown): void {
  const details = error as { name?: unknown; code?: unknown; status?: unknown } | null;
  console.error(`[api] ${step} failed`, {
    name: details?.name, code: details?.code, status: details?.status,
  });
}

import "server-only";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { ServiceError, STATUS_BY_CODE, internalError, logFailure } from "./errors";
import { MAX_FILE_BYTES } from "./image";
import type { Context } from "./service";

const NO_STORE = { "Cache-Control": "private, no-store" };
/** Room for the multipart boundaries and the other field. */
const MULTIPART_OVERHEAD = 16 * 1024;
const MAX_JSON_BYTES = 32 * 1024;

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
export const noContent = () => new Response(null, { status: 204, headers: NO_STORE });

/** Runs a handler as the signed-in user and turns every failure into an ApiError. */
export async function withUser(handler: (context: Context) => Promise<Response>): Promise<Response> {
  const supabase = await createClient();
  try {
    const user = await getSessionUser(supabase);
    if (!user) throw new ServiceError("unauthenticated", "Please sign in.");
    return await handler({ supabase, userId: user.id });
  } catch (error) {
    return errorResponse(error);
  }
}

export function errorResponse(error: unknown): Response {
  if (!(error instanceof ServiceError)) logFailure("request", error);
  const known = error instanceof ServiceError ? error : internalError();
  const response = json(known.toApiError(), STATUS_BY_CODE[known.code]);
  if (known.retryAfterSeconds !== undefined) response.headers.set("Retry-After", String(known.retryAfterSeconds));
  return response;
}

/** Reads the body but gives up as soon as it passes the limit, whatever Content-Length claims. */
async function readBody(request: Request, limit: number, message: string): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new ServiceError("too_large", message);
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** `whenEmpty` is the answer for a request without a body, on routes where the body is optional. */
export async function readJson(request: Request, whenEmpty?: unknown): Promise<unknown> {
  const body = await readBody(request, MAX_JSON_BYTES, "That request is too large.");
  if (body.byteLength === 0 && whenEmpty !== undefined) return whenEmpty;
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new ServiceError("invalid_input", "The request was not valid JSON.");
  }
}

export async function readUpload(request: Request): Promise<{ form: FormData; file: Uint8Array }> {
  const body = await readBody(request, MAX_FILE_BYTES + MULTIPART_OVERHEAD, "That upload is too large. The limit is 5 MB.");
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    throw new ServiceError("invalid_input", "The upload could not be read.");
  }
  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) throw new ServiceError("invalid_input", "Please attach a photo.");
  if (file.size > MAX_FILE_BYTES) throw new ServiceError("too_large", "That photo is too large. The limit is 5 MB.");
  return { form, file: new Uint8Array(await file.arrayBuffer()) };
}

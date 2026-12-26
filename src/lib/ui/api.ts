import { API_ERROR_CODES, type ApiError, type ApiErrorCode, type Garment, type GarmentPatch } from "@/lib/domain/garment";
import { Failure } from "./failures";

const QUICK = 30_000;
const SLOW = 120_000;

function codeFromStatus(status: number): ApiErrorCode {
  if (status === 401) return "unauthenticated";
  if (status === 404) return "not_found";
  if (status === 413) return "too_large";
  return status >= 400 && status < 500 ? "invalid_input" : "internal";
}

async function readFailure(response: Response): Promise<Failure> {
  try {
    const { error } = (await response.json()) as ApiError;
    if (API_ERROR_CODES.includes(error.code)) return new Failure(error.code, error.message, error.retry_after_seconds);
  } catch {
    // Not our JSON, for example a proxy's own error page. The status has to do.
  }
  return new Failure(codeFromStatus(response.status), `HTTP ${response.status}`);
}

async function request(path: string, init: RequestInit = {}, timeout = QUICK): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    throw new Failure(error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "network");
  }
  if (!response.ok) throw await readFailure(response);
  // An expired session can end in a redirect to the sign-in page, which fetch follows.
  if (response.redirected && new URL(response.url).pathname.startsWith("/sign-in")) throw new Failure("unauthenticated");
  return response;
}

async function garmentFrom(response: Response): Promise<Garment> {
  return ((await response.json()) as { garment: Garment }).garment;
}

const itemPath = (id: string, rest = "") => `/api/garments/${encodeURIComponent(id)}${rest}`;

export const api = {
  async listGarments(): Promise<Garment[]> {
    const response = await request("/api/garments", { cache: "no-store" });
    return ((await response.json()) as { garments: Garment[] }).garments;
  },
  async getGarment(id: string): Promise<Garment> {
    return garmentFrom(await request(itemPath(id), { cache: "no-store" }));
  },
  async uploadPhoto(photo: Blob, clientUploadId: string): Promise<Garment> {
    const body = new FormData();
    body.set("file", photo, "photo.jpg");
    body.set("client_upload_id", clientUploadId);
    return garmentFrom(await request("/api/garments", { method: "POST", body }, SLOW));
  },
  async tagGarment(id: string): Promise<Garment> {
    return garmentFrom(await request(itemPath(id, "/tag"), { method: "POST" }, SLOW));
  },
  async putCutout(id: string, cutout: Blob): Promise<Garment> {
    const body = new FormData();
    body.set("file", cutout, "cutout.webp");
    return garmentFrom(await request(itemPath(id, "/cutout"), { method: "PUT", body }, SLOW));
  },
  async updateGarment(id: string, patch: GarmentPatch): Promise<Garment> {
    return garmentFrom(
      await request(itemPath(id), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      }),
    );
  },
  async deleteGarment(id: string): Promise<void> {
    await request(itemPath(id), { method: "DELETE" });
  },
  async giveConsent(): Promise<void> {
    await request("/api/consent", { method: "POST" });
  },
};

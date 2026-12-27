import { API_ERROR_CODES, type ApiError, type ApiErrorCode, type Garment, type GarmentPatch, type Side } from "@/lib/domain/garment";
import type { Compromise, FeedbackType, Outfit, Place, Slot, TodayPlan } from "@/lib/domain/outfit";
import type { GarmentModel } from "@/lib/domain/model";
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

const sendJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

async function outfitFrom(response: Response): Promise<Outfit> {
  return ((await response.json()) as { outfit: Outfit }).outfit;
}

const outfitPath = (id: string, rest = "") => `/api/outfits/${encodeURIComponent(id)}${rest}`;
const itemPath = (id: string, rest = "") => `/api/garments/${encodeURIComponent(id)}${rest}`;

export type OutfitView = "saved" | "worn";

export interface TodayQuery {
  day: string;
  hour: number;
  occasion?: Outfit["occasion"];
  another?: true;
}

export interface SwapChoice {
  garment: Garment;
  compromises: Compromise[];
}

export interface SwapChoices {
  options: SwapChoice[];
  removable: boolean;
}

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
  async putView(id: string, side: Side, picture: Blob): Promise<Garment> {
    const body = new FormData();
    body.set("file", picture, `${side}.webp`);
    return garmentFrom(await request(itemPath(id, `/view/${side}`), { method: "PUT", body }, SLOW));
  },
  async deleteView(id: string, side: Side): Promise<Garment> {
    return garmentFrom(await request(itemPath(id, `/view/${side}`), { method: "DELETE" }));
  },
  async updateGarment(id: string, patch: GarmentPatch): Promise<Garment> {
    return garmentFrom(await request(itemPath(id), sendJson("PATCH", patch)));
  },
  async deleteGarment(id: string): Promise<void> {
    await request(itemPath(id), { method: "DELETE" });
  },
  async getModel(id: string): Promise<GarmentModel> {
    return ((await (await request(itemPath(id, "/model"), { cache: "no-store" }, SLOW)).json()) as { model: GarmentModel }).model;
  },
  async makeModel(id: string): Promise<GarmentModel> {
    return ((await (await request(itemPath(id, "/model"), { method: "POST" }, SLOW)).json()) as { model: GarmentModel }).model;
  },
  async giveConsent(): Promise<void> {
    await request("/api/consent", { method: "POST" });
  },

  async getToday(query: TodayQuery): Promise<TodayPlan> {
    return (await (await request("/api/today", sendJson("POST", query))).json()) as TodayPlan;
  },
  async swapPiece(body: { day: string; outfit_id: string; slot: Slot; item_id: string | null }): Promise<TodayPlan> {
    return (await (await request("/api/today/swap", sendJson("POST", body))).json()) as TodayPlan;
  },
  async listSwaps(id: string, slot: Slot, day: string): Promise<SwapChoices> {
    const response = await request(outfitPath(id, `/swaps?slot=${slot}&day=${day}`), { cache: "no-store" });
    return (await response.json()) as SwapChoices;
  },
  async listOutfits(view: OutfitView): Promise<Outfit[]> {
    const response = await request(`/api/outfits?view=${view}`, { cache: "no-store" });
    return ((await response.json()) as { outfits: Outfit[] }).outfits;
  },
  /** `name` null removes the name, leaving it out keeps the one there is. */
  async saveOutfit(id: string, name?: string | null): Promise<Outfit> {
    return outfitFrom(await request(outfitPath(id, "/saved"), sendJson("PUT", name === undefined ? {} : { name })));
  },
  async unsaveOutfit(id: string): Promise<Outfit> {
    return outfitFrom(await request(outfitPath(id, "/saved"), { method: "DELETE" }));
  },
  async wearOutfit(id: string, day: string): Promise<Outfit> {
    return outfitFrom(await request(outfitPath(id, "/worn"), sendJson("PUT", { day })));
  },
  async unwearOutfit(id: string, day: string): Promise<Outfit> {
    return outfitFrom(await request(outfitPath(id, `/worn?day=${day}`), { method: "DELETE" }));
  },
  async explainOutfit(id: string): Promise<Outfit> {
    return outfitFrom(await request(outfitPath(id, "/explain"), { method: "POST" }));
  },
  async sendFeedback(id: string, body: { type: FeedbackType; item_id?: string; day: string }): Promise<string> {
    const response = await request(outfitPath(id, "/feedback"), sendJson("POST", body));
    return ((await response.json()) as { feedback_id: string }).feedback_id;
  },
  async takeBackFeedback(id: string): Promise<void> {
    await request(`/api/feedback/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async forgetFeedback(): Promise<void> {
    await request("/api/feedback", { method: "DELETE" });
  },
  async searchPlaces(query: string): Promise<Place[]> {
    const response = await request(`/api/places?q=${encodeURIComponent(query)}`);
    return ((await response.json()) as { places: Place[] }).places;
  },
  async getPlace(): Promise<Place | null> {
    const response = await request("/api/place", { cache: "no-store" });
    return ((await response.json()) as { place: Place | null }).place;
  },
  async setPlace(place: Place): Promise<void> {
    await request("/api/place", sendJson("PUT", place));
  },
  async removePlace(): Promise<void> {
    await request("/api/place", { method: "DELETE" });
  },
};

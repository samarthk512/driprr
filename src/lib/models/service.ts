import "server-only";
import type { GarmentModel } from "@/lib/domain/model";
import { ServiceError, logFailure } from "@/lib/garments/errors";
import { failed, getGarmentRow, type Context } from "@/lib/garments/service";
import { MODELS_BUCKET, modelPath } from "./files";
import { MakerRefused, type ModelMaker } from "./types";

const SIGNED_URL_SECONDS = 60 * 60;
/** Long enough for the maker's queue. */
const PHOTO_URL_SECONDS = 60 * 60;
/** An attempt without a request id is one that broke off while being sent. */
const SENDING_MS = 2 * 60_000;
/** The maker forgets results after an hour. */
const GIVE_UP_MS = 90 * 60_000;

interface ModelRow {
  id: string;
  item_id: string | null;
  status: "making" | "ready" | "failed";
  request_id: string | null;
  created_at: string;
}

const OFF: GarmentModel = { state: "off", url: null };
const bare = (state: "none" | "making" | "failed"): GarmentModel => ({ state, url: null });

/** Where the model stands. Also moves a running one on, so it gets finished even if the first request died. */
export async function getModel(context: Context, itemId: string, maker: ModelMaker | null): Promise<GarmentModel> {
  const garment = await getGarmentRow(context, itemId);
  const row = await latest(context, itemId);
  // A finished model stays visible even if the paid service is switched off again.
  if (row?.status === "ready") return ready(context, itemId);
  if (!maker || garment.category !== "footwear") return OFF;
  if (!row) return bare("none");
  return row.status === "making" ? moveOn(context, row, itemId, maker) : bare("failed");
}

/** Spends one attempt. The caller should then call `finishModel`, or poll `getModel`. */
export async function startModel(context: Context, itemId: string, maker: ModelMaker | null, limit: number): Promise<GarmentModel> {
  const { supabase } = context;
  const garment = await getGarmentRow(context, itemId);
  if (!maker || garment.category !== "footwear") throw new ServiceError("invalid_input", "3D is only available for shoes.");

  // Before the claim: if this fails, nothing was spent.
  const { data: photo, error: signError } = await supabase.storage.from("wardrobe")
    .createSignedUrl(garment.original_path, PHOTO_URL_SECONDS);
  if (signError) throw failed("sign photo for 3D", signError);

  const { data, error } = await supabase.rpc("start_garment_model", { p_item: itemId, p_limit: limit });
  if (error) throw failed("start 3D", error);
  const claimed = (data as ModelRow[])[0];
  if (!claimed) {
    const row = await latest(context, itemId);
    if (row?.status === "ready") return ready(context, itemId);
    if (row?.status === "making") return bare("making");
    throw new ServiceError("quota_exceeded", "All 3D models of this trial have been used.");
  }

  let requestId: string;
  try {
    requestId = await maker.submit(photo.signedUrl);
  } catch (problem) {
    if (problem instanceof MakerRefused) {
      console.error(`[api] ${problem.message}`);
      const { error: cancelError } = await supabase.rpc("cancel_garment_model", { p_id: claimed.id });
      if (cancelError) logFailure("give 3D attempt back", cancelError);
    } else {
      logFailure("send to 3D service", problem);
      await record(context, claimed.id, "failed");
    }
    throw new ServiceError("ai_unavailable", "The 3D service did not accept this photo.");
  }
  // Without this id a paid model could not be fetched, so one failure is not the end.
  await record(context, claimed.id, "making", requestId).catch(() => record(context, claimed.id, "making", requestId));
  return bare("making");
}

/** Waits for the model on the server, so that it is saved even when the app is closed meanwhile. */
export async function finishModel(
  context: Context, itemId: string, maker: ModelMaker, { forMs, everyMs }: { forMs: number; everyMs: number },
): Promise<void> {
  for (const end = Date.now() + forMs; Date.now() < end;) {
    await new Promise((resolve) => setTimeout(resolve, everyMs));
    try {
      if ((await getModel(context, itemId, maker)).state !== "making") return;
    } catch (error) {
      if (error instanceof ServiceError && error.code === "not_found") return; // deleted meanwhile
      logFailure("wait for 3D", error);
    }
  }
}

async function moveOn(context: Context, row: ModelRow, itemId: string, maker: ModelMaker): Promise<GarmentModel> {
  const age = Date.now() - Date.parse(row.created_at);
  if (!row.request_id) {
    if (age < SENDING_MS) return bare("making");
    await record(context, row.id, "failed");
    return bare("failed");
  }

  let progress;
  try {
    progress = await maker.check(row.request_id);
  } catch (problem) {
    console.error(`[api] 3D check: ${problem instanceof Error ? problem.message : "unknown"}`);
    if (age < GIVE_UP_MS) return bare("making");
    progress = { state: "failed" as const };
  }
  if (progress.state === "making") return bare("making");
  if (progress.state === "failed") {
    await record(context, row.id, "failed");
    return bare("failed");
  }

  const files = context.supabase.storage.from(MODELS_BUCKET);
  const path = modelPath(context.userId, itemId);
  const { error } = await files.upload(path, progress.file, { contentType: "model/gltf-binary", upsert: true });
  if (error) {
    // Paid for and still at the maker's, so the next check tries again.
    logFailure("store 3D model", error);
    return bare("making");
  }
  const saved = await record(context, row.id, "ready");
  if (saved && saved.item_id === null) {
    // The garment was deleted while its model was being made.
    await files.remove([path]);
    return OFF;
  }
  return ready(context, itemId);
}

async function record({ supabase }: Context, id: string, status: ModelRow["status"], requestId?: string): Promise<ModelRow | null> {
  const { data, error } = await supabase.rpc("record_garment_model", { p_id: id, p_status: status, p_request_id: requestId ?? null });
  if (error) throw failed("record 3D", error);
  return (data as ModelRow[])[0] ?? null;
}

async function latest({ supabase, userId }: Context, itemId: string): Promise<ModelRow | null> {
  const { data, error } = await supabase.from("garment_models").select("id, item_id, status, request_id, created_at")
    .eq("user_id", userId).eq("item_id", itemId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw failed("load 3D", error);
  return data as ModelRow | null;
}

async function ready({ supabase, userId }: Context, itemId: string): Promise<GarmentModel> {
  const { data, error } = await supabase.storage.from(MODELS_BUCKET)
    .createSignedUrl(modelPath(userId, itemId), SIGNED_URL_SECONDS);
  if (error) throw failed("sign 3D", error);
  return { state: "ready", url: data.signedUrl };
}

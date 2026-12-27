import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SIDES, type AiResult, type Garment, type GarmentPatch, type GarmentRow, type Side } from "@/lib/domain/garment";
import { VisionRateLimited, VisionUnavailable, VisionBadResponse, type VisionProvider } from "@/lib/vision/types";
import { MODELS_BUCKET, modelPath } from "@/lib/models/files";
import { ServiceError, internalError, logFailure, notFound } from "./errors";
import { processCutout, processOriginal } from "./image";
import { buildPatchUpdate, buildTaggingUpdate, statusAfterFailure, type RowUpdate } from "./merge";

const TABLE = "wardrobe_items";
const BUCKET = "wardrobe";
const UNIQUE_VIOLATION = "23505";
/** Long enough to scroll a wardrobe with lazy images, short enough that a leaked link soon dies. */
const SIGNED_URL_SECONDS = 60 * 60;
/** PostgREST returns at most 1000 rows per request. */
const PAGE_SIZE = 1000;
const SIGN_BATCH = 500;
const WRITE_ATTEMPTS = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Everything runs as the signed-in user, so row level security applies to every call. */
export interface Context {
  supabase: SupabaseClient;
  userId: string;
}

// ---------------------------------------------------------------------------- reading

export async function listGarments({ supabase, userId }: Context): Promise<Garment[]> {
  const rows: GarmentRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.from(TABLE).select("*").eq("user_id", userId)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw failed("list", error);
    rows.push(...(data as GarmentRow[]));
    if (data.length < PAGE_SIZE) return toGarments(supabase, rows);
  }
}

export async function getGarment(context: Context, id: string): Promise<Garment> {
  return toGarment(context.supabase, await loadRow(context, id));
}

async function findRow({ supabase, userId }: Context, column: "id" | "client_upload_id", value: string) {
  const { data, error } = await supabase.from(TABLE).select("*").eq("user_id", userId).eq(column, value).maybeSingle();
  if (error) throw failed("load", error);
  return data as GarmentRow | null;
}

/** The bare row, for services that build on a garment. */
export const getGarmentRow = (context: Context, id: string): Promise<GarmentRow> => loadRow(context, id);

async function loadRow(context: Context, id: string): Promise<GarmentRow> {
  const row = isUuid(id) ? await findRow(context, "id", id) : null;
  if (!row) throw notFound();
  return row;
}

async function toGarment(supabase: SupabaseClient, row: GarmentRow): Promise<Garment> {
  return (await toGarments(supabase, [row]))[0];
}

/** Turns rows into what the API returns, signing all pictures in as few calls as possible. */
export async function toGarments(supabase: SupabaseClient, rows: GarmentRow[]): Promise<Garment[]> {
  const paths = rows.flatMap((row) => [row.original_path, row.cutout_path, row.front_path, row.back_path].filter((path) => path !== null));
  const urls = new Map<string, string>();
  for (let start = 0; start < paths.length; start += SIGN_BATCH) {
    const { data, error } = await supabase.storage.from(BUCKET)
      .createSignedUrls(paths.slice(start, start + SIGN_BATCH), SIGNED_URL_SECONDS);
    // A garment without its picture is still useful, so this is not fatal: the URL stays null.
    if (error) logFailure("sign urls", error);
    for (const item of data ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  const urlOf = (path: string | null) => (path ? urls.get(path) ?? null : null);
  return rows.map((row) => {
    const { user_id, processing_started_at, original_path, cutout_path, front_path, back_path, ...rest } = row;
    void [user_id, processing_started_at]; // internal, not part of Garment
    return {
      ...rest,
      original_url: urlOf(original_path),
      cutout_url: urlOf(cutout_path),
      front_url: urlOf(front_path),
      back_url: urlOf(back_path),
    };
  });
}

type RowKey = Pick<GarmentRow, "user_id" | "id">;
const originalPath = (row: RowKey) => `${row.user_id}/${row.id}/original.jpg`;
const cutoutPath = (row: RowKey) => `${row.user_id}/${row.id}/cutout.webp`;

// ---------------------------------------------------------------------------- consent

async function requireConsent({ supabase, userId }: Context): Promise<void> {
  const { data, error } = await supabase.from("profiles").select("ai_consent_at").eq("id", userId).maybeSingle();
  if (error) throw failed("load consent", error);
  if (!data?.ai_consent_at) {
    throw new ServiceError("consent_required", "Please agree to AI tagging before adding photos.");
  }
}

/** Repeating this keeps the time of the first consent. */
export async function giveConsent({ supabase, userId }: Context): Promise<void> {
  const { error } = await supabase.from("profiles")
    .update({ ai_consent_at: new Date().toISOString() }).eq("id", userId).is("ai_consent_at", null);
  if (error) throw failed("save consent", error);
  // Also catches a missing profile, where the update matches nothing and reports no error.
  const { data, error: checkError } = await supabase.from("profiles").select("ai_consent_at").eq("id", userId).maybeSingle();
  if (checkError || !data?.ai_consent_at) throw failed("save consent", checkError);
}

// ---------------------------------------------------------------------------- adding

/**
 * The item id is derived from the upload id. Repeats and parallel requests therefore write the same
 * file, so losing the race for the row, or crashing before it is written, leaves nothing to clean up.
 */
export function itemIdFor(userId: string, clientUploadId: string): string {
  const bytes = createHash("sha256").update(`${userId}:${clientUploadId.toLowerCase()}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80; // UUID version 8: custom content
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return bytes.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

export async function createGarment(
  context: Context, clientUploadId: string, file: Uint8Array,
): Promise<{ garment: Garment; created: boolean }> {
  const { supabase, userId } = context;
  await requireConsent(context);
  const earlier = await findRow(context, "client_upload_id", clientUploadId);
  if (earlier) return { garment: await toGarment(supabase, earlier), created: false };

  const jpeg = await processOriginal(file);
  const id = itemIdFor(userId, clientUploadId);
  const path = originalPath({ user_id: userId, id });
  const { error: uploadError } = await supabase.storage.from(BUCKET)
    .upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
  if (uploadError) throw failed("store photo", uploadError);

  const { data, error } = await supabase.from(TABLE)
    .insert({ id, user_id: userId, client_upload_id: clientUploadId, original_path: path }).select().single();
  if (!error) return { garment: await toGarment(supabase, data as GarmentRow), created: true };

  // Either a parallel repeat won, or the insert worked and only its answer was lost. Never delete the
  // photo without knowing that no row points at it. If this lookup fails, a retry reuses the file.
  const winner = await findRow(context, "client_upload_id", clientUploadId);
  if (winner) return { garment: await toGarment(supabase, winner), created: false };
  if (error.code !== UNIQUE_VIOLATION) await removeFiles(supabase, [path], "clean up photo");
  throw failed("add item", error);
}

// ---------------------------------------------------------------------------- changing

export async function patchGarment(context: Context, id: string, patch: GarmentPatch): Promise<Garment> {
  const row = await updateUnlessChanged(context, id, (current) => buildPatchUpdate(current, patch));
  return toGarment(context.supabase, row);
}

/**
 * Reads the row, works out the change and writes it only if nobody touched the row in between.
 * Otherwise it starts again from the new row, so an edit and a finishing AI run never undo each other.
 */
async function updateUnlessChanged(
  context: Context, id: string, change: (row: GarmentRow) => RowUpdate,
): Promise<GarmentRow> {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const row = await loadRow(context, id);
    const update = change(row);
    if (Object.keys(update).length === 0) return row;
    const { data, error } = await context.supabase.from(TABLE).update(update)
      .eq("id", id).eq("user_id", context.userId).eq("updated_at", row.updated_at).select().maybeSingle();
    if (error) throw failed("update item", error);
    if (data) return data as GarmentRow;
  }
  throw failed("update item", { code: "too_many_conflicts" });
}

export async function deleteGarment(context: Context, id: string): Promise<void> {
  const { supabase, userId } = context;
  const row = await loadRow(context, id);
  // Photos first: if this fails the item is still listed and can be deleted again.
  const paths = [originalPath(row), cutoutPath(row), ...[row.front_path, row.back_path].filter((path) => path !== null)];
  const removed = await Promise.all([
    removeFiles(supabase, paths, "delete photos"),
    removeFiles(supabase, [modelPath(userId, id)], "delete 3D model", MODELS_BUCKET),
  ]);
  if (removed.includes(false)) throw internalError();
  const { error } = await supabase.from(TABLE).delete().eq("id", id).eq("user_id", userId);
  if (error) throw failed("delete item", error);
  // A cutout saved between the two steps would be left behind without this.
  await removeFiles(supabase, paths, "delete photos again");
}

export async function saveCutout(context: Context, id: string, file: Uint8Array): Promise<Garment> {
  const { supabase, userId } = context;
  const path = cutoutPath(await loadRow(context, id));
  const webp = await processCutout(file);
  const { error: uploadError } = await supabase.storage.from(BUCKET)
    .upload(path, webp, { contentType: "image/webp", upsert: true });
  if (uploadError) throw failed("store cutout", uploadError);

  const { data, error } = await supabase.from(TABLE).update({ cutout_path: path })
    .eq("id", id).eq("user_id", userId).select().maybeSingle();
  if (data) return toGarment(supabase, data as GarmentRow);
  if (error) {
    // Keep the file if the row already points at it from an earlier cutout.
    const row = await findRow(context, "id", id);
    if (row && row.cutout_path === null) await removeFiles(supabase, [path], "clean up cutout");
    throw failed("save cutout", error);
  }
  // Deleted while the cutout was uploading.
  await removeFiles(supabase, [path], "clean up cutout");
  throw notFound();
}

/** Saves a picture for the 3D model. It gets a new file name, because the old address may still be in a browser's cache. */
export async function saveView(context: Context, id: string, side: string, file: Uint8Array): Promise<Garment> {
  const column = viewColumn(side);
  const before = await loadRow(context, id);
  const path = `${before.user_id}/${before.id}/${side}-${randomUUID().slice(0, 8)}.webp`;
  const webp = await processCutout(file);
  const { error } = await context.supabase.storage.from(BUCKET).upload(path, webp, { contentType: "image/webp" });
  if (error) throw failed("store 3D picture", error);
  try {
    return await setView(context, id, column, path);
  } catch (problem) {
    await removeFiles(context.supabase, [path], "clean up 3D picture");
    throw problem;
  }
}

export const removeView = async (context: Context, id: string, side: string): Promise<Garment> =>
  setView(context, id, viewColumn(side), null);

function viewColumn(side: string): "front_path" | "back_path" {
  if (!SIDES.includes(side as Side)) throw notFound();
  return side === "front" ? "front_path" : "back_path";
}

/** Points the row at the new picture, then drops the one that it really replaced. */
async function setView(context: Context, id: string, column: "front_path" | "back_path", path: string | null): Promise<Garment> {
  let old: string | null = null;
  const row = await updateUnlessChanged(context, id, (current) => {
    old = current[column];
    return old === path ? {} : { [column]: path };
  });
  if (old && old !== path) await removeFiles(context.supabase, [old], "delete old 3D picture");
  return toGarment(context.supabase, row);
}

async function removeFiles(supabase: SupabaseClient, paths: string[], step: string, bucket = BUCKET): Promise<boolean> {
  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) logFailure(step, error);
  return !error;
}

// ---------------------------------------------------------------------------- tagging

export interface TaggingOptions {
  /** Called late, so a configuration problem is handled like any other AI failure. */
  vision: () => VisionProvider;
  dailyLimit: number;
}

export async function tagGarment(context: Context, id: string, options: TaggingOptions): Promise<Garment> {
  const { supabase } = context;
  await requireConsent(context);
  const before = await loadRow(context, id);

  const { data, error } = await supabase.rpc("claim_garment_for_tagging", { p_id: id });
  if (error) throw failed("claim", error);
  const claimed = (data as GarmentRow[])[0];
  if (!claimed) {
    await loadRow(context, id); // 404 if it was deleted a moment ago
    throw alreadyProcessing();
  }

  let result: AiResult;
  try {
    result = await askVision(context, claimed, options);
  } catch (problem) {
    await release(context, claimed, before, problem);
    throw toServiceError(problem);
  }

  try {
    const row = await updateUnlessChanged(context, id, (current) => {
      if (!holdsClaim(current, claimed)) throw alreadyProcessing();
      return buildTaggingUpdate(current, result, before.processing_status === "ready");
    });
    return await toGarment(supabase, row);
  } catch (problem) {
    if (!(problem instanceof ServiceError && problem.code !== "internal")) {
      await release(context, claimed, before, problem);
    }
    throw toServiceError(problem);
  }
}

async function askVision({ supabase }: Context, row: GarmentRow, options: TaggingOptions): Promise<AiResult> {
  // Everything that can fail on our side comes before the quota, so it costs the user nothing.
  const vision = options.vision();
  const { data: photo, error: downloadError } = await supabase.storage.from(BUCKET).download(row.original_path);
  if (downloadError) throw failed("load photo", downloadError);
  const image = new Uint8Array(await photo.arrayBuffer());

  const { data: allowed, error } = await supabase.rpc("consume_ai_quota", { p_limit: options.dailyLimit });
  if (error) throw failed("quota", error);
  if (allowed !== true) {
    throw new ServiceError("quota_exceeded", "You've reached today's limit for AI tagging. Please try again tomorrow.");
  }
  return vision.tagGarment(image, "image/jpeg");
}

/** True while this run, and not a later one that took over a stale claim, owns the row. */
function holdsClaim(row: GarmentRow, claimed: GarmentRow): boolean {
  return row.processing_status === "processing" && row.processing_started_at === claimed.processing_started_at;
}

/** Takes the row out of `processing`. If even this fails, the claim goes stale after two minutes. */
async function release(context: Context, claimed: GarmentRow, before: GarmentRow, problem: unknown): Promise<void> {
  const failure = problem instanceof VisionRateLimited ? "rate_limited"
    : problem instanceof ServiceError && problem.code === "quota_exceeded" ? "quota_exceeded" : "ai_error";
  try {
    const { error } = await context.supabase.from(TABLE).update(statusAfterFailure(before, failure))
      .eq("id", claimed.id).eq("user_id", context.userId)
      .eq("processing_status", "processing").eq("processing_started_at", claimed.processing_started_at);
    if (error) logFailure("release claim", error);
  } catch (error) {
    logFailure("release claim", error);
  }
}

function toServiceError(problem: unknown): ServiceError {
  if (problem instanceof ServiceError) return problem;
  if (problem instanceof VisionRateLimited) {
    return new ServiceError("rate_limited", "The AI is busy. Please try again shortly.", problem.retryAfterSeconds);
  }
  if (problem instanceof VisionUnavailable || problem instanceof VisionBadResponse) {
    // These messages are written by us and hold no user data.
    console.error(`[api] ${problem.name}: ${problem.message}`);
    return new ServiceError("ai_unavailable", "The AI could not tag this photo right now. Please try again later.");
  }
  return failed("tag", problem);
}

const alreadyProcessing = () => new ServiceError("already_processing", "This photo is already being tagged.");

/** Logs the real problem and gives the user a neutral one. */
export function failed(step: string, error: unknown): ServiceError {
  logFailure(step, error);
  return internalError();
}

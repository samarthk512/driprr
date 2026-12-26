import {
  ATTRIBUTE_FIELDS, isValidSubcategory,
  type AiResult, type AttributeField, type GarmentAttributes, type GarmentPatch, type GarmentRow,
} from "@/lib/domain/garment";
import { ServiceError } from "./errors";

/** Columns the user's own client may update. updated_at is set by a trigger. */
export type RowUpdate = Partial<Omit<GarmentRow, "id" | "user_id" | "client_upload_id" | "created_at" | "updated_at">>;

/** The AI's values for every field the user has not confirmed, kept consistent with the ones they have. */
export function mergeAiAttributes(row: GarmentRow, ai: GarmentAttributes): Partial<GarmentAttributes> {
  const confirmed = new Set<AttributeField>(row.user_confirmed_fields);
  const update: Partial<GarmentAttributes> = Object.fromEntries(
    ATTRIBUTE_FIELDS.filter((field) => !confirmed.has(field)).map((field) => [field, ai[field]]),
  );

  // Category and subcategory depend on each other, and either one may be confirmed on its own.
  const category = confirmed.has("category") ? row.category : ai.category;
  const subcategory = confirmed.has("subcategory") ? row.subcategory : ai.subcategory;
  if (!isValidSubcategory(category, subcategory)) {
    if (confirmed.has("subcategory")) delete update.category;
    else update.subcategory = null;
  }
  return update;
}

/** Turns a validated PATCH body into a column update, or throws a ServiceError. */
export function buildPatchUpdate(row: GarmentRow, patch: GarmentPatch): RowUpdate {
  const { availability, notes, confirm, ...attributes } = patch;
  const edited = ATTRIBUTE_FIELDS.filter((field) => attributes[field] !== undefined);
  const confirmed = new Set<AttributeField>([...row.user_confirmed_fields, ...edited]);

  const update: RowUpdate = {};
  for (const field of edited) Object.assign(update, { [field]: attributes[field] });
  if (availability !== undefined) update.availability = availability;
  if (notes !== undefined) update.notes = notes;

  const category = attributes.category !== undefined ? attributes.category : row.category;
  const subcategory = attributes.subcategory !== undefined ? attributes.subcategory : row.subcategory;
  if (!isValidSubcategory(category, subcategory)) {
    if (attributes.subcategory !== undefined) {
      throw new ServiceError("invalid_input", "That type does not belong to the chosen category.");
    }
    // Only the category changed, so the old subcategory no longer means anything.
    update.subcategory = null;
    confirmed.delete("subcategory");
  }
  if (edited.length > 0) update.user_confirmed_fields = ATTRIBUTE_FIELDS.filter((field) => confirmed.has(field));

  if (confirm) {
    if (row.processing_status === "processing") {
      throw new ServiceError("already_processing", "This photo is still being tagged. Please wait a moment.");
    }
    if (row.processing_status === "uploaded") {
      throw new ServiceError("invalid_input", "This photo has not been tagged yet.");
    }
    const name = attributes.name !== undefined ? attributes.name : row.name;
    if (name === null || category === null) {
      throw new ServiceError("invalid_input", "Please add a name and a category first.");
    }
    update.processing_status = "ready";
    update.processing_error = null;
  }
  return update;
}

export type TaggingFailure = "quota_exceeded" | "rate_limited" | "ai_error";

/**
 * Where a row goes when tagging stops early. An item that already had tags keeps them and its status:
 * a passing AI problem must not take a finished garment out of the wardrobe.
 */
export function statusAfterFailure(
  before: Pick<GarmentRow, "processing_status" | "processing_error" | "ai_result">,
  failure: TaggingFailure,
): Pick<GarmentRow, "processing_status" | "processing_error"> {
  // "processing" here means an earlier run died and its claim went stale.
  const earlier = before.processing_status !== "processing"
    ? before.processing_status
    : before.ai_result?.is_garment ? "needs_review" : "uploaded";

  if (earlier === "ready" || earlier === "needs_review") return { processing_status: earlier, processing_error: null };
  if (failure === "quota_exceeded") {
    return { processing_status: earlier, processing_error: earlier === "failed" ? before.processing_error : null };
  }
  if (failure === "rate_limited") return { processing_status: "uploaded", processing_error: null };
  return { processing_status: "failed", processing_error: "We couldn't tag this photo. Please try again." };
}

/** The update that ends a successful AI call. */
export function buildTaggingUpdate(row: GarmentRow, result: AiResult): RowUpdate {
  if (!result.is_garment) {
    return {
      ai_result: result,
      processing_status: "failed",
      processing_error: "We couldn't find a garment in this photo. Try a clearer photo of one item.",
    };
  }
  return {
    ...mergeAiAttributes(row, result.attributes),
    ai_result: result,
    processing_status: "needs_review",
    processing_error: null,
  };
}

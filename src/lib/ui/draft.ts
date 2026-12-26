import {
  ATTRIBUTE_FIELDS,
  isValidSubcategory,
  LOW_CONFIDENCE,
  type AttributeField,
  type Garment,
  type GarmentAttributes,
  type GarmentPatch,
} from "@/lib/domain/garment";

export type Draft = GarmentAttributes;

export function draftFrom(garment: Garment): Draft {
  return Object.fromEntries(ATTRIBUTE_FIELDS.map((field) => [field, garment[field]])) as unknown as Draft;
}

export function setField<F extends AttributeField>(draft: Draft, field: F, value: Draft[F]): Draft {
  const next = { ...draft, [field]: value };
  // "jeans" cannot survive a move from bottom to top. Nothing else is guessed in its place.
  if (field === "category" && !isValidSubcategory(next.category, next.subcategory)) next.subcategory = null;
  return next;
}

const tidy = (value: string | null) => value?.trim() || null;

function normalised(draft: Draft): Draft {
  return {
    ...draft,
    name: tidy(draft.name),
    subcategory: tidy(draft.subcategory),
    material: tidy(draft.material),
    style_tags: [...new Set(draft.style_tags.map((tag) => tag.trim()).filter(Boolean))],
  };
}

function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value) => b.includes(value));
  return a === b;
}

/**
 * Only what the user changed. Every key sent is stored as confirmed by the user and is then
 * safe from later tagging, so sending an untouched field would be a false claim.
 */
export function changedFields(garment: Garment, draft: Draft): GarmentPatch {
  const next = normalised(draft);
  const changed = ATTRIBUTE_FIELDS.filter((field) => !same(garment[field], next[field]));
  return Object.fromEntries(changed.map((field) => [field, next[field]])) as GarmentPatch;
}

export function isChanged(garment: Garment, draft: Draft): boolean {
  return Object.keys(changedFields(garment, draft)).length > 0;
}

/** What still has to be filled in before a garment can be confirmed. */
export function missingRequired(draft: Draft): ("name" | "category")[] {
  const next = normalised(draft);
  return (["category", "name"] as const).filter((field) => next[field] === null);
}

const isEmpty = (value: unknown) => value === null || (Array.isArray(value) && value.length === 0);

/** A field the AI left empty or was unsure about, that the user has not dealt with yet. */
export function needsCheck(garment: Garment, draft: Draft, field: AttributeField): boolean {
  if (garment.user_confirmed_fields.includes(field)) return false;
  if (!same(garment[field], normalised(draft)[field])) return false;
  const confidence = garment.ai_result?.confidence[field];
  if (isEmpty(garment[field])) {
    // "No other colours" is a real answer when the AI was sure of it. A blank fabric or fit never is.
    return !(Array.isArray(garment[field]) && confidence !== undefined && confidence >= LOW_CONFIDENCE);
  }
  return confidence === undefined || confidence < LOW_CONFIDENCE;
}

/** Doubtful fields first, otherwise the usual order. Worked out from the saved item, so rows never jump mid-edit. */
export function reviewOrder(garment: Garment): AttributeField[] {
  const saved = draftFrom(garment);
  const doubtful = ATTRIBUTE_FIELDS.filter((field) => needsCheck(garment, saved, field));
  return [...doubtful, ...ATTRIBUTE_FIELDS.filter((field) => !doubtful.includes(field))];
}

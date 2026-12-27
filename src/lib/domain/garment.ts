import { z } from "zod";
import {
  AVAILABILITIES, CATEGORIES, COLOURS, FITS, FORMALITIES, PATTERNS,
  PROCESSING_STATUSES, SEASONS, SUBCATEGORIES, WARMTHS,
} from "./taxonomy";

/** Fields the AI may suggest and the user may edit. `null` always means "not known". */
export const ATTRIBUTE_FIELDS = [
  "name", "brand", "product", "colourway", "category", "subcategory", "main_colour", "secondary_colours", "pattern",
  "material", "fit", "style_tags", "seasons", "warmth", "formality",
] as const;
export type AttributeField = (typeof ATTRIBUTE_FIELDS)[number];

export const attributesSchema = z.object({
  name: z.string().trim().min(1).max(80).nullable(),
  /** Only when recognised. Plain clothes have none of the three. */
  brand: z.string().trim().min(1).max(40).nullable(),
  product: z.string().trim().min(1).max(60).nullable(),
  colourway: z.string().trim().min(1).max(60).nullable(),
  category: z.enum(CATEGORIES).nullable(),
  subcategory: z.string().trim().min(1).max(40).nullable(),
  main_colour: z.enum(COLOURS).nullable(),
  secondary_colours: z.array(z.enum(COLOURS)).max(5),
  pattern: z.enum(PATTERNS).nullable(),
  material: z.string().trim().min(1).max(40).nullable(),
  fit: z.enum(FITS).nullable(),
  style_tags: z.array(z.string().trim().min(1).max(30)).max(10),
  seasons: z.array(z.enum(SEASONS)).max(4),
  warmth: z.enum(WARMTHS).nullable(),
  formality: z.enum(FORMALITIES).nullable(),
});
export type GarmentAttributes = z.infer<typeof attributesSchema>;

export function isValidSubcategory(category: string | null, subcategory: string | null): boolean {
  if (subcategory === null) return true;
  if (category === null || !(category in SUBCATEGORIES)) return false;
  return (SUBCATEGORIES[category as keyof typeof SUBCATEGORIES] as readonly string[]).includes(subcategory);
}

/** Body of PATCH /api/garments/[id]. Every attribute key present is treated as user-confirmed. */
export const garmentPatchSchema = attributesSchema
  .partial()
  .extend({
    availability: z.enum(AVAILABILITIES).optional(),
    notes: z.string().max(1000).nullable().optional(),
    /** true finishes review: needs_review or failed becomes ready. Requires a name and category. */
    confirm: z.literal(true).optional(),
  })
  .strict();
export type GarmentPatch = z.infer<typeof garmentPatchSchema>;

/** Goes up when tagging learns something new. Garments tagged by an older version are looked at once more. */
export const TAGGING_VERSION = 2;

/** What the AI said, kept apart from the effective values and never overwritten by user edits. */
export const aiResultSchema = z.object({
  is_garment: z.boolean(),
  /** More than one garment visible: tags describe the most prominent one and the user is told. */
  multiple_garments: z.boolean(),
  attributes: attributesSchema,
  /** 0..1 per field. Missing means the AI gave no value. */
  confidence: z.partialRecord(z.enum(ATTRIBUTE_FIELDS), z.number().min(0).max(1)),
  model: z.string(),
  /** TAGGING_VERSION at the time. Missing means 1. */
  version: z.number().int().optional(),
  tagged_at: z.string(),
});
export type AiResult = z.infer<typeof aiResultSchema>;

/** Below this the UI marks a field "Please check". */
export const LOW_CONFIDENCE = 0.6;

/** Row of public.wardrobe_items. */
export interface GarmentRow extends GarmentAttributes {
  id: string;
  user_id: string;
  client_upload_id: string;
  availability: (typeof AVAILABILITIES)[number];
  notes: string | null;
  processing_status: (typeof PROCESSING_STATUSES)[number];
  processing_error: string | null;
  processing_started_at: string | null;
  original_path: string;
  cutout_path: string | null;
  /** Cut-out pictures that only the 3D model uses. */
  front_path: string | null;
  back_path: string | null;
  ai_result: AiResult | null;
  user_confirmed_fields: AttributeField[];
  created_at: string;
  updated_at: string;
}

/** The pictures for the 3D model. */
export const SIDES = ["front", "back"] as const;
export type Side = (typeof SIDES)[number];

/** What the API returns. Storage paths become short-lived signed URLs. */
export type Garment = Omit<GarmentRow, "user_id" | "original_path" | "cutout_path" | "front_path" | "back_path" | "processing_started_at"> & {
  original_url: string | null;
  cutout_url: string | null;
  front_url: string | null;
  back_url: string | null;
};

export const API_ERROR_CODES = [
  "unauthenticated", "not_found", "invalid_input", "unsupported_image", "too_large",
  "consent_required", "already_processing", "quota_exceeded", "rate_limited",
  "ai_unavailable", "internal",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
export interface ApiError {
  error: { code: ApiErrorCode; message: string; retry_after_seconds?: number };
}

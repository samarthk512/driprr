import { z } from "zod";
import {
  ATTRIBUTE_FIELDS, TAGGING_VERSION, aiResultSchema, isValidSubcategory,
  type AiResult, type AttributeField, type GarmentAttributes,
} from "@/lib/domain/garment";
import {
  CATEGORIES, COLOURS, FITS, FORMALITIES, PATTERNS, SEASONS, STYLE_TAGS, WARMTHS,
} from "@/lib/domain/taxonomy";
import { VisionBadResponse } from "./types";

/** Only the outline must be right. Each field is then repaired or dropped on its own. */
const outlineSchema = z.object({
  is_garment: z.boolean(),
  multiple_garments: z.boolean().catch(false),
  attributes: z.record(z.string(), z.unknown()).nullish(),
  confidence: z.record(z.string(), z.unknown()).catch({}),
});

const EMPTY: GarmentAttributes = {
  name: null, brand: null, product: null, colourway: null, category: null, subcategory: null, main_colour: null, secondary_colours: [], pattern: null,
  material: null, fit: null, style_tags: [], seasons: [], warmth: null, formality: null,
};

const SPELLINGS: Record<string, string> = { gray: "grey", multicolor: "multicolour", "multi-colour": "multicolour", fall: "autumn" };
const NO_VALUE = new Set(["", "null", "none", "n/a", "unknown", "unsure", "unclear", "unbranded", "generic", "no brand"]);
/** A wrong product is worse than none, so these need more certainty than a colour does. */
const SURE = { brand: 0.6, product: 0.7, colourway: 0.7 } as const;

/** Reads the model's answer. Unusable values become null and lose their confidence. */
export function parseAiResult(content: string, model: string, taggedAt: string): AiResult {
  let json: unknown;
  try {
    json = JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  } catch {
    throw new VisionBadResponse("The answer was not JSON");
  }
  const outline = outlineSchema.safeParse(json);
  if (!outline.success) throw new VisionBadResponse("The answer did not have the expected fields");
  const { is_garment, multiple_garments, attributes: raw, confidence } = outline.data;

  const base = { is_garment, model, version: TAGGING_VERSION, tagged_at: taggedAt };
  if (!is_garment) return { ...base, multiple_garments: false, attributes: EMPTY, confidence: {} };
  if (!raw) throw new VisionBadResponse("The answer had no attributes");

  const category = oneOf(CATEGORIES, raw.category);
  const subcategory = text(raw.subcategory, 40)?.toLowerCase() ?? null;
  const main_colour = oneOf(COLOURS, raw.main_colour);
  const identity = readIdentity(raw, confidence);
  const attributes: GarmentAttributes = {
    name: nameWith(identity, text(raw.name, 80)),
    ...identity,
    category,
    subcategory: isValidSubcategory(category, subcategory) ? subcategory : null,
    main_colour,
    secondary_colours: manyOf(COLOURS, raw.secondary_colours).filter((c) => c !== main_colour).slice(0, 5),
    pattern: oneOf(PATTERNS, raw.pattern),
    material: text(raw.material, 40)?.toLowerCase() ?? null,
    fit: oneOf(FITS, raw.fit),
    style_tags: manyOf(STYLE_TAGS, raw.style_tags),
    seasons: manyOf(SEASONS, raw.seasons),
    warmth: oneOf(WARMTHS, raw.warmth),
    formality: oneOf(FORMALITIES, raw.formality),
  };

  const result = aiResultSchema.safeParse({
    ...base, multiple_garments, attributes, confidence: readConfidence(confidence, attributes),
  });
  if (!result.success) throw new VisionBadResponse("The answer could not be repaired");
  return result.data;
}

function normalise(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const word = value.trim().toLowerCase();
  return SPELLINGS[word] ?? word;
}

function oneOf<const T extends string>(allowed: readonly T[], value: unknown): T | null {
  const word = normalise(value);
  return allowed.find((option) => option === word) ?? null;
}

function manyOf<const T extends string>(allowed: readonly T[], value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  const found = value.map((item) => oneOf(allowed, item)).filter((item) => item !== null);
  return [...new Set(found)];
}

function text(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  if (NO_VALUE.has(clean.toLowerCase())) return null;
  return clean.slice(0, maxLength).trim();
}

type Identity = Pick<GarmentAttributes, "brand" | "product" | "colourway">;

/** Each needs the one before it: a colourway of an unknown shoe, or a product without a maker, says nothing. */
function readIdentity(raw: Record<string, unknown>, confidence: Record<string, unknown>): Identity {
  const sure = (field: keyof Identity) => Number(confidence[field] ?? 0) >= SURE[field];
  const brand = sure("brand") ? text(raw.brand, 40) : null;
  const product = brand && sure("product") ? text(raw.product, 60) : null;
  return { brand, product, colourway: product && sure("colourway") ? text(raw.colourway, 60) : null };
}

/** "Nike Air Force 1 Low" for a known product, "Nike black puffer jacket" when only the maker is known. */
export function nameWith({ brand, product }: Identity, described: string | null): string | null {
  if (!brand) return described;
  const rest = product ?? (described && described.charAt(0).toLowerCase() + described.slice(1));
  if (!rest) return null;
  // "Jordan" + "Air Jordan 1 High" and "Levi's" + "Levi's 501" already hold the maker's name.
  return (rest.toLowerCase().includes(brand.toLowerCase()) ? rest : `${brand} ${rest}`).slice(0, 80).trim();
}

function readConfidence(raw: Record<string, unknown>, attributes: GarmentAttributes): AiResult["confidence"] {
  const confidence: Partial<Record<AttributeField, number>> = {};
  for (const field of ATTRIBUTE_FIELDS) {
    const value = attributes[field];
    const score = raw[field];
    const hasValue = Array.isArray(value) ? value.length > 0 : value !== null;
    if (hasValue && typeof score === "number" && score >= 0 && score <= 1) confidence[field] = score;
  }
  return confidence;
}

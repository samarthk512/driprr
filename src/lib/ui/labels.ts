import type { AttributeField, Garment } from "@/lib/domain/garment";
import type { Availability, Category } from "@/lib/domain/taxonomy";

/** "smart casual" reads "Smart casual"; the vocabulary itself stays lowercase. */
export function sentenceCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export const FIELD_LABELS: Record<AttributeField, string> = {
  name: "Name",
  brand: "Brand",
  product: "Product",
  colourway: "Colourway",
  category: "Category",
  subcategory: "Type",
  main_colour: "Main colour",
  secondary_colours: "Other colours",
  pattern: "Pattern",
  material: "Material",
  fit: "Fit",
  style_tags: "Style",
  seasons: "Season",
  warmth: "Warmth",
  formality: "Formality",
};

export const CATEGORY_PLURALS: Record<Category, string> = {
  top: "Tops",
  bottom: "Bottoms",
  outerwear: "Outerwear",
  footwear: "Footwear",
  accessory: "Accessories",
};

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: "Available",
  laundry: "In the laundry",
  archived: "Archived",
};

export const NOT_KNOWN = "Not known";

export function garmentName(garment: Pick<Garment, "name" | "processing_status">): string {
  if (garment.name) return garment.name;
  if (garment.processing_status === "uploaded" || garment.processing_status === "processing") return "New photo";
  return "No name yet";
}

export function formatList(values: readonly string[]): string {
  return values.length === 0 ? NOT_KNOWN : sentenceCase(values.join(", "));
}

export function countOf(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

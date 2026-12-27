import type { Garment } from "@/lib/domain/garment";

/** Opens Google Lens with the item's photo. Google fetches it through the signed address, which stops working within the hour. */
export function lensUrl({ original_url }: Pick<Garment, "original_url">): string | null {
  // Google cannot reach a development machine.
  if (!original_url?.startsWith("https://")) return null;
  return `https://lens.google.com/uploadbyurl?${new URLSearchParams({ url: original_url })}`;
}

/** Google Images for the item's exact name. Null while it has none. */
export function picturesUrl(garment: Pick<Garment, "name" | "brand" | "product" | "colourway" | "category">): string | null {
  const { name, brand, product, colourway, category } = garment;
  const what = product ?? name;
  if (!what) return null;
  const words = [brand && !what.toLowerCase().includes(brand.toLowerCase()) ? brand : null, what, colourway];
  const query = [...words, category === "footwear" ? "side" : "front back"].filter(Boolean).join(" ");
  return `https://www.google.com/search?${new URLSearchParams({ udm: "2", q: query })}`;
}

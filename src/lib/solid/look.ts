import type { Garment } from "@/lib/domain/garment";
import type { Fullness } from "./shape";

export type Kind = Pick<Garment, "category" | "subcategory" | "pattern" | "material">;

export interface Look extends Fullness {
  roughness: number;
  /** How far in from the outline the photo gives way to soft colours. A share of the long side. */
  sides: number;
  /** `same`: the back repeats the front. `plain`: only its cloth, because prints, zips and buttons sit on the front. */
  rear: "same" | "plain";
}

const TUBE = { back: 0.85, closed: 0.12, relief: 0.012 };

const BY_CATEGORY: Record<string, Fullness> = {
  top: { ...TUBE, depth: 0.1 },
  outerwear: { ...TUBE, depth: 0.13, relief: 0.016 },
  bottom: { ...TUBE, depth: 0.1 },
  footwear: { depth: 0.15, back: 1, closed: 1, relief: 0.008 },
  accessory: { depth: 0.05, back: 1, closed: 1, relief: 0.01 },
};
const BY_KIND: Record<string, Partial<Fullness>> = {
  puffer: { depth: 0.18, closed: 0.2, relief: 0.03 },
  gilet: { depth: 0.16, closed: 0.2, relief: 0.024 },
  hoodie: { depth: 0.125, relief: 0.016 },
  sweatshirt: { depth: 0.115 },
  jumper: { depth: 0.115 },
  belt: { depth: 0.015 },
  scarf: { depth: 0.03 },
  tie: { depth: 0.015 },
  gloves: { depth: 0.04 },
  hat: { depth: 0.22 },
  bag: { depth: 0.14 },
};
const SHINE: [RegExp, number][] = [[/patent|satin|silk/, 0.35], [/leather/, 0.5], [/nylon|polyester|down|technical/, 0.6]];

/** How to build a garment from what the app already knows about it. Unknown things get a middling shape. */
export function lookOf({ category, subcategory, pattern, material }: Kind): Look {
  const shape = { ...(BY_CATEGORY[category ?? ""] ?? BY_CATEGORY.accessory), ...BY_KIND[subcategory ?? ""] };
  const cloth = `${material ?? ""} ${subcategory === "leather jacket" ? "leather" : ""}`.toLowerCase();
  const allOver = pattern === "striped" || pattern === "checked" || pattern === "camouflage";
  return {
    ...shape,
    // A raised print would look like embroidery.
    relief: pattern === "graphic" || allOver ? shape.relief * 0.3 : shape.relief,
    roughness: SHINE.find(([words]) => words.test(cloth))?.[1] ?? (subcategory === "puffer" ? 0.6 : 0.92),
    sides: category === "footwear" ? 0.01 : 0.022,
    rear: category === "footwear" || category === "accessory" || allOver ? "same" : "plain",
  };
}

import { describe, expect, it } from "vitest";
import type { Occasion, Shown, SuggestedOutfit } from "@/lib/domain/outfit";
import { suggest } from ".";
import { toPiece } from "./piece";
import { garment, inputFor, streetwear, weathers } from "./test-wardrobes";

/** Three days of opening the app, each time for four occasions. Nothing is marked as worn. */
function threeDays(): SuggestedOutfit[] {
  const shown: Shown[] = [];
  const outfits: SuggestedOutfit[] = [];
  for (const day of ["2026-12-26", "2026-12-27", "2026-12-28"]) {
    for (const occasion of ["casual", "date", "party", "university"] satisfies Occasion[]) {
      const result = suggest(inputFor(streetwear, { day, occasion, weather: { ...weathers.coldRain, rain_chance: 5, rain_mm: 0 }, shown: [...shown] }));
      if (!result.ok) throw new Error("this wardrobe is complete");
      outfits.push(...result.outfits);
      shown.push(...result.outfits.map((outfit) => ({ day, item_ids: Object.values(outfit.items) })));
    }
  }
  return outfits;
}

describe("variety", () => {
  const outfits = threeDays();
  const uses = (id: string) => outfits.filter((outfit) => Object.values(outfit.items).includes(id)).length;

  it("gives every jacket and every pair of shoes a turn", () => {
    for (const { id, category } of streetwear) {
      if (category === "outerwear" || category === "footwear") expect(uses(id), id).toBeGreaterThan(0);
    }
  });

  it("lets no jacket or pair of shoes take over", () => {
    for (const { id, category } of streetwear) {
      if (category === "outerwear" || category === "footwear") expect(uses(id) / outfits.length, id).toBeLessThan(0.45);
    }
  });

  it("does not offer the same jacket three times at once", () => {
    for (let i = 0; i < outfits.length; i += 3) {
      expect(new Set(outfits.slice(i, i + 3).map(({ items }) => items.outerwear)).size).toBeGreaterThan(1);
    }
  });
});

describe("sporty as a look", () => {
  const sporty = (...style_tags: string[]) => toPiece(garment("x", "White trainers", "trainers", "white", { style_tags }), 0)!.sporty;
  it("does not mistake street trainers for gym shoes", () => {
    expect(sporty("sporty")).toBe(true);
    expect(sporty("streetwear", "sporty")).toBeNull();
    expect(sporty("streetwear")).toBe(false);
  });
});

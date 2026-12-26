import { describe, expect, it } from "vitest";
import { OCCASIONS, type OutfitItems, type StylistItem, type SuggestedOutfit } from "@/lib/domain/outfit";
import { suggest } from ".";
import { inputFor, typical, wardrobes, weathers } from "./test-wardrobes";

/** Properties a well-dressed person would insist on, over realistic wardrobes, all occasions and all weathers. */

const cases = Object.entries(wardrobes).flatMap(([name, items]) => OCCASIONS.flatMap((occasion) =>
  [...Object.entries(weathers), ["none", null] as const].map(([sky, weather]) => ({ name, items, occasion, sky, weather }))));

type Worn = Partial<Record<keyof OutfitItems, StylistItem>>;
const wornOf = (items: StylistItem[], outfit: SuggestedOutfit): Worn =>
  Object.fromEntries(Object.entries(outfit.items).map(([slot, id]) => [slot, items.find((i) => i.id === id)]));

const NEVER: [string, string][] = [
  ["blazer", "joggers"], ["blazer", "shorts"], ["blazer", "hoodie"], ["formal shoes", "joggers"], ["formal shoes", "shorts"],
  ["formal shoes", "hoodie"], ["sandals", "coat"], ["shorts", "coat"], ["shorts", "puffer"], ["loafers", "joggers"], ["joggers", "shirt"],
  ["boots", "shorts"], ["boots", "joggers"], ["polo", "hoodie"], ["polo", "sweatshirt"],
];

describe("suggestions people would wear", () => {
  const all = cases.map((c) => {
    const result = suggest(inputFor([...c.items], { occasion: c.occasion, weather: c.weather }));
    if (!result.ok) throw new Error("these wardrobes are complete");
    return { ...c, label: `${c.name}, ${c.occasion}, ${c.sky}`, outfits: result.outfits, worn: result.outfits.map((o) => wornOf([...c.items], o)) };
  });

  it("avoids pairings that look like a mistake", () => {
    const bad = all.filter((c) => c.name !== "smartHeavy" || c.occasion !== "gym").flatMap((c) => c.worn.flatMap((worn) => {
      const kinds = Object.values(worn).map((i) => i!.subcategory);
      return NEVER.filter(([a, b]) => kinds.includes(a) && kinds.includes(b)).map((pair) => `${c.label}: ${pair.join(" with ")}`);
    }));
    expect(bad).toEqual([]);
  });

  it("never puts blue denim on blue denim or two loud patterns together", () => {
    const bad = all.flatMap((c) => c.worn.flatMap((w) => {
      const denim = w.outerwear?.subcategory === "denim jacket" && w.bottom?.subcategory === "jeans" && w.bottom.main_colour === "blue";
      const top = w.mid ?? w.base;
      const patterned = [top, w.outerwear, w.bottom].filter((i) => i && i.pattern !== "plain" && i.pattern !== "textured").length > 1;
      return denim || patterned ? [c.label] : [];
    }));
    expect(bad).toEqual([]);
  });

  it("wears at most one strong colour that shows", () => {
    const strong = ["red", "burgundy", "pink", "purple", "orange", "yellow", "green"];
    const bad = all.flatMap((c) => c.worn.filter((w) =>
      new Set([w.mid ?? w.base, w.outerwear, w.bottom].flatMap((i) => (i?.main_colour && strong.includes(i.main_colour) ? [i.main_colour] : []))).size > 1)
      .map(() => c.label));
    expect(bad).toEqual([]);
  });

  it("only compromises when the wardrobe really lacks something", () => {
    const wellStocked = all.filter((c) => c.name === "typical" && c.occasion !== "formal event" && c.occasion !== "gym");
    expect(wellStocked.filter((c) => c.outfits.some((o) => o.compromises.length > 0)).map((c) => c.label)).toEqual([]);
  });

  it("always has a reason to give, or says what is missing", () => {
    expect(all.filter((c) => c.outfits.some((o) => o.reasons.length === 0 && o.compromises.length === 0)).map((c) => c.label)).toEqual([]);
  });

  it("offers clearly different alternatives where the wardrobe allows", () => {
    for (const c of all.filter((x) => x.name === "typical" && ["casual", "office", "date"].includes(x.occasion))) {
      expect(c.outfits, c.label).toHaveLength(3);
      const [first, ...others] = c.outfits;
      for (const o of others) {
        const changed = [(o.items.mid ?? o.items.base) !== (first.items.mid ?? first.items.base), o.items.bottom !== first.items.bottom,
          o.items.outerwear !== first.items.outerwear].filter(Boolean).length;
        expect(changed, c.label).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("over time", () => {
  it("rotates through the wardrobe when outfits are worn", { timeout: 20_000 }, () => {
    const wears: { item_ids: string[]; day: string }[] = [];
    for (let d = 1; d <= 14; d += 1) {
      const day = `2026-04-${String(d).padStart(2, "0")}`;
      const result = suggest(inputFor(typical, { day, wears, occasion: d % 7 < 5 ? "office" : "casual" }));
      if (!result.ok) throw new Error("expected outfits");
      wears.push({ day, item_ids: Object.values(result.outfits[0].items) });
    }
    expect(new Set(wears.map((w) => [...w.item_ids].sort().join())).size).toBeGreaterThanOrEqual(12);
    expect(new Set(wears.flatMap((w) => w.item_ids)).size).toBeGreaterThanOrEqual(15);
  });

  it("varies a little from day to day even when nothing is marked as worn", { timeout: 20_000 }, () => {
    const firsts = Array.from({ length: 14 }, (_, i) => {
      const result = suggest(inputFor(typical, { day: `2026-04-${String(i + 1).padStart(2, "0")}` }));
      return result.ok ? result.outfits[0].key : "";
    });
    expect(new Set(firsts).size).toBeGreaterThan(1);
  });
});

it("handles 300 items quickly", () => {
  const pool = Object.values(wardrobes).flat();
  const colours = ["black", "white", "grey", "navy", "blue", "beige", "brown", "olive", "red"] as const;
  const items = Array.from({ length: 300 }, (_, i): StylistItem => ({ ...pool[(i * 7) % pool.length], id: `p${i}`, main_colour: colours[i % 9] }));
  const run = () => {
    const start = performance.now();
    suggest(inputFor(items, { weather: weathers.snow }));
    return performance.now() - start;
  };
  // The best of a few runs, so a busy test machine does not decide.
  expect(Math.min(...Array.from({ length: 6 }, run))).toBeLessThan(200);
});

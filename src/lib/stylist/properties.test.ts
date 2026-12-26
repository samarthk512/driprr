import { describe, expect, it } from "vitest";
import {
  FEEDBACK_TYPES, OCCASIONS, outfitKey, REQUIRED_SLOTS, SCORE_PARTS, SLOTS, type OutfitItems, type StylistInput,
  type StylistItem, type SuggestedOutfit, type WeatherSummary,
} from "@/lib/domain/outfit";
import {
  AVAILABILITIES, CATEGORIES, COLOURS, FITS, FORMALITIES, PATTERNS, PROCESSING_STATUSES, SEASONS, STYLE_TAGS, SUBCATEGORIES, WARMTHS,
} from "@/lib/domain/taxonomy";
import { evaluate, slotFor, suggest, swapOptions } from ".";
import { inputFor } from "./test-wardrobes";

/** Small seeded generator, so a failure can be repeated. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const one = <T>(values: readonly T[]): T => values[Math.floor(next() * values.length)];
  return { next, one, maybe: <T>(value: T, chance = 0.6): T | null => (next() < chance ? value : null), int: (n: number) => Math.floor(next() * n) };
}
type Random = ReturnType<typeof random>;

function randomItem(r: Random, id: string): StylistItem {
  const category = r.one(CATEGORIES);
  const subcategory = r.maybe(r.one([...SUBCATEGORIES[category], "mystery"]), 0.85);
  const main_colour = r.maybe(r.one(COLOURS), 0.8);
  const known = r.one([0.2, 0.6, 1]);
  return {
    id, product: null, category: r.maybe(category, 0.96), subcategory, main_colour,
    // No weather words in the names, so the weather check below only sees the engine's own.
    name: r.maybe(`${main_colour ?? "Plain"} ${category === "top" ? "top" : "thing"} ${id}`, 0.5),
    secondary_colours: r.next() < 0.3 ? [r.one(COLOURS)] : [], pattern: r.maybe(r.one(PATTERNS), known),
    material: r.maybe(r.one(["denim", "suede", "leather", "wool"]), 0.2), fit: r.maybe(r.one(FITS), known),
    style_tags: r.next() < known ? [r.one(STYLE_TAGS)] : [], seasons: r.next() < known ? [r.one(SEASONS)] : [],
    warmth: r.maybe(r.one(WARMTHS), known), formality: r.maybe(r.one(FORMALITIES), known),
    availability: r.next() < 0.85 ? "available" : r.one(AVAILABILITIES),
    processing_status: r.next() < 0.9 ? "ready" : r.one(PROCESSING_STATUSES),
  };
}

function randomInput(seed: number): StylistInput {
  const r = random(seed);
  const items = Array.from({ length: r.int(45) + 3 }, (_, i) => randomItem(r, `i${i}`));
  const pick = () => Array.from({ length: 3 }, () => r.one(items).id);
  const low = r.int(45) - 12;
  const weather: WeatherSummary | null = r.next() < 0.3 ? null : {
    place: "Testville", hours: r.one([{ from: 8, to: 20 }, { from: 17, to: 24 }]), temp_min: low, temp_max: low + r.int(14),
    feels_min: low - r.int(5), feels_max: low + r.int(16), rain_chance: r.int(101), rain_mm: r.int(8), snow: low < 3 && r.next() < 0.4,
    wind_max: r.int(70), fetched_at: "2026-03-10T06:00:00Z",
  };
  const day = () => `2026-0${1 + r.int(3)}-${String(1 + r.int(28)).padStart(2, "0")}`;
  return inputFor(items, {
    occasion: r.one(OCCASIONS), weather, day: "2026-04-01",
    wears: Array.from({ length: r.int(12) }, () => ({ item_ids: pick(), day: day() })),
    feedback: Array.from({ length: r.int(8) }, () => {
      const type = r.one(FEEDBACK_TYPES);
      const item_ids = pick();
      return { type, item_id: type === "not_this_item" ? item_ids[0] : null, item_ids, occasion: r.one(OCCASIONS), day: day() };
    }),
  });
}

const WEATHER_WORDS = /°|\b(rain|snow|wind|cold|warm|heat|hot|weather|umbrella|jacket or coat|chill|sun|sunny)\b/i;

function checkText(outfit: SuggestedOutfit, input: StylistInput) {
  expect(outfit.reasons.length).toBeLessThanOrEqual(3);
  const texts = [...outfit.reasons, ...outfit.compromises].map((r) => r.text);
  expect(new Set(texts).size).toBe(texts.length);
  for (const text of texts) {
    expect(text).toMatch(/^[A-Z].*\.$/);
    expect(text).not.toMatch(/!|\bnull\b|undefined|NaN|\bthe the\b| {2}|-0°/);
    expect(text.length).toBeLessThan(170);
    if (!input.weather) expect(text).not.toMatch(WEATHER_WORDS);
  }
}

function checkOutfit(outfit: SuggestedOutfit, input: StylistInput) {
  const ids = Object.values(outfit.items);
  expect(new Set(ids).size).toBe(ids.length);
  for (const slot of REQUIRED_SLOTS) expect(outfit.items[slot]).toBeDefined();
  for (const slot of SLOTS) {
    const id = outfit.items[slot];
    if (!id) continue;
    const item = input.items.find((i) => i.id === id)!;
    expect([item.availability, item.processing_status]).toEqual(["available", "ready"]);
    if (slotFor(item) !== slot) expect([slot, slotFor(item)]).toEqual(["base", "mid"]);
  }
  expect(outfit.key).toBe(outfitKey(outfit.items));
  for (const part of SCORE_PARTS) {
    expect(outfit.parts[part]).toBeGreaterThanOrEqual(0);
    expect(outfit.parts[part]).toBeLessThanOrEqual(1);
  }
  expect(outfit.score).toBeGreaterThanOrEqual(0);
  expect(outfit.score).toBeLessThanOrEqual(1);
  checkText(outfit, input);
}

describe("any wardrobe", () => {
  const seeds = Array.from({ length: 250 }, (_, i) => i + 1);

  it("gives complete outfits from usable clothes, or says what is missing", { timeout: 60_000 }, () => {
    let complete = 0;
    for (const seed of seeds) {
      const input = randomInput(seed);
      const result = suggest(input);
      if (!result.ok) {
        expect(result.missing.length).toBeGreaterThan(0);
        for (const slot of result.missing) {
          const usable = input.items.filter((i) => i.availability === "available" && i.processing_status === "ready" && slotFor(i) === slot);
          expect(usable).toEqual([]);
        }
        continue;
      }
      complete += 1;
      expect(result.outfits.length).toBeGreaterThan(0);
      expect(result.outfits.length).toBeLessThanOrEqual(3);
      expect(new Set(result.outfits.map((o) => o.key)).size).toBe(result.outfits.length);
      for (const outfit of result.outfits) checkOutfit(outfit, input);
      const [, second, third] = result.outfits;
      if (third) expect(second.score).toBeGreaterThanOrEqual(third.score);
      for (const alternative of result.outfits.slice(1)) {
        const main = result.outfits[0].items;
        const visible = (["base", "mid", "outerwear", "bottom", "footwear"] as const).filter((s) => alternative.items[s] !== main[s]);
        expect(visible.length).toBeGreaterThan(0);
        expect(visible).not.toEqual(["footwear"]);
      }
    }
    expect(complete).toBeGreaterThan(150);
  });

  it("gives the same answer whatever the order of the clothes", { timeout: 60_000 }, () => {
    for (const seed of seeds.slice(0, 60)) {
      const input = randomInput(seed);
      const first = suggest(input);
      expect(suggest(structuredClone(input))).toEqual(first);
      expect(suggest({ ...input, items: [...input.items].reverse() })).toEqual(first);
    }
  });

  it("never changes its input", () => {
    for (const seed of seeds.slice(0, 20)) {
      const input = randomInput(seed);
      const copy = structuredClone(input);
      suggest(input);
      expect(input).toEqual(copy);
    }
  });

  it("swaps one slot and nothing else, sound options first", { timeout: 60_000 }, () => {
    for (const seed of seeds.slice(0, 80)) {
      const input = randomInput(seed);
      const result = suggest(input);
      if (!result.ok) continue;
      const { items } = result.outfits[0];
      for (const slot of SLOTS) {
        const seen = new Set<string>();
        for (const option of swapOptions(input, items, slot)) {
          expect(option.item_id).not.toBe(items[slot]);
          expect(option.outfit.items).toEqual({ ...items, [slot]: option.item_id });
          expect(seen.has(option.item_id)).toBe(false);
          seen.add(option.item_id);
          checkOutfit(option.outfit, input);
        }
      }
      for (const slot of ["mid", "outerwear", "accessory"] as const) {
        const bare: OutfitItems = { ...items };
        delete bare[slot];
        checkOutfit(evaluate(input, bare), input);
      }
    }
  });

  it("never repeats an excluded outfit and always runs out", { timeout: 60_000 }, () => {
    for (const seed of [3, 8, 21]) {
      const all = randomInput(seed);
      const input = { ...all, items: all.items.slice(0, 14) };
      const exclude: string[] = [];
      for (let round = 0; ; round += 1) {
        const result = suggest({ ...input, exclude });
        if (!result.ok || result.outfits.length === 0) break;
        for (const outfit of result.outfits) {
          expect(exclude).not.toContain(outfit.key);
          exclude.push(outfit.key);
        }
        expect(round).toBeLessThan(2000);
      }
    }
  });
});

describe("little is known", () => {
  const blank = (id: string, category: StylistItem["category"]): StylistItem => ({
    id, category, name: null, product: null, subcategory: null, main_colour: null, secondary_colours: [], pattern: null, material: null, fit: null,
    style_tags: [], seasons: [], warmth: null, formality: null, availability: "available", processing_status: "ready",
  });

  it("still suggests an outfit, without making anything up", () => {
    const items = [blank("a", "top"), blank("b", "bottom"), blank("c", "footwear"), blank("d", "outerwear")];
    for (const occasion of OCCASIONS) {
      for (const weather of [null, randomInput(2).weather]) {
        const result = suggest(inputFor(items, { occasion, weather }));
        if (!result.ok) throw new Error("expected an outfit");
        expect(result.outfits[0].reasons).toEqual([]);
        expect(result.outfits[0].compromises.filter((c) => c.rule === "occasion")).toEqual([]);
      }
    }
  });

  it("does not bury a garment nobody described", () => {
    const known: StylistItem = { ...blank("known", "top"), subcategory: "t-shirt", main_colour: "white", formality: "casual", name: "White t-shirt" };
    const rest = [blank("b", "bottom"), blank("c", "footwear")];
    const input = inputFor([known, blank("mystery", "top"), ...rest], { weather: null });
    const plain = evaluate(input, { base: "known", bottom: "b", footwear: "c" }).score;
    const mystery = evaluate(input, { base: "mystery", bottom: "b", footwear: "c" }).score;
    expect(Math.abs(plain - mystery)).toBeLessThan(0.1);
  });
});

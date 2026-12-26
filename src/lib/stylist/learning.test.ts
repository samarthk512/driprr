import { describe, expect, it } from "vitest";
import { outfitKey, type FeedbackSignal, type OutfitItems, type StylistInput, type StylistItem } from "@/lib/domain/outfit";
import { evaluate, suggest } from ".";
import { learn } from "./learning";
import { garment, inputFor, typical, weathers } from "./test-wardrobes";

const DAY = "2026-03-31";
const daysAgo = (days: number) => new Date(Date.UTC(2026, 2, 31 - days)).toISOString().slice(0, 10);
const signal = (type: FeedbackSignal["type"], items: OutfitItems, more: Partial<FeedbackSignal> = {}): FeedbackSignal =>
  ({ type, item_id: null, item_ids: Object.values(items), occasion: "casual", day: DAY, ...more });

function outfits(input: StylistInput) {
  const result = suggest(input);
  if (!result.ok) throw new Error("expected outfits");
  return result.outfits;
}
const learned = (input: StylistInput) => learn(input, new Map());

const base: OutfitItems = { base: "t01", bottom: "t15", footwear: "t22" };
const other: OutfitItems = { base: "t02", bottom: "t17", footwear: "t24" };
const at = (feedback: FeedbackSignal[], more: Partial<StylistInput> = {}) =>
  inputFor(typical, { day: DAY, weather: weathers.sunny, feedback, ...more });

describe("rotation", () => {
  const wear = (items: OutfitItems, days: number) => ({ item_ids: Object.values(items), day: daysAgo(days) });
  const rotation = (wears: StylistInput["wears"], items = base) => evaluate(at([], { wears }), items).parts.rotation;

  it("recovers as the days pass and rewards what has been left alone", () => {
    const values = [1, 3, 6, 12, 30].map((days) => rotation([wear(base, days)]));
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(new Set(values).size).toBe(5);
    const apart = [30, 40].map((days, i) => ({ item_ids: [Object.values(base)[i]], day: daysAgo(days) }));
    expect(rotation(apart)).toBeGreaterThan(rotation([]));
  });

  it("holds a repeat of the exact outfit against it more than the same clothes apart", () => {
    const together = rotation([wear(base, 5)]);
    const apart = rotation(Object.values(base).map((id) => ({ item_ids: [id, "t09"], day: daysAgo(5) })));
    expect(together).toBeLessThan(apart);
  });

  it("does not suggest yesterday's outfit again", () => {
    const [first] = outfits(at([]));
    const [next] = outfits(at([], { wears: [wear(first.items, 1)] }));
    expect(next.key).not.toBe(first.key);
    expect(next.items.base).not.toBe(first.items.base);
  });

  it("minds a T-shirt worn yesterday more than shoes", () => {
    const shirt = rotation([{ item_ids: ["t01"], day: daysAgo(1) }]);
    const shoes = rotation([{ item_ids: ["t22"], day: daysAgo(1) }]);
    expect(shirt).toBeLessThan(shoes);
  });

  it("says when something was last marked as worn, and claims nothing without a record", () => {
    const items = [garment("a", "Olive t-shirt", "t-shirt", "olive"), garment("b", null, "jeans", null), garment("c", null, "trainers", null)];
    const reasons = (wears: StylistInput["wears"]) =>
      outfits(inputFor(items, { day: DAY, weather: null, wears }))[0].reasons.filter((r) => r.part === "rotation").map((r) => r.text);
    expect(reasons([{ item_ids: ["a"], day: daysAgo(36) }])).toEqual(["You last marked the olive t-shirt as worn 5 weeks ago."]);
    expect(reasons([{ item_ids: ["a"], day: daysAgo(100) }])).toEqual(["You last marked the olive t-shirt as worn 3 months ago."]);
    expect(reasons([{ item_ids: ["a"], day: daysAgo(10) }])).toEqual([]);
    expect(reasons([])).toEqual([]);
  });
});

describe("feedback", () => {
  const preference = (feedback: FeedbackSignal[], items = base) => evaluate(at(feedback), items).parts.preference;

  it("is neutral without any, and moves mildly with one", () => {
    expect(preference([])).toBe(0.5);
    const liked = preference([signal("like", base)]);
    const disliked = preference([signal("dislike", base)]);
    expect(liked).toBeGreaterThan(0.5);
    expect(disliked).toBeLessThan(0.5);
    expect(liked).toBeLessThan(0.85);
    expect(disliked).toBeGreaterThan(0.15);
  });

  it("fades with time", () => {
    const effect = [0, 20, 60, 200].map((days) => 0.5 - preference([signal("dislike", base, { day: daysAgo(days) })]));
    expect(effect).toEqual([...effect].sort((a, b) => b - a));
    expect(effect.at(-1)).toBeLessThan(0.03);
  });

  it("carries over to the same colours, not to unrelated clothes", () => {
    const signals = [signal("dislike_colours", { base: "t06", bottom: "t17" })];
    expect(preference(signals, { base: "t06", bottom: "t17", footwear: "t22" })).toBeLessThan(0.35);
    expect(preference(signals, { base: "t06", bottom: "t16", footwear: "t23" })).toBe(0.5);
  });

  it("stops a disliked outfit from coming straight back", () => {
    const [first] = outfits(at([]));
    expect(outfits(at([signal("dislike", first.items)]))[0].key).not.toBe(first.key);
  });

  it("never bans anything after a rejection", () => {
    const few: StylistItem[] = [garment("a", null, "t-shirt", "white"), garment("b", null, "jeans", "blue"), garment("c", null, "trainers", "white")];
    const items = { base: "a", bottom: "b", footwear: "c" };
    const everything = [signal("dislike", items), signal("dislike_colours", items), signal("not_this_item", items, { item_id: "a" })];
    expect(outfits(inputFor(few, { day: DAY, weather: null, feedback: everything }))[0].key).toBe(outfitKey(items));
  });

  it("puts a rejected item aside for about two weeks", () => {
    const [first] = outfits(at([]));
    const rejected = first.items.bottom!;
    const after = (days: number) => at([signal("not_this_item", first.items, { item_id: rejected, day: daysAgo(days) })]);
    for (const outfit of outfits(after(0))) expect(outfit.items.bottom).not.toBe(rejected);
    expect(outfits(after(5))[0].items.bottom).not.toBe(rejected);
    expect(learned(after(7)).rejected.get(rejected)).toBeCloseTo(0.5);
    expect(outfits(after(14)).map((o) => o.key)).toEqual(outfits(at([])).map((o) => o.key));
  });

  it("does not let a rejection override a hard rule", () => {
    const [first] = outfits(at([], { occasion: "gym" }));
    const again = outfits(at([signal("not_this_item", first.items, { item_id: "t19" }), signal("not_this_item", first.items, { item_id: "t21" })],
      { occasion: "gym", weather: weathers.warming }))[0];
    expect(["joggers", "shorts"]).toContain(typical.find((i) => i.id === again.items.bottom)!.subcategory);
  });

  it("shifts formality for that occasion only", () => {
    const formal = signal("too_formal", other, { occasion: "office" });
    expect(learned(at([formal], { occasion: "office" })).formalityShift).toBeCloseTo(-0.3);
    expect(learned(at([formal], { occasion: "date" })).formalityShift).toBe(0);
    expect(learned(at(Array(20).fill(formal), { occasion: "office" })).formalityShift).toBe(-0.7);
    expect(learned(at([formal, { ...formal, type: "too_casual" }], { occasion: "office" })).formalityShift).toBe(0);

    const level = (feedback: FeedbackSignal[]) => {
      const outfit: OutfitItems = { base: "t08", bottom: "t18", footwear: "t25" };
      return evaluate(at(feedback, { occasion: "office" }), outfit).parts.occasion;
    };
    expect(level([formal])).toBeLessThan(level([]));
  });

  it("explains a change of formality only when it is real", () => {
    const smart: OutfitItems = { base: "t08", bottom: "t18", footwear: "t25", outerwear: "t29" };
    const feedback = [signal("too_formal", smart, { occasion: "office" })];
    const text = "You said an earlier outfit was too formal, so this one is more relaxed.";
    const said = (items: OutfitItems) => evaluate(at(feedback, { occasion: "office" }), items).reasons.map((r) => r.text);
    expect(said({ base: "t07", bottom: "t15", footwear: "t22" })).toContain(text);
    expect(said(smart)).not.toContain(text);
  });

  it("dresses warmer after too_cold and lighter after too_warm", () => {
    const shift = (type: "too_warm" | "too_cold", n = 1) => learned(at(Array(n).fill(signal(type, base)))).comfortShift;
    expect(shift("too_warm")).toBeCloseTo(1.5);
    expect(shift("too_cold")).toBeCloseTo(-1.5);
    expect(shift("too_cold", 9)).toBe(-4);
    const warmth = (feedback: FeedbackSignal[]) => evaluate(at(feedback, { weather: weathers.windy }), base).parts.weather;
    expect(warmth([signal("too_cold", base)])).toBeLessThan(warmth([]));
    expect(warmth([signal("too_warm", base)])).toBeGreaterThan(warmth([]));
  });

  it("mentions clothes the user liked together", () => {
    expect(evaluate(at([signal("like", base)], { weather: null }), base).reasons.map((r) => r.text))
      .toContain("You liked the white t-shirt and blue jeans together.");
  });
});

describe("another", () => {
  it("skips what was shown, also with another accessory, and runs out in the end", () => {
    const items = [
      garment("a", null, "t-shirt", "white"), garment("b", null, "t-shirt", "black"), garment("c", null, "jeans", "blue"),
      garment("d", null, "trainers", "white"), garment("s", null, "sunglasses", "black"),
    ];
    const input = inputFor(items, { weather: weathers.hot });
    const first = outfits(input);
    expect(first.map((o) => o.items.accessory)).toEqual(first.map(() => "s"));
    const keys = first.map((o) => o.key);
    expect(outfits({ ...input, exclude: ["a+c+d"] })[0].items.base).toBe("b");
    expect(outfits({ ...input, exclude: [...keys, "a+c+d", "b+c+d"] })).toEqual([]);
  });

  it("starts with something clearly different from what was shown", () => {
    const shown = outfits(at([]));
    const [next] = outfits(at([], { exclude: shown.map((o) => o.key) }));
    for (const outfit of shown) {
      const top = (o: OutfitItems) => o.mid ?? o.base;
      expect(top(next.items) !== top(outfit.items) || next.items.bottom !== outfit.items.bottom).toBe(true);
    }
  });
});

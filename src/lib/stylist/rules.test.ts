import { describe, expect, it } from "vitest";
import {
  OCCASIONS, outfitKey, type OutfitItems, type StylistInput, type StylistItem, type SuggestedOutfit, type WeatherSummary,
} from "@/lib/domain/outfit";
import { evaluate, slotFor, suggest, swapOptions } from ".";
import { garment, inputFor, minimal, smartHeavy, typical, weathers } from "./test-wardrobes";

function best(input: StylistInput): SuggestedOutfit {
  const result = suggest(input);
  if (!result.ok || !result.outfits[0]) throw new Error("expected an outfit");
  return result.outfits[0];
}
const kinds = (items: StylistItem[], outfit: OutfitItems) =>
  Object.fromEntries(Object.entries(outfit).map(([slot, id]) => [slot, items.find((i) => i.id === id)!.subcategory]));
const rulesOf = (outfit: SuggestedOutfit) => outfit.compromises.map((c) => c.rule);
const without = (items: StylistItem[], ...subcategories: string[]) => items.filter((i) => !subcategories.includes(i.subcategory ?? ""));
const steady = (feels: number, more: Partial<WeatherSummary> = {}): WeatherSummary =>
  ({ ...weathers.sunny, temp_min: feels, temp_max: feels, feels_min: feels, feels_max: feels, ...more });

const tee = garment("tee", "White t-shirt", "t-shirt", "white");
const jeans = garment("jeans", "Blue jeans", "jeans", "blue");
const trainers = garment("trainers", "White trainers", "trainers", "white");
const basics = [tee, jeans, trainers];

describe("slotFor", () => {
  it.each([
    ["t-shirt", "base"], ["polo", "base"], ["shirt", "base"], ["vest", "base"],
    ["hoodie", "mid"], ["sweatshirt", "mid"], ["jumper", "mid"], ["cardigan", "mid"],
    ["gilet", "outerwear"], ["chinos", "bottom"], ["sandals", "footwear"], ["belt", "accessory"],
  ] as const)("puts a %s in %s", (subcategory, slot) => expect(slotFor(garment("x", null, subcategory, null))).toBe(slot));

  it("copes with an unknown type and without a category", () => {
    const item = garment("x", null, "other", null);
    expect(slotFor({ ...item, category: "top" })).toBe("base");
    expect(slotFor({ ...item, category: "top", subcategory: "something new" })).toBe("base");
    expect(slotFor({ ...item, category: "bottom", subcategory: null })).toBe("bottom");
    expect(slotFor({ ...item, category: null })).toBeNull();
  });
});

describe("what may be used", () => {
  it("never uses a garment that is not available, ready and categorised", () => {
    const blocked: StylistItem[] = [
      { ...tee, id: "laundry", availability: "laundry" }, { ...tee, id: "archived", availability: "archived" },
      { ...tee, id: "review", processing_status: "needs_review" }, { ...tee, id: "loose", category: null },
    ];
    expect(suggest(inputFor([...blocked, jeans, trainers]))).toEqual({ ok: false, missing: ["base"] });
    expect(best(inputFor([...blocked, ...basics])).items.base).toBe("tee");
    expect(swapOptions(inputFor([...blocked, ...basics]), { base: "tee", bottom: "jeans", footwear: "trainers" }, "base")).toEqual([]);
  });

  it("lists every required slot with nothing in it", () => {
    expect(suggest(inputFor([]))).toEqual({ ok: false, missing: ["base", "bottom", "footwear"] });
    expect(suggest(inputFor([tee, garment("c", null, "coat", null)]))).toEqual({ ok: false, missing: ["bottom", "footwear"] });
  });

  it("lets a hoodie, sweatshirt or jumper be the only top, but not a cardigan", () => {
    for (const kind of ["hoodie", "sweatshirt", "jumper"]) {
      expect(best(inputFor([garment("top", null, kind, "grey"), jeans, trainers])).items.base).toBe("top");
    }
    expect(suggest(inputFor([garment("top", null, "cardigan", "grey"), jeans, trainers]))).toEqual({ ok: false, missing: ["base"] });
  });
});

describe("occasions", () => {
  it("dresses for the gym in sports clothes and trainers", () => {
    for (const weather of [null, ...Object.values(weathers)]) {
      const outfit = kinds(typical, best(inputFor(typical, { occasion: "gym", weather })).items);
      expect(outfit.base).toBe("t-shirt");
      expect(["joggers", "shorts"]).toContain(outfit.bottom);
      expect(outfit.footwear).toBe("trainers");
      expect([undefined, "hoodie", "sweatshirt"]).toContain(outfit.mid);
    }
  });

  it("says so when there is nothing for the gym", () => {
    const outfit = best(inputFor(minimal, { occasion: "gym", weather: null }));
    expect(outfit.compromises).toEqual([{
      rule: "occasion", text: "You have no sports shorts or joggers available for the gym, so this is the closest match.",
    }]);
  });

  it("wears a shirt, smart trousers, formal shoes and a blazer to a formal event", () => {
    for (const weather of [null, weathers.sunny, weathers.hot, weathers.warming]) {
      const outfit = best(inputFor(smartHeavy, { occasion: "formal event", weather }));
      expect(kinds(smartHeavy, outfit.items)).toMatchObject({ base: "shirt", outerwear: "blazer" });
      expect(["trousers", "chinos"]).toContain(kinds(smartHeavy, outfit.items).bottom);
      expect(["formal shoes", "loafers"]).toContain(kinds(smartHeavy, outfit.items).footwear);
      expect(outfit.compromises).toEqual([]);
    }
  });

  it("swaps the blazer for a coat in the cold and says to bring it", () => {
    const outfit = best(inputFor(smartHeavy, { occasion: "formal event", weather: weathers.coldRain }));
    expect(kinds(smartHeavy, outfit.items).outerwear).toBe("coat");
    expect(outfit.compromises).toEqual([expect.objectContaining({ rule: "occasion", text: expect.stringMatching(/so bring the .+ for indoors\.$/) })]);
  });

  it("names what is missing for a formal event, and only that", () => {
    const outfit = best(inputFor(without(smartHeavy, "formal shoes", "loafers"), { occasion: "formal event", weather: weathers.sunny }));
    expect(outfit.compromises).toEqual([{
      rule: "occasion", text: "You have no formal shoes available for a formal event, so this is the closest match.",
    }]);
    expect(kinds(smartHeavy, outfit.items)).toMatchObject({ base: "shirt", outerwear: "blazer" });
  });

  it("keeps shorts, joggers, sandals and sportswear out of the office, even in heat", () => {
    const items = [...typical, garment("sandals", "Brown sandals", "sandals", "brown")];
    for (const occasion of ["office", "meeting"] as const) {
      const result = suggest(inputFor(items, { occasion, weather: weathers.hot }));
      if (!result.ok) throw new Error("expected outfits");
      for (const outfit of result.outfits) {
        const used = Object.values(kinds(items, outfit.items));
        for (const banned of ["shorts", "joggers", "sandals", "vest"]) expect(used).not.toContain(banned);
        expect(Object.values(outfit.items)).not.toContain("t23");
        expect(Object.values(outfit.items)).not.toContain("t05");
        expect(outfit.compromises).toEqual([]);
      }
    }
  });

  it("is stricter about a meeting than about the office", () => {
    const outfit: OutfitItems = { base: "t01", bottom: "t15", footwear: "t22" };
    expect(evaluate(inputFor(typical, { occasion: "office", weather: null }), outfit).compromises).toEqual([]);
    expect(evaluate(inputFor(typical, { occasion: "meeting", weather: null }), outfit).compromises.map((c) => c.text)).toEqual([
      "The white t-shirt is too casual for a meeting.", "The blue jeans are too casual for a meeting.",
    ]);
  });

  it("keeps swimwear for hot casual days", () => {
    const items = [...basics, garment("swim", "Navy swim shorts", "shorts", "navy")];
    expect(best(inputFor(items, { weather: weathers.sunny })).items.bottom).toBe("jeans");
    expect(best(inputFor(items, { weather: weathers.hot, occasion: "office" })).items.bottom).toBe("jeans");
    expect(evaluate(inputFor(items, { weather: weathers.hot }), { base: "tee", bottom: "swim", footwear: "trainers" }).compromises).toEqual([]);
  });
});

describe("weather", () => {
  it("adds an outer layer in the cold and enough of it", () => {
    for (const occasion of ["casual", "university", "office", "meeting", "date", "party", "travel"] as const) {
      const outfit = best(inputFor(typical, { occasion, weather: weathers.snow }));
      expect(kinds(typical, outfit.items)).toMatchObject({ outerwear: "coat", footwear: "boots" });
      expect(outfit.items.mid).toBeDefined();
      expect(outfit.compromises).toEqual([]);
    }
  });

  it("is honest when there is no coat, and relaxes nothing else", () => {
    const outfit = best(inputFor(typical.filter((i) => i.category !== "outerwear"), { occasion: "office", weather: steady(5) }));
    expect(outfit.compromises).toEqual([{ rule: "warmth", text: "You have no jacket or coat available, so this may feel cold at 5°." }]);
    expect(["jeans", "chinos", "trousers"]).toContain(kinds(typical, outfit.items).bottom);
  });

  it("does not send anyone out in a heavy coat before a mild day", () => {
    const coats = [garment("coat", "Grey overcoat", "coat", "grey", { warmth: "heavy" }), garment("light", "Navy jacket", "jacket", "navy", { warmth: "light" })];
    const jumper = garment("jumper", "Navy jumper", "jumper", "navy");
    const outfit = best(inputFor([...basics, ...coats, jumper], { weather: weathers.warming }));
    expect(outfit.items).toMatchObject({ mid: "jumper", outerwear: "light" });
    expect(outfit.compromises).toEqual([]);

    const forced = evaluate(inputFor([...basics, ...coats], { weather: weathers.warming }), { base: "tee", bottom: "jeans", footwear: "trainers", outerwear: "coat" });
    expect(forced.compromises).toEqual([{ rule: "heat", text: "The grey overcoat may feel heavy when it reaches 17°." }]);
  });

  it("prefers layers that come off over one warm layer", () => {
    const input = inputFor([
      ...basics, garment("hoodie", "Grey hoodie", "hoodie", "grey"), garment("denim", "Blue denim jacket", "denim jacket", "light blue"),
      garment("puffer", "Black puffer", "puffer", "black", { warmth: "medium" }),
    ], { weather: weathers.warming });
    const layered = evaluate(input, { base: "tee", mid: "hoodie", outerwear: "denim", bottom: "jeans", footwear: "trainers" });
    const single = evaluate(input, { base: "tee", outerwear: "puffer", bottom: "jeans", footwear: "trainers" });
    expect(layered.parts.weather).toBeGreaterThan(single.parts.weather);
    expect(best(input).items.outerwear).toBe("denim");
  });

  it("wears no second layer in heat", () => {
    for (const occasion of OCCASIONS) {
      const result = suggest(inputFor(typical, { occasion, weather: weathers.hot }));
      if (!result.ok) throw new Error("expected outfits");
      for (const { items } of result.outfits) {
        expect(items.mid).toBeUndefined();
        if (occasion !== "formal event") expect(items.outerwear).toBeUndefined();
      }
    }
    const warm = evaluate(inputFor(typical, { weather: weathers.hot }), { base: "t01", mid: "t13", bottom: "t20", footwear: "t22" });
    expect(warm.compromises).toEqual([{ rule: "heat", text: "You will hardly need the cream cable-knit jumper, even at 24°." }]);
  });

  it("says when the only clothes are too warm", () => {
    const outfit = best(inputFor([garment("knit", "Grey jumper", "jumper", "grey", { warmth: "heavy" }), jeans, trainers], { weather: weathers.hot }));
    expect(rulesOf(outfit)).toEqual(["heat"]);
  });

  it("keeps sandals and suede out of the rain and picks the raincoat", () => {
    const items = [
      ...basics, garment("sandals", "Brown sandals", "sandals", "brown"), garment("suede", "Tan suede boots", "boots", "tan", { material: "suede" }),
      garment("rain", "Green raincoat", "raincoat", "green"), garment("denim", "Blue denim jacket", "denim jacket", "light blue"),
    ];
    const wet = steady(17, { rain_chance: 90, rain_mm: 8 });
    const outfit = best(inputFor(items, { weather: wet }));
    expect(outfit.items).toMatchObject({ footwear: "trainers", outerwear: "rain" });
    expect(outfit.reasons[0]).toEqual({ part: "weather", text: "The green raincoat keeps the rain off." });

    const poor = evaluate(inputFor(items, { weather: wet }), { base: "tee", bottom: "jeans", footwear: "suede" });
    expect(poor.compromises.map((c) => c.text)).toEqual([
      "Nothing here keeps the rain off, so take an umbrella.", "The tan suede boots are a poor choice in the rain.",
    ]);
    expect(best(inputFor(basics, { weather: wet })).compromises).toEqual([
      { rule: "rain", text: "You have nothing available that keeps the rain off, so take an umbrella." },
    ]);
  });

  it("wants boots in snow and says when there are none", () => {
    expect(kinds(typical, best(inputFor(typical, { weather: weathers.snow })).items).footwear).toBe("boots");
    expect(best(inputFor(without(typical, "boots"), { weather: weathers.snow })).compromises)
      .toContainEqual({ rule: "rain", text: "You have no boots available for the snow." });
  });

  it("quotes the feels-like temperature only when it differs", () => {
    const input = (weather: WeatherSummary) => inputFor(basics, { weather });
    expect(best(input(steady(5))).compromises[0].text).toContain("at 5°");
    expect(best(input(steady(1, { temp_min: 5, temp_max: 5 }))).compromises[0].text).toContain("when it feels like 1°");
  });
});

describe("without a forecast", () => {
  it("claims nothing about the weather and breaks no weather rule", () => {
    for (const day of ["2026-01-15", "2026-07-15"]) {
      for (const occasion of OCCASIONS) {
        const result = suggest(inputFor(typical, { occasion, weather: null, day }));
        if (!result.ok) throw new Error("expected outfits");
        for (const outfit of result.outfits) {
          expect(outfit.parts.weather).toBe(0.5);
          expect(outfit.reasons.map((r) => r.part)).not.toContain("weather");
          expect(rulesOf(outfit).filter((rule) => rule !== "occasion")).toEqual([]);
        }
      }
    }
  });

  it("still leans on the time of year", () => {
    expect(best(inputFor(typical, { weather: null, day: "2026-01-15" })).items.outerwear).toBeDefined();
    expect(best(inputFor(typical, { weather: null, day: "2026-07-15" })).items.outerwear).toBeUndefined();
  });
});

describe("accessories", () => {
  const add = (item: StylistItem) => [...typical.filter((i) => i.category !== "accessory"), item];
  const worn = (item: StylistItem, more: Partial<StylistInput>) => best(inputFor(add(item), more)).items.accessory === item.id;

  it("wears a scarf in the cold only", () => {
    const scarf = garment("scarf", "Grey scarf", "scarf", "grey");
    expect(worn(scarf, { weather: weathers.snow })).toBe(true);
    expect(worn(scarf, { weather: weathers.sunny })).toBe(false);
    expect(worn(scarf, { weather: null })).toBe(false);
  });

  it("tells a beanie from a cap, and leaves out a hat it cannot tell", () => {
    expect(worn(garment("h", "Black beanie", "hat", "black"), { weather: weathers.snow })).toBe(true);
    expect(worn(garment("h", "Black cap", "hat", "black"), { weather: weathers.snow })).toBe(false);
    expect(worn(garment("h", "Black cap", "hat", "black"), { weather: weathers.hot })).toBe(true);
    expect(worn(garment("h", null, "hat", "black"), { weather: weathers.snow })).toBe(false);
  });

  it("wears a tie to a formal event only, and a belt only when it matches the shoes", () => {
    const tie = garment("tie", "Burgundy tie", "tie", "burgundy");
    expect(worn(tie, { occasion: "formal event", weather: weathers.sunny })).toBe(true);
    expect(worn(tie, { occasion: "office", weather: weathers.sunny })).toBe(false);
    expect(worn(garment("belt", "Brown belt", "belt", "brown"), { occasion: "office", weather: weathers.sunny })).toBe(true);
    expect(worn(garment("belt", "Black belt", "belt", "black"), { occasion: "office", weather: weathers.sunny })).toBe(false);
    expect(worn(garment("belt", null, "belt", null), { occasion: "office", weather: weathers.sunny })).toBe(false);
  });

  it("never adds a watch, socks or something unknown", () => {
    for (const item of [garment("a", "Silver watch", "watch", "grey"), garment("a", "Grey socks", "socks", "grey"), { ...garment("a", null, "other", null), category: "accessory" as const }]) {
      for (const occasion of OCCASIONS) {
        const input = inputFor([...minimal, item], { occasion, weather: weathers.snow });
        expect(best(input).items.accessory).toBeUndefined();
        expect(best({ ...input, weather: weathers.hot }).items.accessory).toBeUndefined();
      }
    }
  });
});

describe("swapOptions", () => {
  const outfit: OutfitItems = { base: "t07", mid: "t12", bottom: "t17", footwear: "t24" };
  const input = inputFor(typical, { occasion: "office", weather: weathers.windy });

  it("changes one slot and leaves the rest", () => {
    for (const slot of ["base", "mid", "outerwear", "bottom", "footwear", "accessory"] as const) {
      const options = swapOptions(input, outfit, slot);
      expect(options.length).toBeGreaterThan(0);
      for (const option of options) {
        expect(option.outfit.items).toEqual({ ...outfit, [slot]: option.item_id });
        expect(option.outfit.key).toBe(outfitKey(option.outfit.items));
      }
    }
  });

  it("puts suitable garments first and explains the others", () => {
    const options = swapOptions(input, outfit, "bottom");
    expect(["trousers", "jeans"]).toContain(typical.find((i) => i.id === options[0].item_id)!.subcategory);
    expect(options[0].outfit.compromises).toEqual([]);
    const shorts = options.find((o) => o.item_id === "t20")!;
    expect(shorts.outfit.compromises[0].text).toBe("The navy shorts are too casual for the office.");
    expect(options.indexOf(shorts)).toBeGreaterThan(1);
  });

  it("offers a jumper as either layer, but never one over another", () => {
    const bare: OutfitItems = { base: "t07", bottom: "t17", footwear: "t24" };
    expect(swapOptions(input, bare, "base").map((o) => o.item_id)).toContain("t12");
    expect(swapOptions(input, bare, "mid").map((o) => o.item_id)).toContain("t12");
    expect(swapOptions(input, outfit, "base").map((o) => o.item_id)).not.toContain("t13");
    expect(swapOptions(input, { ...bare, base: "t12" }, "mid")).toEqual([]);
  });
});

describe("evaluate", () => {
  it("keeps the clothes it is given, wrong or gone", () => {
    const items: OutfitItems = { base: "t08", bottom: "t19", footwear: "gone" };
    const outfit = evaluate(inputFor(typical, { occasion: "formal event", weather: weathers.snow }), items);
    expect(outfit.items).toEqual(items);
    expect(outfit.key).toBe(outfitKey(items));
    expect(outfit.score).toBeGreaterThanOrEqual(0);
    expect(rulesOf(outfit)).toContain("occasion");
  });

  it("does not praise a garment that breaks a rule", () => {
    const outfit = evaluate(inputFor(typical, { occasion: "gym", weather: null }), { base: "t05", mid: "t11", outerwear: "t27", bottom: "t19", footwear: "t23" });
    expect(outfit.compromises.map((c) => c.text)).toEqual(["The grey overcoat is not right for the gym."]);
    expect(outfit.reasons.map((r) => r.text).join(" ")).not.toContain("overcoat");
  });

  it("agrees with suggest", () => {
    const input = inputFor(typical, { occasion: "office" });
    const result = suggest(input);
    if (!result.ok) throw new Error("expected outfits");
    for (const outfit of result.outfits) expect(evaluate(input, outfit.items)).toEqual(outfit);
  });
});

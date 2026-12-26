import type { StylistInput, StylistItem, WeatherSummary } from "@/lib/domain/outfit";
import { SUBCATEGORIES } from "@/lib/domain/taxonomy";

/** Test wardrobes that look like real ones. Used by tests only. */

type Extra = Partial<Omit<StylistItem, "id" | "name" | "subcategory" | "main_colour">>;

export function garment(id: string, name: string | null, subcategory: string | null, main_colour: StylistItem["main_colour"], extra: Extra = {}): StylistItem {
  const category = (Object.keys(SUBCATEGORIES) as (keyof typeof SUBCATEGORIES)[])
    .find((c) => (SUBCATEGORIES[c] as readonly string[]).includes(subcategory ?? "") && subcategory !== "other") ?? null;
  return {
    id, name, product: null, category, subcategory, main_colour, secondary_colours: [], pattern: "plain", material: null, fit: null,
    style_tags: [], seasons: [], warmth: null, formality: null, availability: "available", processing_status: "ready", ...extra,
  };
}

const light = { warmth: "light" } as const;
const heavy = { warmth: "heavy" } as const;
const casual = { formality: "casual" } as const;
const smart = { formality: "smart casual" } as const;
const formal = { formality: "formal" } as const;
const sporty: Extra = { style_tags: ["sporty"], formality: "casual" };

export const minimal: StylistItem[] = [
  garment("m1", "White t-shirt", "t-shirt", "white", { ...light, ...casual }),
  garment("m2", "Black t-shirt", "t-shirt", "black", { ...light, ...casual }),
  garment("m3", "Light blue Oxford shirt", "shirt", "light blue", { ...light, ...smart }),
  garment("m4", "Grey hoodie", "hoodie", "grey", { warmth: "medium", ...casual }),
  garment("m5", "Blue jeans", "jeans", "blue", { warmth: "medium", ...casual }),
  garment("m6", "Beige chinos", "chinos", "beige", { warmth: "medium", ...smart }),
  garment("m7", "White trainers", "trainers", "white", { ...casual }),
  garment("m8", "Navy jacket", "jacket", "navy", { warmth: "medium", ...casual }),
];

const street = { style_tags: ["streetwear"], ...casual };
/** Bold jackets, graphic tops and four pairs of trainers: plenty to rotate, and hardly anything plain. */
export const streetwear: StylistItem[] = [
  garment("s01", "White graphic t-shirt", "t-shirt", "white", { ...light, ...street, pattern: "graphic" }),
  garment("s02", "Black graphic t-shirt", "t-shirt", "black", { ...light, ...street, pattern: "graphic" }),
  garment("s03", "Red striped t-shirt", "t-shirt", "red", { ...light, ...street, pattern: "striped" }),
  garment("s04", "Navy quarter-zip sweatshirt", "sweatshirt", "navy", { warmth: "medium", ...smart, style_tags: ["smart casual"] }),
  garment("s05", "Black zip hoodie", "hoodie", "black", { warmth: "medium", ...sporty }),
  garment("s06", "Grey camouflage hoodie", "hoodie", "grey", { ...heavy, ...street, pattern: "camouflage" }),
  garment("s07", "Blue faded jeans", "jeans", "blue", { warmth: "medium", ...street, fit: "relaxed" }),
  garment("s08", "Blue paint splatter jeans", "jeans", "blue", { warmth: "medium", ...street, pattern: "printed" }),
  garment("s09", "Black technical trousers", "trousers", "black", { warmth: "medium", ...casual }),
  garment("s10", "Air Jordan 1 High", "trainers", "white", { ...casual, product: "Air Jordan 1 High", secondary_colours: ["black"], material: "leather", style_tags: ["streetwear", "sporty"] }),
  garment("s11", "Black mesh trainers", "trainers", "black", { ...street }),
  garment("s12", "Navy suede trainers", "trainers", "navy", { ...smart, material: "suede" }),
  garment("s13", "Brown high trainers", "trainers", "brown", { ...street }),
  garment("s14", "Burgundy leather jacket", "leather jacket", "burgundy", { warmth: "medium", ...street }),
  garment("s15", "Black fur puffer jacket", "puffer", "black", { ...heavy, ...street }),
  garment("s16", "Black quilted puffer jacket", "puffer", "black", { ...heavy, ...casual }),
  garment("s17", "Blue track jacket", "jacket", "blue", { warmth: "medium", ...casual, style_tags: ["sporty", "streetwear"] }),
  garment("s18", "Black hooded jacket", "jacket", "black", { warmth: "medium", ...street }),
];

export const typical: StylistItem[] = [
  garment("t01", "White t-shirt", "t-shirt", "white", { ...light, ...casual, style_tags: ["minimal"] }),
  garment("t02", "Black t-shirt", "t-shirt", "black", { ...light, ...casual, style_tags: ["minimal"] }),
  garment("t03", "Navy striped t-shirt", "t-shirt", "navy", { ...light, ...casual, pattern: "striped", secondary_colours: ["white"] }),
  garment("t04", "Grey graphic t-shirt", "t-shirt", "grey", { ...light, ...casual, pattern: "graphic", secondary_colours: ["red"], style_tags: ["streetwear"] }),
  garment("t05", "Black running top", "t-shirt", "black", { ...light, ...sporty }),
  garment("t06", "Olive polo", "polo", "olive", { ...light, ...smart }),
  garment("t07", "Light blue Oxford shirt", "shirt", "light blue", { ...light, ...smart, style_tags: ["classic"] }),
  garment("t08", "White shirt", "shirt", "white", { ...light, ...formal }),
  garment("t09", "Red checked shirt", "shirt", "red", { warmth: "medium", ...casual, pattern: "checked", secondary_colours: ["black"], style_tags: ["workwear"] }),
  garment("t10", "Grey hoodie", "hoodie", "grey", { warmth: "medium", ...casual, fit: "relaxed" }),
  garment("t11", "Black zip hoodie", "hoodie", "black", { warmth: "medium", ...casual, style_tags: ["streetwear"] }),
  garment("t12", "Navy jumper", "jumper", "navy", { warmth: "medium", ...smart, style_tags: ["classic"] }),
  garment("t13", "Cream cable-knit jumper", "jumper", "cream", { ...heavy, ...smart, pattern: "textured" }),
  garment("t14", "Burgundy sweatshirt", "sweatshirt", "burgundy", { warmth: "medium", ...casual }),
  garment("t15", "Blue jeans", "jeans", "blue", { warmth: "medium", ...casual, fit: "slim" }),
  garment("t16", "Black jeans", "jeans", "black", { warmth: "medium", ...casual, fit: "slim" }),
  garment("t17", "Beige chinos", "chinos", "beige", { warmth: "medium", ...smart }),
  garment("t18", "Grey trousers", "trousers", "grey", { warmth: "medium", ...formal }),
  garment("t19", "Black joggers", "joggers", "black", { warmth: "medium", ...sporty }),
  garment("t20", "Navy shorts", "shorts", "navy", { ...light, ...casual }),
  garment("t21", "Grey running shorts", "shorts", "grey", { ...light, ...sporty }),
  garment("t22", "White leather trainers", "trainers", "white", { ...smart, material: "leather", style_tags: ["minimal"] }),
  garment("t23", "Black running trainers", "trainers", "black", { ...sporty }),
  garment("t24", "Brown leather boots", "boots", "brown", { ...smart, material: "leather" }),
  garment("t25", "Brown suede loafers", "loafers", "brown", { ...smart, material: "suede" }),
  garment("t26", "Blue denim jacket", "denim jacket", "blue", { warmth: "medium", ...casual, material: "denim" }),
  garment("t27", "Grey overcoat", "coat", "grey", { ...heavy, ...formal, style_tags: ["classic"] }),
  garment("t28", "Black raincoat", "raincoat", "black", { ...light, ...casual, style_tags: ["outdoor"] }),
  garment("t29", "Navy blazer", "blazer", "navy", { warmth: "medium", ...smart, style_tags: ["classic"] }),
  garment("t30", "Grey wool scarf", "scarf", "grey", { ...heavy }),
  garment("t31", "Brown leather belt", "belt", "brown", { ...smart }),
  garment("t32", "Black sunglasses", "sunglasses", "black"),
];

export const smartHeavy: StylistItem[] = [
  garment("s01", "White shirt", "shirt", "white", { ...light, ...formal, fit: "slim" }),
  garment("s02", "White twill shirt", "shirt", "white", { ...light, ...formal }),
  garment("s03", "Light blue shirt", "shirt", "light blue", { ...light, ...formal, fit: "slim" }),
  garment("s04", "Blue striped shirt", "shirt", "blue", { ...light, ...formal, pattern: "striped", secondary_colours: ["white"] }),
  garment("s05", "Pink Oxford shirt", "shirt", "pink", { ...light, ...smart }),
  garment("s06", "Navy checked shirt", "shirt", "navy", { ...light, ...smart, pattern: "checked", secondary_colours: ["white"] }),
  garment("s07", "White linen shirt", "shirt", "white", { ...light, ...smart, material: "linen", seasons: ["summer"] }),
  garment("s08", "Navy polo", "polo", "navy", { ...light, ...smart }),
  garment("s09", "White polo", "polo", "white", { ...light, ...smart }),
  garment("s10", "White t-shirt", "t-shirt", "white", { ...light, ...casual }),
  garment("s11", "Navy t-shirt", "t-shirt", "navy", { ...light, ...casual }),
  garment("s12", "Navy merino jumper", "jumper", "navy", { ...light, ...smart }),
  garment("s13", "Grey roll neck", "jumper", "grey", { warmth: "medium", ...smart }),
  garment("s14", "Burgundy jumper", "jumper", "burgundy", { warmth: "medium", ...smart }),
  garment("s15", "Camel cardigan", "cardigan", "tan", { warmth: "medium", ...smart }),
  garment("s16", "Grey trousers", "trousers", "grey", { warmth: "medium", ...formal }),
  garment("s17", "Navy suit trousers", "trousers", "navy", { warmth: "medium", ...formal }),
  garment("s18", "Charcoal wool trousers", "trousers", "grey", { ...heavy, ...formal }),
  garment("s19", "Black trousers", "trousers", "black", { warmth: "medium", ...formal }),
  garment("s20", "Beige chinos", "chinos", "beige", { warmth: "medium", ...smart }),
  garment("s21", "Navy chinos", "chinos", "navy", { warmth: "medium", ...smart }),
  garment("s22", "Olive chinos", "chinos", "olive", { warmth: "medium", ...smart }),
  garment("s23", "Dark blue jeans", "jeans", "navy", { warmth: "medium", ...smart, fit: "slim" }),
  garment("s24", "Beige linen shorts", "shorts", "beige", { ...light, ...smart, material: "linen" }),
  garment("s25", "Black Oxford shoes", "formal shoes", "black", { ...formal }),
  garment("s26", "Brown brogues", "formal shoes", "brown", { ...formal }),
  garment("s27", "Tan loafers", "loafers", "tan", { ...smart }),
  garment("s28", "Burgundy loafers", "loafers", "burgundy", { ...smart }),
  garment("s29", "White minimal trainers", "trainers", "white", { ...smart }),
  garment("s30", "Dark brown Chelsea boots", "boots", "brown", { ...smart }),
  garment("s31", "Navy suit jacket", "blazer", "navy", { warmth: "medium", ...formal }),
  garment("s32", "Grey tweed blazer", "blazer", "grey", { ...heavy, ...smart, pattern: "textured" }),
  garment("s33", "Camel overcoat", "coat", "tan", { ...heavy, ...formal }),
  garment("s34", "Navy trench coat", "coat", "navy", { ...light, ...smart }),
  garment("s35", "Navy quilted gilet", "gilet", "navy", { warmth: "medium", ...smart }),
  garment("s36", "Burgundy tie", "tie", "burgundy", { ...formal }),
  garment("s37", "Navy striped tie", "tie", "navy", { ...formal, pattern: "striped" }),
  garment("s38", "Black leather belt", "belt", "black", { ...formal }),
  garment("s39", "Brown leather belt", "belt", "brown", { ...smart }),
  garment("s40", "Navy wool scarf", "scarf", "navy", { warmth: "medium" }),
];

export const allBlack: StylistItem[] = [
  garment("b01", "Black t-shirt", "t-shirt", "black", { ...light, ...casual, style_tags: ["minimal"] }),
  garment("b02", "Black oversized t-shirt", "t-shirt", "black", { ...light, ...casual, fit: "oversized", style_tags: ["streetwear"] }),
  garment("b03", "Black long-sleeved t-shirt", "t-shirt", "black", { warmth: "medium", ...casual }),
  garment("b04", "Black shirt", "shirt", "black", { ...light, ...smart }),
  garment("b05", "Black hoodie", "hoodie", "black", { warmth: "medium", ...casual }),
  garment("b06", "Black jumper", "jumper", "black", { warmth: "medium", ...smart }),
  garment("b07", "Black jeans", "jeans", "black", { warmth: "medium", ...casual, fit: "slim" }),
  garment("b08", "Black cargo trousers", "trousers", "black", { warmth: "medium", ...casual, style_tags: ["streetwear"] }),
  garment("b09", "Black joggers", "joggers", "black", { ...casual, style_tags: ["sporty"] }),
  garment("b10", "Black shorts", "shorts", "black", { ...light, ...casual }),
  garment("b11", "Black trainers", "trainers", "black", { ...casual }),
  garment("b12", "Black leather boots", "boots", "black", { ...smart }),
  garment("b13", "Black leather jacket", "leather jacket", "black", { warmth: "medium", ...casual }),
  garment("b14", "Black puffer", "puffer", "black", { ...heavy, ...casual }),
  garment("b15", "Black beanie", "hat", "black", { warmth: "medium" }),
];

export const wardrobes = { minimal, typical, smartHeavy, allBlack, streetwear } as const;

function forecast(feels: [number, number], more: Partial<WeatherSummary> = {}): WeatherSummary {
  return {
    place: "Testville", hours: { from: 8, to: 20 }, temp_min: feels[0], temp_max: feels[1], feels_min: feels[0], feels_max: feels[1],
    rain_chance: 5, rain_mm: 0, snow: false, wind_max: 12, fetched_at: "2026-03-10T06:00:00Z", ...more,
  };
}

export const weathers = {
  snow: forecast([-6, -2], { temp_min: -3, temp_max: 0, rain_chance: 80, rain_mm: 4, snow: true, wind_max: 20 }),
  coldRain: forecast([4, 7], { temp_min: 6, temp_max: 8, rain_chance: 85, rain_mm: 6, wind_max: 25 }),
  warming: forecast([7, 17]),
  windy: forecast([11, 14], { temp_min: 13, temp_max: 15, wind_max: 48 }),
  sunny: forecast([16, 22]),
  hot: forecast([23, 33], { temp_min: 24, temp_max: 32 }),
} satisfies Record<string, WeatherSummary>;

export const inputFor = (items: StylistItem[], more: Partial<StylistInput> = {}): StylistInput => ({
  items, occasion: "casual", weather: weathers.warming, day: "2026-03-10", wears: [], feedback: [], ...more,
});

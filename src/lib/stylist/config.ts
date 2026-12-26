import type { FeedbackType, Occasion, ScorePart, Slot } from "@/lib/domain/outfit";
import type { SUBCATEGORIES } from "@/lib/domain/taxonomy";

/**
 * Every weight and threshold of the outfit engine. The numbers are starting guesses, tuned by reading suggestions for
 * realistic wardrobes, so change them here and rerun the tests.
 */

/** A known garment type. "other" and anything unrecognised count as unknown, which is always neutral. */
export type Kind = Exclude<(typeof SUBCATEGORIES)[keyof typeof SUBCATEGORIES][number], "other">;

/** Share of each part in the final score. Without a forecast the weather share is spread over the others. */
export const WEIGHTS: Record<ScorePart, number> = {
  weather: 0.24, occasion: 0.2, colour: 0.2, style: 0.14, rotation: 0.12, preference: 0.1,
};

/** Unknown attributes give this instead of a verdict: close to what an ordinary item earns. */
export const NEUTRAL = 0.65;

/** Pushes back suggestions the user rejected by item. Added to the score, so it outweighs any single part. */
export const REJECTED_ITEM_PENALTY = 0.3;
/** The same for an exact combination the user disliked, so it does not simply come back tomorrow. */
export const DISLIKED_COMBINATION_PENALTY = 0.1;
/** Off the total when two garments are plainly wrong together (shorts and a puffer, matching denim), so nothing else makes up for it. */
export const CLASH = { below: 0.2, penalty: 0.12 } as const;
/** Day-to-day variation. Only enough to reorder outfits that are about as good as each other. */
export const DAILY_VARIATION = 0.03;

/**
 * Off the total for a garment the app keeps suggesting: the full amount for one that never leaves the screen, half after
 * `halfAt` suggestions. Jackets and shoes count most, because few of them compete and one winner would take every outfit.
 */
export const OVEREXPOSED = {
  most: { base: 0.05, mid: 0.05, outerwear: 0.075, bottom: 0.04, footwear: 0.065, accessory: 0 } as Record<Slot, number>,
  halfAt: 3, /** What a suggestion still counts for a day later. */ fade: 0.6,
} as const;
/** Off an alternative for each garment it shares with an outfit already chosen. */
export const REPEATED: Record<Slot, number> = { base: 0.03, mid: 0.03, outerwear: 0.05, bottom: 0.03, footwear: 0.05, accessory: 0 };

// ---------------------------------------------------------------- warmth

/** Rough insulation of a garment (clo): [light, medium, heavy]. An unknown warmth uses the middle one. */
export const INSULATION: Record<Kind, readonly [number, number, number]> = {
  "t-shirt": [0.08, 0.1, 0.15], polo: [0.1, 0.13, 0.17], shirt: [0.15, 0.2, 0.32], vest: [0.04, 0.06, 0.1],
  hoodie: [0.3, 0.4, 0.5], sweatshirt: [0.28, 0.37, 0.48], jumper: [0.24, 0.36, 0.55], cardigan: [0.22, 0.32, 0.5],
  jeans: [0.22, 0.25, 0.3], chinos: [0.17, 0.21, 0.26], trousers: [0.15, 0.21, 0.28], joggers: [0.18, 0.24, 0.32],
  shorts: [0.06, 0.08, 0.1],
  jacket: [0.25, 0.4, 0.7], bomber: [0.28, 0.4, 0.62], "denim jacket": [0.24, 0.3, 0.45],
  "leather jacket": [0.32, 0.4, 0.55], blazer: [0.2, 0.28, 0.4], coat: [0.5, 0.75, 0.92], puffer: [0.55, 0.8, 1.02],
  gilet: [0.2, 0.3, 0.42], raincoat: [0.2, 0.3, 0.55],
  trainers: [0.03, 0.04, 0.05], boots: [0.08, 0.1, 0.13], loafers: [0.03, 0.03, 0.04], "formal shoes": [0.03, 0.04, 0.05],
  sandals: [0, 0, 0],
  belt: [0, 0, 0], hat: [0, 0.07, 0.09], scarf: [0.05, 0.1, 0.13], gloves: [0.05, 0.07, 0.09], bag: [0, 0, 0],
  watch: [0, 0, 0], tie: [0, 0, 0], sunglasses: [0, 0, 0], socks: [0, 0.02, 0.04],
};
export const UNKNOWN_INSULATION: Record<Slot, readonly [number, number, number]> = {
  base: [0.1, 0.16, 0.28], mid: [0.25, 0.36, 0.5], outerwear: [0.28, 0.45, 0.8], bottom: [0.16, 0.21, 0.28],
  footwear: [0.04, 0.05, 0.09], accessory: [0, 0, 0],
};

/** Insulation that suits `comfortAt` while out and about, and the change needed per degree. */
export const COMFORT = { insulation: 0.5, at: 22, perDegree: 0.068 } as const;

export const WEATHER = {
  /** Degrees off that nobody notices, and how fast comfort falls after that. */
  coldSlack: 4, hotSlack: 3, overdressedSlack: 1, coldWidth: 12, hotWidth: 7.5, overdressedWidth: 5.5,
  /** Hard limits, in degrees short of or beyond comfort. */
  coldLimit: 12, coldLimitFor: { gym: 15, "formal event": 15 } as Partial<Record<Occasion, number>>, hotLimit: 10.5, overdressedLimit: 7, degreesPerStep: 5,
  /** Warmer than this, a blazer is not expected at a meeting. */
  meetingBlazerUpTo: 27,
  /** At or below this (feels like) an outer layer is required. */
  outerwearBelow: 9,
  /** To the gym, a hoodie will do until it leaves someone this many degrees short. */
  gymHoodieUpTo: 12,
  /** A heavy coat is out once the day gets this mild, unless it starts below `heavyStillOkBelow`. */
  heavyOuterFrom: 14, heavyStillOkBelow: 1, heavyInsulation: 0.65,
  /** No second layer when even the coolest hour is this warm. */
  noMidFrom: 20,
  /** Heavy clothes feel wrong from here even as a layer. */
  mildFrom: 19,
  shortsFrom: 18, sandalsFrom: 20,
  wetChance: 50, wetMm: 1, maybeWetChance: 30, windy: 35,
  /** How well something must handle rain to count as cover. */
  rainCover: 0.4,
  warmAccessoryBelow: 5, warmAccessoryWindyBelow: 8, sunglassesFrom: 24, sunHatFrom: 26,
  /** Cost of carrying a layer that has come off, per unit of insulation. */
  carrying: 0.2,
  /** Typical feels-like range per month in western Europe. A quiet tie-breaker when there is no forecast. */
  typicalByMonth: [
    [2, 7], [2, 8], [5, 12], [8, 15], [11, 19], [15, 22], [17, 25], [17, 25], [14, 20], [10, 15], [6, 10], [3, 7],
  ] as readonly (readonly [number, number])[],
  typicalWeight: 0.2,
} as const;

/** 0..1, how well outerwear keeps rain off. */
export const RAIN_COVER: Partial<Record<Kind, number>> = {
  raincoat: 1, coat: 0.6, puffer: 0.6, jacket: 0.55, bomber: 0.4, "leather jacket": 0.35, "denim jacket": 0.1,
  blazer: 0.1, gilet: 0.1,
};
export const UNKNOWN_RAIN_COVER = 0.45;

// ---------------------------------------------------------------- occasion

/** 0 sporty, 1 casual, 2 smart casual, 3 formal. Accessories without a clear level are left out. */
export const KIND_FORMALITY: Partial<Record<Kind, number>> = {
  "t-shirt": 1, polo: 1.6, shirt: 2.1, vest: 0.5, hoodie: 0.8, sweatshirt: 1, jumper: 1.8, cardigan: 1.8,
  jeans: 1.2, chinos: 1.9, trousers: 2.4, joggers: 0.4, shorts: 0.8,
  jacket: 1.4, bomber: 1.3, "denim jacket": 1.1, "leather jacket": 1.5, blazer: 2.6, coat: 2.1, puffer: 1.1, gilet: 1.2,
  raincoat: 1.4,
  trainers: 1, boots: 1.6, loafers: 2.2, "formal shoes": 2.8, sandals: 0.5, tie: 3,
};

export interface OccasionRule {
  /** Formality the whole outfit aims for. */
  target: number;
  /** Where set, a known type must be on the list. Unknown types pass, with no credit for it. */
  allow?: Partial<Record<Slot, readonly Kind[]>>;
  /** Known types that do not meet the minimum. */
  bar: readonly Kind[];
  sporty: "required" | "fine" | "barred";
  favour: readonly Kind[];
  avoid: readonly Kind[];
  /** Items marked "casual" are below the minimum. */
  noCasual?: boolean;
  /** What is missing when nothing in a slot meets the rule. */
  wants: Partial<Record<Slot, string>>;
  /** Used after "for". */
  phrase: string;
}

const EVENING = {
  bar: ["joggers", "vest"], sporty: "barred", wants: { base: "smarter top", bottom: "smarter trousers", footwear: "smarter shoes" },
} as const;

export const OCCASION_RULES: Record<Occasion, OccasionRule> = {
  casual: {
    target: 1.25, bar: [], sporty: "fine", wants: {}, phrase: "a casual day",
    favour: ["t-shirt", "jeans", "trainers", "sweatshirt", "hoodie", "chinos", "boots", "jumper", "denim jacket"],
    avoid: ["formal shoes", "blazer", "tie", "joggers"],
  },
  university: {
    target: 1.25, bar: [], sporty: "fine", wants: {}, phrase: "university",
    favour: ["t-shirt", "jeans", "trainers", "sweatshirt", "hoodie", "jumper", "chinos", "boots"],
    avoid: ["formal shoes", "blazer", "tie", "vest", "sandals", "joggers"],
  },
  office: {
    target: 2, bar: ["shorts", "joggers", "sandals", "vest"], sporty: "barred", phrase: "the office",
    wants: { base: "smarter top", bottom: "smart trousers", footwear: "smart shoes" },
    favour: ["shirt", "polo", "chinos", "trousers", "loafers", "jumper", "cardigan", "blazer", "coat"],
    avoid: ["hoodie", "sweatshirt", "gilet", "denim jacket"],
  },
  meeting: {
    target: 2.35, bar: ["hoodie", "sweatshirt"], sporty: "barred", noCasual: true, phrase: "a meeting",
    allow: {
      base: ["shirt", "polo", "jumper"], bottom: ["trousers", "chinos"], footwear: ["formal shoes", "loafers", "boots"],
      mid: ["jumper", "cardigan"],
    },
    wants: { base: "shirt", bottom: "smart trousers", footwear: "smart shoes" },
    favour: ["shirt", "trousers", "blazer", "formal shoes", "loafers", "coat"],
    avoid: ["puffer", "denim jacket", "leather jacket", "bomber", "gilet", "polo"],
  },
  date: {
    ...EVENING, target: 1.85, phrase: "a date",
    favour: ["shirt", "jumper", "chinos", "boots", "loafers", "leather jacket", "coat", "blazer"],
    avoid: ["hoodie", "puffer", "gilet", "shorts", "sandals"],
  },
  party: {
    ...EVENING, target: 1.7, phrase: "a party",
    favour: ["shirt", "boots", "leather jacket", "bomber", "polo", "loafers", "jeans"],
    avoid: ["hoodie", "puffer", "gilet", "raincoat", "shorts", "sandals", "cardigan"],
  },
  gym: {
    target: 0.5, bar: [], sporty: "required", phrase: "the gym",
    allow: {
      base: ["t-shirt", "vest"], bottom: ["joggers", "shorts"], footwear: ["trainers"], mid: ["hoodie", "sweatshirt"],
      outerwear: ["jacket", "bomber", "puffer", "gilet", "raincoat"],
    },
    wants: { base: "sports top", bottom: "sports shorts or joggers", footwear: "trainers" },
    favour: [], avoid: ["bomber"],
  },
  travel: {
    target: 1.1, bar: [], sporty: "fine", wants: {}, phrase: "travelling",
    favour: ["t-shirt", "trainers", "hoodie", "sweatshirt", "jumper", "joggers", "jeans", "chinos", "jacket"],
    avoid: ["formal shoes", "blazer", "tie", "loafers", "sandals", "vest"],
  },
  "formal event": {
    target: 2.8, bar: ["hoodie", "sweatshirt", "denim jacket", "leather jacket", "bomber", "gilet"], sporty: "barred",
    noCasual: true, phrase: "a formal event",
    allow: {
      base: ["shirt"], bottom: ["trousers", "chinos"], footwear: ["formal shoes", "loafers"], mid: ["jumper", "cardigan"],
    },
    wants: { base: "shirt", bottom: "smart trousers", footwear: "formal shoes" },
    favour: ["shirt", "trousers", "formal shoes", "blazer", "coat"], avoid: ["jacket", "puffer", "raincoat", "jumper", "cardigan"],
  },
};

export const OCCASION = {
  /** Distance in formality at which an item earns about a third of the credit. */
  width: 0.8, outfitWidth: 0.6, floor: 0.3, share: { items: 0.5, worst: 0.3, whole: 0.2 }, sportsGear: 0.2, sportsGearElsewhere: -0.18, thickKnitAtFormal: -0.25, patternAtFormal: -0.12, casualPattern: -0.18, fullSuit: 0.2, smartTrainersAtGym: -0.15, favour: 0.12, avoid: 0.28, loudPattern: 0.2,
  /** Occasions where a graphic, camouflage or loud print counts against an item. */
  quiet: ["office", "meeting", "date", "formal event"] as readonly Occasion[],
} as const;

/** Smaller influences on the weather part, each a factor. */
export const WEATHER_TOUCHES = {
  wetWithoutCover: 0.75, maybeWetWithoutCover: 0.94, windWithoutShell: 0.95, snowWithoutBoots: 0.9,
  bootsInHeat: 0.86, wrongSeason: 0.92, wetWithBoots: 1.03, raincoatWhenDry: 0.8, raincoatForWind: 0.96, heavyInMildWeather: 0.9,
} as const;

/**
 * How bad breaking each rule is. The engine always takes the least broken outfit, so these only decide which rule
 * gives way when all cannot be met.
 */
export const SEVERITY = {
  occasion: 1, casualItem: 0.4, blazerMissing: 1, blazerUnderCoat: 0.3, casualOuterAtFormal: 0.5,
  noOuterwear: 0.8, tooColdStep: 0.5, bareInCold: 0.7,
  /** The cold only matters on the way to the gym, so there it counts for less. */
  coldAtGym: 0.5, tailoredShortsAtGym: 0.7, coatAtGym: 0.35,
  tooHotStep: 0.5, needlessLayer: 0.6, heavyOnMildDay: 0.7,
  noRainCover: 0.4, badInRain: 0.7, notForSnow: 0.4,
} as const;

// ---------------------------------------------------------------- style

/** Pairs that work better or worse than `usual`. Order does not matter. */
export const PAIRS: { usual: number; list: readonly (readonly [Kind, Kind, number])[] } = {
  usual: 0.75,
  list: [
    ["blazer", "joggers", 0], ["blazer", "shorts", 0.1], ["blazer", "hoodie", 0.2], ["blazer", "sweatshirt", 0.35],
    ["blazer", "trousers", 0.95], ["blazer", "chinos", 0.95], ["blazer", "jeans", 0.75], ["blazer", "shirt", 0.95],
    ["blazer", "polo", 0.75], ["blazer", "jumper", 0.85], ["blazer", "t-shirt", 0.6], ["blazer", "trainers", 0.55],
    ["blazer", "sandals", 0], ["blazer", "vest", 0.1], ["blazer", "cardigan", 0.5], ["blazer", "loafers", 0.95],
    ["blazer", "formal shoes", 0.95],
    ["formal shoes", "shorts", 0], ["formal shoes", "joggers", 0], ["formal shoes", "jeans", 0.45],
    ["formal shoes", "chinos", 0.8], ["formal shoes", "trousers", 0.98], ["formal shoes", "t-shirt", 0.3],
    ["formal shoes", "hoodie", 0.1], ["formal shoes", "sweatshirt", 0.2], ["formal shoes", "puffer", 0.35],
    ["formal shoes", "denim jacket", 0.2], ["formal shoes", "bomber", 0.3], ["formal shoes", "gilet", 0.35],
    ["formal shoes", "polo", 0.5], ["formal shoes", "shirt", 0.95], ["formal shoes", "coat", 0.9],
    ["loafers", "joggers", 0.1], ["loafers", "hoodie", 0.25], ["loafers", "sweatshirt", 0.45], ["loafers", "chinos", 0.95],
    ["loafers", "trousers", 0.95], ["loafers", "shorts", 0.7], ["loafers", "puffer", 0.45], ["loafers", "polo", 0.9],
    ["loafers", "shirt", 0.9], ["loafers", "t-shirt", 0.6],
    ["trainers", "jeans", 0.9], ["trainers", "joggers", 0.92], ["trainers", "shorts", 0.92], ["trainers", "chinos", 0.82],
    ["trainers", "trousers", 0.55], ["trainers", "coat", 0.7], ["trainers", "t-shirt", 0.88], ["trainers", "hoodie", 0.9],
    ["trainers", "sweatshirt", 0.9],
    ["boots", "jeans", 0.95], ["boots", "chinos", 0.85], ["boots", "trousers", 0.75], ["boots", "joggers", 0.15],
    ["boots", "shorts", 0.1], ["boots", "coat", 0.92], ["boots", "leather jacket", 0.92], ["boots", "jumper", 0.9],
    ["sandals", "jeans", 0.25], ["sandals", "trousers", 0.2], ["sandals", "chinos", 0.35], ["sandals", "joggers", 0.2],
    ["sandals", "shorts", 0.92], ["sandals", "jumper", 0.3], ["sandals", "hoodie", 0.35],
    ["sandals", "coat", 0], ["sandals", "puffer", 0], ["sandals", "jacket", 0.2],
    ["shorts", "coat", 0], ["shorts", "puffer", 0.05], ["shorts", "leather jacket", 0.15], ["shorts", "jumper", 0.45],
    ["shorts", "cardigan", 0.35], ["shorts", "t-shirt", 0.92], ["shorts", "polo", 0.88], ["shorts", "vest", 0.85],
    ["shorts", "shirt", 0.75], ["shorts", "bomber", 0.35],
    ["joggers", "shirt", 0.05], ["joggers", "polo", 0.3], ["joggers", "jumper", 0.4], ["joggers", "cardigan", 0.3],
    ["joggers", "coat", 0.25], ["joggers", "leather jacket", 0.2], ["joggers", "hoodie", 0.92],
    ["joggers", "sweatshirt", 0.9], ["joggers", "t-shirt", 0.85], ["joggers", "denim jacket", 0.4],
    ["trousers", "hoodie", 0.3], ["trousers", "sweatshirt", 0.55], ["trousers", "t-shirt", 0.6], ["trousers", "puffer", 0.5],
    ["trousers", "shirt", 0.95], ["trousers", "jumper", 0.9], ["trousers", "coat", 0.95], ["trousers", "denim jacket", 0.4],
    ["trousers", "vest", 0.2], ["trousers", "gilet", 0.55],
    ["chinos", "shirt", 0.92], ["chinos", "polo", 0.92], ["chinos", "jumper", 0.92], ["chinos", "hoodie", 0.6],
    ["jeans", "t-shirt", 0.9], ["jeans", "hoodie", 0.9], ["jeans", "sweatshirt", 0.92], ["jeans", "jumper", 0.92],
    ["jeans", "shirt", 0.85], ["jeans", "coat", 0.85],
    // Layer over base.
    ["hoodie", "t-shirt", 0.92], ["hoodie", "shirt", 0.25], ["hoodie", "polo", 0.2], ["hoodie", "vest", 0.55],
    ["sweatshirt", "t-shirt", 0.9], ["sweatshirt", "shirt", 0.55], ["sweatshirt", "polo", 0.3], ["sweatshirt", "vest", 0.5],
    ["jumper", "shirt", 0.93], ["jumper", "t-shirt", 0.8], ["jumper", "polo", 0.35], ["jumper", "vest", 0.4],
    ["cardigan", "shirt", 0.88], ["cardigan", "t-shirt", 0.8], ["cardigan", "polo", 0.5], ["cardigan", "vest", 0.2],
    // Outer layer over the rest.
    ["denim jacket", "hoodie", 0.85], ["leather jacket", "hoodie", 0.78], ["coat", "hoodie", 0.6], ["puffer", "hoodie", 0.88],
    ["bomber", "hoodie", 0.5], ["gilet", "t-shirt", 0.45], ["gilet", "vest", 0.1], ["gilet", "polo", 0.45],
    ["coat", "jumper", 0.95], ["coat", "shirt", 0.88], ["coat", "polo", 0.4], ["coat", "t-shirt", 0.65],
    ["leather jacket", "t-shirt", 0.9], ["leather jacket", "jumper", 0.85], ["raincoat", "sandals", 0.2],
    ["vest", "coat", 0.2], ["vest", "puffer", 0.2],
    ["tie", "shirt", 0.95], ["tie", "t-shirt", 0], ["tie", "polo", 0], ["tie", "jeans", 0.3], ["tie", "hoodie", 0],
    ["tie", "blazer", 0.95], ["tie", "jumper", 0.75], ["tie", "sweatshirt", 0], ["tie", "vest", 0],
  ],
};

export const STYLE = {
  /** Share of each piece of evidence. */
  pairs: 0.47, worstPair: 0.28, spread: 0.15, tags: 0.1,
  /** Formality spread that still looks deliberate, and the one that looks like two outfits. */
  spreadFine: 1, spreadBad: 2.2,
  /** Applied when two garments are plainly wrong together, however good the rest is. */
  clashBelow: 0.25, clashFactor: 0.6,
  /** Running shoes with anything that is not sporty or relaxed. */
  sportsShoes: -0.2,
  sharedTag: 0.85, clashingTag: 0.3,
  tagClashes: [["sporty", "classic"], ["sporty", "smart casual"], ["streetwear", "classic"], ["sporty", "workwear"]],
  bothWide: -0.08, bothSlim: -0.04, balancedFit: 0.05, wideUnderSlim: -0.12, matchingSuit: 0.12, brokenSuit: -0.3,
  /** A thick knit does not go under a close-cut jacket. */
  bulkyUnderNeat: -0.5, neatOuter: ["blazer", "denim jacket", "leather jacket", "bomber"] as readonly Kind[],
  /** An accessory only counts when it is actually wrong with something. */
  accessoryWrongBelow: 0.5,
  /** A hoodie or sweatshirt with nothing under it works, but a T-shirt under it is more practical. */
  onlyLayer: { hoodie: -0.06, sweatshirt: -0.02, jumper: -0.02 } as Partial<Record<Kind, number>>,
} as const;

// ---------------------------------------------------------------- colour

export const COLOUR = {
  mean: 0.72, worst: 0.28,
  accents: [0.02, 0.05, -0.1, -0.22] as readonly number[],
  /** Everything one colour, black excepted. */
  uniform: -0.06, matchingSuit: 0.95,
  /** Low enough to count as a clash. */
  patternOnPattern: 0.2, graphicWithPattern: 0.2, denimMatch: 0.2, denimClose: 0.45,
  sharedDetail: 0.03,
} as const;

/** How much each pair of slots is seen together. A base under a second layer mostly disappears. */
export const SEEN_TOGETHER: Record<Slot, Partial<Record<Slot, number>>> = {
  base: { mid: 0.5, outerwear: 0.7, bottom: 1, footwear: 0.3, accessory: 0.12 },
  mid: { outerwear: 0.8, bottom: 1, footwear: 0.3, accessory: 0.12 },
  outerwear: { bottom: 0.9, footwear: 0.3, accessory: 0.12 },
  bottom: { footwear: 0.7, accessory: 0.05 },
  footwear: { accessory: 0.1 },
  accessory: {},
};
export const COVERED_BASE = 0.35;

// ---------------------------------------------------------------- rotation and preference

export const ROTATION = {
  /** How much wearing something again soon matters, and for how many days. */
  soreness: { base: 0.85, mid: 0.55, bottom: 0.45, outerwear: 0.12, footwear: 0.18, accessory: 0.05 } as Record<Slot, number>,
  fadeDays: { base: 6, mid: 4, bottom: 3.5, outerwear: 2, footwear: 2, accessory: 1 } as Record<Slot, number>,
  /** Same clothes again: starts here and halves every `combinationHalfLife` days. */
  combination: 0.4, combinationHalfLife: 10,
  fresh: 0.8, neglected: 1, neglectedDays: 21,
  /** Share of each slot in the average, and how much the most recently worn garment decides on its own. */
  share: { base: 1, mid: 0.8, bottom: 0.7, outerwear: 0.25, footwear: 0.3, accessory: 0 } as Record<Slot, number>,
  worst: 0.5,
} as const;

export const PREFERENCE = {
  /** Days until a lesson counts half. */
  halfLife: 45,
  /** `not_this_item` fades to nothing over this many days. */
  rejectionDays: 14,
  item: 0.12, colourPair: 0.1, kind: 0.04, tag: 0.05,
  dislikedColours: 0.6,
  /** Formality steps per complaint, and the most they add up to. */
  formalityStep: 0.3, formalityMax: 0.7,
  /** Degrees per complaint, and the most they add up to. */
  comfortStep: 1.5, comfortMax: 4,
} as const;
export const LIKING: Partial<Record<FeedbackType, number>> = { like: 1, dislike: -1 };

// ---------------------------------------------------------------- search

export const SEARCH = {
  /** Items kept per slot before combining. */
  keep: { base: 12, mid: 6, outerwear: 7, bottom: 9, footwear: 6, accessory: 12 } as Record<Slot, number>,
  /** Pairs of mid and outer layer kept. */
  layerings: 12,
  /** Shoes tried with every layering, out of those that suit the top and bottom. */
  shoesPerPair: 4,
  /** Outfits that get an accessory and a final look, besides the best of each top and bottom. */
  finalists: 300,
  /** Discourages keeping many of the same type or colour. */
  sameKind: 0.035, sameColour: 0.025,
  /** How different alternatives must be, tried in this order. A new base and a new bottom make 2. */
  difference: [1.8, 1.2, 0.8] as readonly number[],
  slotDifference: { base: 1, mid: 0.8, outerwear: 0.5, bottom: 1, footwear: 0.15, accessory: 0 } as Record<Slot, number>,
  /** Only the base under the same second layer changes. */
  coveredBase: 0.25,
  /** A near-identical replacement (same type and colour) counts this much of a change. */
  lookalike: 0.25,
  /** How much worse an alternative may score than the first. A weak alternative is worse than none. */
  worse: 0.11, extraSeverity: 0.2,
} as const;

export const REASONS = { max: 3, /** A third sentence has to be worth reading. */ thirdFrom: 0.5, warmsUpBy: 6, longName: 40, neglectedDays: 21 } as const;

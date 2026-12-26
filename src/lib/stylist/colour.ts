import type { Slot } from "@/lib/domain/outfit";
import type { COLOURS } from "@/lib/domain/taxonomy";
import { COLOUR, COVERED_BASE, NEUTRAL, SEEN_TOGETHER } from "./config";
import type { Piece } from "./piece";

export type Colour = (typeof COLOURS)[number];

export const NEUTRALS: ReadonlySet<Colour> = new Set<Colour>(["black", "white", "grey", "navy", "beige", "cream", "brown", "tan", "olive"]);
const SOFT: ReadonlySet<Colour> = new Set<Colour>(["blue", "light blue", "burgundy", "green"]);
const BRIGHT: ReadonlySet<Colour> = new Set<Colour>(["red", "orange", "yellow", "pink", "purple"]);
const DENIM_COLOURS: ReadonlySet<Colour> = new Set<Colour>(["blue", "light blue", "navy"]);

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Pairs that differ from the general rules below. */
const KNOWN = new Map<string, number>(([
  ["black", "navy", 0.5], ["black", "brown", 0.42], ["black", "tan", 0.6], ["black", "white", 0.92], ["black", "grey", 0.92],
  ["black", "beige", 0.82], ["black", "cream", 0.88], ["black", "olive", 0.82],
  ["navy", "white", 0.95], ["navy", "cream", 0.95], ["navy", "grey", 0.92], ["navy", "beige", 0.95], ["navy", "tan", 0.93],
  ["navy", "brown", 0.88], ["navy", "olive", 0.76],
  ["grey", "white", 0.88], ["grey", "brown", 0.66], ["grey", "beige", 0.7], ["grey", "olive", 0.78], ["grey", "cream", 0.85],
  ["olive", "white", 0.9], ["olive", "cream", 0.92], ["olive", "beige", 0.88], ["olive", "tan", 0.85], ["olive", "brown", 0.78],
  ["beige", "white", 0.86], ["beige", "cream", 0.75], ["beige", "tan", 0.72], ["beige", "brown", 0.88], ["brown", "cream", 0.92],
  ["brown", "tan", 0.8], ["brown", "white", 0.86], ["tan", "white", 0.88], ["tan", "cream", 0.86], ["white", "cream", 0.6],
  ["light blue", "navy", 0.95], ["light blue", "beige", 0.94], ["light blue", "grey", 0.92], ["light blue", "white", 0.88],
  ["light blue", "brown", 0.88], ["light blue", "tan", 0.9], ["light blue", "black", 0.76], ["light blue", "olive", 0.8],
  ["blue", "white", 0.9], ["blue", "beige", 0.86], ["blue", "tan", 0.87], ["blue", "grey", 0.84], ["blue", "navy", 0.72],
  ["blue", "black", 0.66], ["blue", "brown", 0.84], ["blue", "cream", 0.88], ["blue", "olive", 0.62], ["blue", "light blue", 0.78],
  ["burgundy", "navy", 0.92], ["burgundy", "grey", 0.92], ["burgundy", "beige", 0.88], ["burgundy", "cream", 0.9],
  ["burgundy", "black", 0.82], ["burgundy", "olive", 0.68], ["burgundy", "brown", 0.65], ["burgundy", "pink", 0.6],
  ["burgundy", "light blue", 0.78], ["burgundy", "blue", 0.6],
  ["green", "beige", 0.9], ["green", "cream", 0.9], ["green", "navy", 0.85], ["green", "white", 0.86], ["green", "olive", 0.45],
  ["green", "brown", 0.82], ["green", "tan", 0.86], ["green", "grey", 0.8], ["green", "black", 0.76], ["green", "blue", 0.5],
  ["green", "light blue", 0.55],
  ["pink", "navy", 0.88], ["pink", "grey", 0.88], ["pink", "white", 0.85], ["pink", "light blue", 0.72], ["pink", "beige", 0.78],
  ["red", "navy", 0.82], ["red", "burgundy", 0.35], ["red", "pink", 0.3], ["red", "green", 0.15], ["red", "white", 0.82],
  ["orange", "navy", 0.8], ["yellow", "navy", 0.82], ["orange", "brown", 0.5], ["red", "brown", 0.5],
] as [Colour, Colour, number][]).map(([a, b, value]) => [pairKey(a, b), value]));

/** Shoes and belts follow other habits: black shoes under navy trousers are normal, brown with black is not. */
const SHOE_WITH = new Map<string, number>([
  ["black>navy", 0.78], ["black>brown", 0.5], ["brown>black", 0.4], ["tan>black", 0.45], ["black>beige", 0.62], ["black>tan", 0.6],
  ["brown>navy", 0.95], ["tan>navy", 0.95], ["brown>grey", 0.85], ["navy>black", 0.45],
]);

export function colourPair(a: Colour, b: Colour): number {
  if (a === "multicolour" || b === "multicolour") {
    const other = a === "multicolour" ? b : a;
    return NEUTRALS.has(other) ? 0.75 : 0.35;
  }
  if (a === b) {
    if (a === "black") return 0.84;
    if (NEUTRALS.has(a)) return a === "white" || a === "beige" || a === "cream" ? 0.58 : a === "olive" || a === "tan" ? 0.5 : 0.66;
    return BRIGHT.has(a) ? 0.3 : 0.45;
  }
  const known = KNOWN.get(pairKey(a, b));
  if (known !== undefined) return known;
  const neutral = NEUTRALS.has(a) || NEUTRALS.has(b);
  if (neutral) return NEUTRALS.has(a) && NEUTRALS.has(b) ? 0.8 : SOFT.has(a) || SOFT.has(b) ? 0.8 : 0.72;
  return BRIGHT.has(a) && BRIGHT.has(b) ? 0.1 : 0.32;
}

export const isPatterned = (piece: Piece): boolean => {
  const { pattern } = piece.item;
  return pattern !== null && pattern !== "plain" && pattern !== "textured" && pattern !== "other";
};

const small = (piece: Piece) => piece.home === "accessory" || piece.home === "footwear";
const isDenimBlue = (piece: Piece) => piece.denim && piece.item.main_colour !== null && DENIM_COLOURS.has(piece.item.main_colour);

/** Jacket and trousers of the same suit, going by their names and colour. */
export const isSuit = (a: Piece, b: Piece): boolean => a.suit && b.suit && a.home !== b.home
  && a.item.main_colour !== null && a.item.main_colour === b.item.main_colour;

/** 0..1, how well two garments sit together by colour and pattern. */
export function colourMatch(a: Piece, b: Piece): number {
  const ca = a.item.main_colour;
  const cb = b.item.main_colour;
  let value = NEUTRAL;
  if (isSuit(a, b)) {
    value = COLOUR.matchingSuit;
  } else if (ca !== null && cb !== null) {
    if (a.home === "footwear" || b.home === "footwear") {
      const [shoe, other] = a.home === "footwear" ? [a, b] : [b, a];
      value = SHOE_WITH.get(`${shoe.item.main_colour}>${other.item.main_colour}`) ?? colourPair(ca, cb);
      if (ca === cb) value = Math.max(value, 0.78);
      if (isDenimBlue(other)) value = Math.max(value, 0.8);
    } else if (isDenimBlue(a) || isDenimBlue(b)) {
      const [denim, other] = isDenimBlue(a) ? [a, b] : [b, a];
      if (isDenimBlue(other)) value = ca === cb ? COLOUR.denimMatch : COLOUR.denimClose;
      else if (other.item.main_colour === "black") value = 0.84;
      else if (other.item.main_colour === "blue") value = 0.62;
      else if (other.item.main_colour === "navy") value = denim.item.main_colour === "navy" ? 0.6 : 0.8;
      else if (other.item.main_colour === "light blue") value = denim.item.main_colour === "light blue" ? 0.45 : 0.8;
      else value = Math.max(colourPair(ca, cb), NEUTRALS.has(other.item.main_colour!) ? 0.86 : 0);
    } else {
      value = colourPair(ca, cb);
    }
    if (a.item.secondary_colours.includes(cb) || b.item.secondary_colours.includes(ca)) value = Math.min(1, value + COLOUR.sharedDetail);
  }
  if (!small(a) && !small(b) && isPatterned(a) && isPatterned(b)) {
    value *= a.loud || b.loud ? COLOUR.graphicWithPattern : COLOUR.patternOnPattern;
  } else if (isPatterned(a) && isPatterned(b)) {
    value *= 0.8;
  }
  return value;
}

/** Stands out against neutrals. Blue denim does not. */
export function isAccent(piece: Piece): boolean {
  const { main_colour } = piece.item;
  return main_colour !== null && main_colour !== "light blue" && !NEUTRALS.has(main_colour) && !isDenimBlue(piece);
}

/** A 0..1 score with its weakest pair. */
export interface Judged { score: number; worst: number }

export interface Placed { slot: Slot; piece: Piece }

/** 0..1 for the whole outfit. `match` is the (cached) pair score. */
export function colourHarmony(placed: readonly Placed[], match: (a: Piece, b: Piece) => number): Judged {
  const covered = placed.some((p) => p.slot === "mid");
  let sum = 0;
  let weights = 0;
  let worst = 1;
  let accents = 0;
  let large = 0;
  let uniform: string | null | undefined;
  for (let i = 0; i < placed.length; i += 1) {
    const { slot, piece } = placed[i];
    const hidden = covered && slot === "base";
    if (slot !== "accessory" && !hidden) {
      if (isAccent(piece)) accents += 1;
      if (slot !== "footwear") {
        large += 1;
        uniform = uniform === undefined || uniform === piece.item.main_colour ? piece.item.main_colour : null;
      }
    }
    for (let j = i + 1; j < placed.length; j += 1) {
      const other = placed[j];
      let weight = SEEN_TOGETHER[slot][other.slot] ?? 0;
      if (hidden && other.slot !== "mid") weight *= COVERED_BASE;
      if (weight === 0) continue;
      const value = match(piece, other.piece);
      sum += value * weight;
      weights += weight;
      if (weight >= 0.45 && value < worst) worst = value;
    }
  }
  if (weights === 0) return { score: NEUTRAL, worst: 1 };
  let score = COLOUR.mean * (sum / weights) + COLOUR.worst * worst + COLOUR.accents[Math.min(accents, 3)];
  const suited = placed.some(({ slot, piece }) => slot === "outerwear" && placed.some((p) => p.slot === "bottom" && isSuit(piece, p.piece)));
  if (large > 1 && uniform && uniform !== "black" && !suited) score += COLOUR.uniform;
  return { score: Math.min(1, Math.max(0, score)), worst };
}

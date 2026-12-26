import {
  outfitKey, SLOTS, type OutfitItems, type ScorePart, type StylistInput,
} from "@/lib/domain/outfit";
import type { SEASONS } from "@/lib/domain/taxonomy";
import { colourHarmony, colourMatch, isPatterned, isSuit, type Placed } from "./colour";
import { conditionsFor, type Conditions } from "./conditions";
import {
  CLASH, DAILY_VARIATION, DISLIKED_COMBINATION_PENALTY, NEUTRAL, OCCASION, OCCASION_RULES, REJECTED_ITEM_PENALTY, WEATHER,
  WEATHER_TOUCHES, WEIGHTS,
} from "./config";
import { learn, overexposed, preferenceScore, rejection, rotationScore, type Learned } from "./learning";
import { isUsable, toPiece, type Piece } from "./piece";
import { blazerIsDress, brokenRules, coldLimit, warmthOf, type Broken, type RuleContext, type Warmth } from "./rules";
import { styleCoherence, styleMatch, tagMatch } from "./style";

/** Everything worked out once per request. */
export interface Context extends RuleContext {
  input: StylistInput;
  pieces: ReadonlyMap<string, Piece>;
  /** Ready, available and categorised. */
  usable: Piece[];
  learned: Learned;
  conditions: Conditions;
  seasons: ReadonlySet<string>;
  colour: (a: Piece, b: Piece) => number;
  style: (a: Piece, b: Piece) => number;
  tags: (a: Piece, b: Piece) => number | null;
  /** Occasion fit per garment, filled in as needed. */
  fits: number[];
}

export interface Assessment {
  key: string;
  parts: Record<ScorePart, number>;
  broken: Broken[];
  severity: number;
  /** Ranking value among outfits of the same severity. */
  total: number;
  /** 0..1, already reduced for broken rules. */
  score: number;
  warmth: Warmth;
}

/** Remembers a symmetric pair score. The same few pairs come back in thousands of combinations. */
function cached<T>(compute: (a: Piece, b: Piece) => T): (a: Piece, b: Piece) => T {
  const rows: (T | undefined)[][] = [];
  return (a, b) => {
    const [low, high] = a.index < b.index ? [a, b] : [b, a];
    const row = (rows[low.index] ??= []);
    let value = row[high.index];
    if (value === undefined) {
      value = compute(low, high);
      row[high.index] = value;
    }
    return value;
  };
}

/** Seasons that make sense for the temperatures. */
function seasonsFor({ low, high }: Conditions): Set<(typeof SEASONS)[number]> {
  const middle = (low + high) / 2;
  if (middle >= 20) return new Set(["summer"]);
  if (middle >= 14) return new Set(["spring", "summer", "autumn"]);
  return new Set(middle >= 8 ? ["spring", "autumn", "winter"] : ["autumn", "winter"]);
}

export function createContext(input: StylistInput): Context {
  // Order must not matter, so the same wardrobe gives the same answer however the database returned it.
  const items = [...new Map(input.items.map((item) => [item.id, item])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  const all = items.flatMap((item, index) => toPiece(item, index) ?? []);
  const pieces = new Map(all.map((piece) => [piece.id, piece]));
  const learned = learn(input, pieces);
  const conditions = conditionsFor(input.weather, input.day, learned.comfortShift);
  const usable = all.filter((piece) => isUsable(piece.item));
  return {
    input, pieces, usable, learned, conditions, occasion: input.occasion, weather: input.weather,
    ownsBlazer: usable.some((piece) => piece.kind === "blazer"),
    seasons: seasonsFor(conditions),
    colour: cached(colourMatch), style: cached(styleMatch), tags: cached(tagMatch), fits: [],
  };
}

/** The outfit's garments in slot order. Ids that are not in the wardrobe are left out. */
export function place(context: Context, items: OutfitItems): Placed[] {
  return SLOTS.flatMap((slot) => {
    const piece = items[slot] ? context.pieces.get(items[slot]) : undefined;
    return piece ? [{ slot, piece }] : [];
  });
}

export const toItems = (placed: readonly Placed[]): OutfitItems =>
  Object.fromEntries(placed.map(({ slot, piece }) => [slot, piece.id]));

const bell = (value: number) => Math.exp(-value * value);
const unit = (value: number) => Math.min(1, Math.max(0, value));

/** 0..1, how well one garment suits the occasion. */
export const occasionFit = (context: Context, piece: Piece): number => (context.fits[piece.index] ??= fitFor(context, piece));

function fitFor(context: Context, piece: Piece): number {
  const { occasion, learned } = context;
  const rule = OCCASION_RULES[occasion];
  let value = piece.formality === null ? NEUTRAL
    : OCCASION.floor + (1 - OCCASION.floor) * bell((piece.formality - rule.target - learned.formalityShift) / OCCASION.width);
  if (piece.kind) {
    if (rule.favour.includes(piece.kind)) value += OCCASION.favour;
    if (rule.avoid.includes(piece.kind)) value -= OCCASION.avoid;
  }
  if (OCCASION.quiet.includes(occasion)) {
    if (piece.loud) value -= OCCASION.loudPattern;
    else if (piece.item.formality === "casual" && isPatterned(piece)) value += OCCASION.casualPattern;
  }
  if (occasion === "gym") {
    if (piece.sporty) value += OCCASION.sportsGear;
    else if (piece.kind === "trainers" && (piece.item.formality === "smart casual" || /leather/i.test(piece.item.material ?? ""))) {
      value += OCCASION.smartTrainersAtGym;
    }
  } else {
    if (piece.special) value -= OCCASION.avoid;
    else if (piece.sporty && piece.kind !== "joggers") value += OCCASION.sportsGearElsewhere;
    if ((occasion === "formal event" || occasion === "meeting") && piece.home === "mid" && piece.item.warmth === "heavy") value += OCCASION.thickKnitAtFormal;
    if (occasion === "formal event" && (isPatterned(piece) || (piece.home === "outerwear" && piece.item.pattern === "textured"))) value += OCCASION.patternAtFormal;
  }
  return unit(value);
}

function occasionScore(context: Context, placed: readonly Placed[]): number {
  const { target } = OCCASION_RULES[context.occasion];
  let sum = 0;
  let count = 0;
  let worst = 1;
  let formality = 0;
  let known = 0;
  for (const { slot, piece } of placed) {
    if (slot === "accessory") continue;
    const value = occasionFit(context, piece);
    sum += value;
    count += 1;
    worst = Math.min(worst, value);
    if (piece.formality !== null) {
      formality += piece.formality;
      known += 1;
    }
  }
  if (count === 0) return NEUTRAL;
  const whole = known ? bell((formality / known - target - context.learned.formalityShift) / OCCASION.outfitWidth) : NEUTRAL;
  const outer = placed.find((p) => p.slot === "outerwear")?.piece;
  const bottom = placed.find((p) => p.slot === "bottom")?.piece;
  const suit = context.occasion === "formal event" && outer && bottom && isSuit(outer, bottom) ? OCCASION.fullSuit : 0;
  return unit(suit + OCCASION.share.items * (sum / count) + OCCASION.share.worst * worst + OCCASION.share.whole * whole);
}

/** Comfort over the whole range, plus rain, wind and snow. Also used for one or two pieces on their own. */
export function weatherScore(context: Context, placed: readonly Placed[], warmth: Warmth): number {
  const { low, high, wet, maybeWet, snow, windy } = context.conditions;
  const outer = placed.find((p) => p.slot === "outerwear")?.piece;
  const footwear = placed.find((p) => p.slot === "footwear")?.piece;
  const cold = Math.max(0, warmth.all - low - WEATHER.coldSlack - (coldLimit(context.occasion) - WEATHER.coldLimit));
  const hot = Math.max(0, high - warmth.stripped - WEATHER.hotSlack);
  const dressy = outer?.kind === "blazer" && blazerIsDress(context.occasion, high);
  const over = dressy ? 0 : Math.max(0, low - warmth.all - WEATHER.overdressedSlack);
  let value = bell(cold / WEATHER.coldWidth) * bell(hot / WEATHER.hotWidth) * bell(over / WEATHER.overdressedWidth);
  if (!dressy) value -= warmth.carried * WEATHER.carrying;
  const cover = outer?.rainCover ?? 0;
  if (wet) value *= WEATHER_TOUCHES.wetWithoutCover + (1 - WEATHER_TOUCHES.wetWithoutCover) * cover;
  else if (maybeWet) value *= WEATHER_TOUCHES.maybeWetWithoutCover + (1 - WEATHER_TOUCHES.maybeWetWithoutCover) * cover;
  if (outer?.kind === "raincoat" && !wet && !maybeWet) {
    value *= windy ? WEATHER_TOUCHES.raincoatForWind : WEATHER_TOUCHES.raincoatWhenDry;
  }
  if (windy && low < 18 && cover < 0.3) value *= WEATHER_TOUCHES.windWithoutShell;
  if (footwear) {
    const boots = footwear.kind === "boots";
    if (snow && !boots) value *= WEATHER_TOUCHES.snowWithoutBoots;
    if (wet && boots) value *= WEATHER_TOUCHES.wetWithBoots;
    if (boots && high >= 25) value *= WEATHER_TOUCHES.bootsInHeat;
  }
  for (const { piece } of placed) {
    const { seasons } = piece.item;
    if (seasons.length > 0 && !seasons.some((season) => context.seasons.has(season))) value *= WEATHER_TOUCHES.wrongSeason;
    if (piece.item.warmth === "heavy" && high >= WEATHER.mildFrom && piece.home !== "accessory") value *= WEATHER_TOUCHES.heavyInMildWeather;
  }
  return unit(value);
}

/** Small stable number 0..1 from the day and a garment. */
export function daily(day: string, id: string): number {
  let hash = 2166136261;
  for (const char of `${day}:${id}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function assess(context: Context, placed: readonly Placed[], withKey = true): Assessment {
  const { learned, conditions } = context;
  // Joining ids thousands of times is slow, so the search leaves it out unless a past outfit has to be recognised.
  const key = withKey || learned.lastWornTogether.size > 0 || learned.dislikedTogether.size > 0 ? outfitKey(toItems(placed)) : "";
  const warmth = warmthOf(placed, conditions.high);
  const broken = brokenRules(context, placed, warmth);
  const severity = broken.reduce((sum, rule) => sum + rule.severity, 0);
  const comfort = weatherScore(context, placed, warmth);
  const colour = colourHarmony(placed, context.colour);
  const style = styleCoherence(placed, context.style, context.tags);
  const parts: Record<ScorePart, number> = {
    // Without a forecast this part says nothing, though the time of year still quietly breaks ties below.
    weather: conditions.forecast ? comfort : 0.5,
    occasion: occasionScore(context, placed),
    colour: colour.score,
    style: style.score,
    rotation: rotationScore(placed, key, learned),
    preference: preferenceScore(placed, learned),
  };
  const others = WEIGHTS.occasion * parts.occasion + WEIGHTS.colour * parts.colour + WEIGHTS.style * parts.style
    + WEIGHTS.rotation * parts.rotation + WEIGHTS.preference * parts.preference;
  let total = conditions.forecast ? others + WEIGHTS.weather * comfort
    : (1 - WEATHER.typicalWeight) * (others / (1 - WEIGHTS.weather)) + WEATHER.typicalWeight * comfort;
  if (Math.min(style.worst, colour.worst) <= CLASH.below) total -= CLASH.penalty;
  const pushBack = rejection(placed, key, learned);
  total -= REJECTED_ITEM_PENALTY * pushBack.item + DISLIKED_COMBINATION_PENALTY * pushBack.combination;
  total -= overexposed(placed, learned);
  let variation = 0;
  let varied = 0;
  for (const { slot, piece } of placed) {
    if (slot !== "base" && slot !== "mid" && slot !== "bottom") continue;
    variation += daily(context.input.day, piece.id);
    varied += 1;
  }
  if (varied) total += DAILY_VARIATION * (variation / varied - 0.5);
  return { key, parts, broken, severity, total, score: unit(total) / (1 + severity), warmth };
}

export const order = (a: Assessment, b: Assessment): number =>
  Math.abs(a.severity - b.severity) > 1e-9 ? a.severity - b.severity : b.total - a.total || (a.key < b.key ? -1 : Number(a.key > b.key));


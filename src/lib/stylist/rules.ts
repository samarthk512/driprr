import type { Occasion, Slot, WeatherSummary } from "@/lib/domain/outfit";
import { OCCASION_RULES, SEVERITY, WEATHER, type Kind } from "./config";
import type { Placed } from "./colour";
import { comfortableAt, type Conditions } from "./conditions";
import { insulationOf, type Piece } from "./piece";

/** A hard rule this outfit does not meet. The wording lives in compromises.ts. */
export type Broken =
  | { rule: "unsuitable" | "casualItem" | "casualOuter"; severity: number; piece: Piece; slot: Slot }
  | { rule: "blazerMissing" | "noOuterwear" | "tooCold" | "noRainCover"; severity: number }
  | { rule: "blazerUnderCoat" | "bareInCold" | "tooHot" | "needlessLayer" | "heavyOnMildDay" | "badInRain" | "notForSnow";
    severity: number; piece: Piece };

export interface RuleContext {
  occasion: Occasion;
  conditions: Conditions;
  weather: WeatherSummary | null;
  /** The wardrobe has a blazer that could be worn. */
  ownsBlazer: boolean;
}

const has = (kinds: readonly Kind[], kind: Kind) => kinds.includes(kind);

/** The garment on its own against the minimum for the occasion: 0 when it passes. */
export function occasionFault(piece: Piece, slot: Slot, occasion: Occasion, conditions: Conditions): Broken | null {
  const rule = OCCASION_RULES[occasion];
  const { kind, item } = piece;
  const unsuitable: Broken = { rule: "unsuitable", severity: SEVERITY.occasion, piece, slot };
  const hot = conditions.forecast && conditions.high >= 24;
  if (piece.special) {
    return (occasion === "casual" || occasion === "travel") && hot && conditions.high >= 26 ? null : unsuitable;
  }
  if (slot === "accessory") return null;
  if (rule.sporty === "barred" && piece.sporty === true) return unsuitable;
  if (kind !== null) {
    if (has(rule.bar, kind)) return unsuitable;
    if ((occasion === "date" || occasion === "party") && (kind === "shorts" || kind === "sandals") && !hot) return unsuitable;
    if (occasion === "gym" && kind === "shorts" && piece.tailored) return { ...unsuitable, severity: SEVERITY.tailoredShortsAtGym };
    const allowed = rule.allow?.[slot];
    if (allowed && !has(allowed, kind)) {
      const smartTrainers = occasion === "meeting" && kind === "trainers" && (item.formality === "smart casual" || item.formality === "formal");
      const sportsVersion = occasion === "gym" && piece.sporty === true && kind !== "shirt" && kind !== "jeans";
      // Any coat is better than none on the way to the gym.
      if (!smartTrainers && !sportsVersion) return occasion === "gym" && slot === "outerwear" ? { ...unsuitable, severity: SEVERITY.coatAtGym } : unsuitable;
    }
  }
  if (occasion === "gym") {
    if (item.formality === "formal" || (item.formality === "smart casual" && slot !== "footwear")) return unsuitable;
    if (slot === "bottom" && piece.tailored) return unsuitable;
  }
  if (rule.noCasual && item.formality === "casual" && (slot === "base" || slot === "bottom" || slot === "footwear")) {
    return { rule: "casualItem", severity: SEVERITY.casualItem, piece, slot };
  }
  if (occasion === "formal event" && slot === "outerwear" && (kind === "puffer" || kind === "raincoat" || kind === "jacket")) {
    return { rule: "casualOuter", severity: SEVERITY.casualOuterAtFormal, piece, slot };
  }
  return null;
}

/** A blazer is part of the outfit here, not a layer against the cold. */
export const blazerIsDress = (occasion: Occasion, high: number): boolean =>
  occasion === "formal event" || (occasion === "meeting" && high <= WEATHER.meetingBlazerUpTo);

/** How far short of comfort still counts as dressed for the cold. A suit or a short trip to the gym gets more room. */
export const coldLimit = (occasion: Occasion): number => WEATHER.coldLimitFor[occasion] ?? WEATHER.coldLimit;

export interface Warmth {
  /** Comfortable temperature with everything on, and with every layer off that can come off. */
  all: number;
  stripped: number;
  /** Insulation that would have to be carried on the warmest hour. */
  carried: number;
}

export function warmthOf(placed: readonly Placed[], high: number): Warmth {
  let total = 0;
  let mid = 0;
  let outer = 0;
  for (const { slot, piece } of placed) {
    const value = insulationOf(piece, slot);
    total += value;
    if (slot === "mid") mid = value;
    else if (slot === "outerwear") outer = value;
    else if (slot === "accessory") outer += value;
  }
  const all = comfortableAt(total);
  // Take off as little as the warmest hour asks for, the outer layer first.
  const steps = [0, outer, mid, outer + mid].filter((off, i) => i === 0 || off > 0).sort((a, b) => a - b);
  const off = steps.find((step) => comfortableAt(total - step) >= high - WEATHER.hotSlack) ?? steps.at(-1)!;
  return { all, stripped: comfortableAt(total - off), carried: off };
}

export function brokenRules(context: RuleContext, placed: readonly Placed[], warmth: Warmth): Broken[] {
  const { occasion, conditions } = context;
  const broken: Broken[] = [];
  let outer: Piece | undefined;
  let mid: Piece | undefined;
  for (const { slot, piece } of placed) {
    if (slot === "outerwear") outer = piece;
    if (slot === "mid") mid = piece;
    const fault = occasionFault(piece, slot, occasion, conditions);
    if (fault) broken.push(fault);
  }

  const { low, high, wet, snow, forecast } = conditions;
  const coldOut = forecast && (low <= WEATHER.outerwearBelow || wet);
  if (occasion === "formal event" && context.ownsBlazer && outer?.kind !== "blazer") {
    if (outer && coldOut) broken.push({ rule: "blazerUnderCoat", severity: SEVERITY.blazerUnderCoat, piece: outer });
    else if (!outer || outer.kind !== null) broken.push({ rule: "blazerMissing", severity: SEVERITY.blazerMissing });
  }
  if (!forecast) return broken;

  // Cold.
  const mild = occasion === "gym" ? SEVERITY.coldAtGym : 1;
  const hoodieWillDo = occasion === "gym" && warmth.all - low <= WEATHER.gymHoodieUpTo;
  if (low <= WEATHER.outerwearBelow && !outer && !hoodieWillDo) broken.push({ rule: "noOuterwear", severity: mild * SEVERITY.noOuterwear });
  const short = warmth.all - low - coldLimit(occasion);
  if (short > 0) broken.push({ rule: "tooCold", severity: mild * SEVERITY.tooColdStep * Math.ceil(short / WEATHER.degreesPerStep) });
  for (const { piece } of placed) {
    const bare = (piece.kind === "shorts" && high < WEATHER.shortsFrom) || (piece.kind === "sandals" && high < WEATHER.sandalsFrom);
    // Shorts are what people train in, so on a cold day they only lose to joggers.
    if (bare) broken.push({ rule: "bareInCold", severity: mild * SEVERITY.bareInCold, piece });
  }

  // Heat.
  const dressy = outer?.kind === "blazer" && blazerIsDress(occasion, high);
  const shell = outer !== undefined && wet && outer.rainCover >= WEATHER.rainCover;
  if (low >= WEATHER.noMidFrom) {
    if (mid) broken.push({ rule: "needlessLayer", severity: SEVERITY.needlessLayer, piece: mid });
    if (outer && !dressy && !shell) broken.push({ rule: "needlessLayer", severity: SEVERITY.needlessLayer, piece: outer });
  } else if (low - warmth.all > WEATHER.overdressedLimit && (mid ?? outer) && !dressy) {
    broken.push({ rule: "needlessLayer", severity: SEVERITY.needlessLayer, piece: (mid ?? outer)! });
  }
  const tooWarm = high - warmth.stripped - WEATHER.hotLimit;
  if (tooWarm > 0) {
    const heaviest = placed.filter((p) => p.slot === "base" || p.slot === "bottom")
      .reduce<Placed | null>((top, p) => (top && excess(top) >= excess(p) ? top : p), null);
    if (heaviest) {
      broken.push({ rule: "tooHot", severity: SEVERITY.tooHotStep * Math.ceil(tooWarm / WEATHER.degreesPerStep), piece: heaviest.piece });
    }
  }
  if (outer && high >= WEATHER.heavyOuterFrom && low >= WEATHER.heavyStillOkBelow
    && insulationOf(outer, "outerwear") >= WEATHER.heavyInsulation) {
    broken.push({ rule: "heavyOnMildDay", severity: SEVERITY.heavyOnMildDay, piece: outer });
  }

  // Rain and snow.
  if (wet) {
    if (!outer || outer.rainCover < WEATHER.rainCover) broken.push({ rule: "noRainCover", severity: SEVERITY.noRainCover });
    for (const { slot, piece } of placed) {
      if (piece.kind === "sandals" || (piece.suede && (slot === "footwear" || slot === "outerwear"))) {
        broken.push({ rule: "badInRain", severity: SEVERITY.badInRain, piece });
      } else if (snow && slot === "footwear" && piece.kind !== null && piece.kind !== "boots") {
        broken.push({ rule: "notForSnow", severity: SEVERITY.notForSnow, piece });
      }
    }
  }
  return broken;
}

/** Insulation beyond the lightest thing people wear in that place, to name what makes an outfit hot. */
const excess = ({ slot, piece }: Placed) => insulationOf(piece, slot) - 0.1;

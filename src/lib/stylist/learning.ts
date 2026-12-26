import type { FeedbackSignal, StylistInput } from "@/lib/domain/outfit";
import { LIKING, OVEREXPOSED, PREFERENCE, ROTATION } from "./config";
import type { Placed } from "./colour";
import type { Piece } from "./piece";

/** What wears and feedback say, faded to the day being planned. */
export interface Learned {
  /** Days since each garment was last worn. Absent when there is no record. */
  lastWorn: ReadonlyMap<string, number>;
  /** Days since exactly these clothes were worn, by outfit key. */
  lastWornTogether: ReadonlyMap<string, number>;
  /** 0..1 per garment the user did not want, fading to nothing. */
  rejected: ReadonlyMap<string, number>;
  /** 0..1 per outfit key the user disliked. */
  dislikedTogether: ReadonlyMap<string, number>;
  likes: { items: Map<string, number>; colours: Map<string, number>; kinds: Map<string, number>; tags: Map<string, number> };
  /** 0..1 per garment: how much the last few days of suggestions leaned on it. */
  exposure: ReadonlyMap<string, number>;
  /** Added to the formality an occasion aims for. */
  formalityShift: number;
  /** Degrees the user runs warm (positive) or cold (negative). */
  comfortShift: number;
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
/** Whole days from `day` to `today`, never negative: a neighbouring time zone may already be on tomorrow. */
export const daysSince = (day: string, today: string): number => Math.max(0, Math.round(dayNumber(today) - dayNumber(day)));

export const keyOf = (ids: readonly string[]): string => [...ids].sort().join("+");
export const colourKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);

export function learn(input: StylistInput, pieces: ReadonlyMap<string, Piece>): Learned {
  const lastWorn = new Map<string, number>();
  const lastWornTogether = new Map<string, number>();
  const closest = (map: Map<string, number>, key: string, days: number) => {
    if (days < (map.get(key) ?? Infinity)) map.set(key, days);
  };
  for (const wear of input.wears) {
    const days = daysSince(wear.day, input.day);
    for (const id of wear.item_ids) closest(lastWorn, id, days);
    closest(lastWornTogether, keyOf(wear.item_ids), days);
  }

  const times = new Map<string, number>();
  for (const { item_ids, day } of input.shown ?? []) {
    for (const id of item_ids) add(times, id, OVEREXPOSED.fade ** daysSince(day, input.day));
  }
  const exposure = new Map([...times].map(([id, count]) => [id, count / (count + OVEREXPOSED.halfAt)]));

  const rejected = new Map<string, number>();
  const dislikedTogether = new Map<string, number>();
  const likes: Learned["likes"] = { items: new Map(), colours: new Map(), kinds: new Map(), tags: new Map() };
  let formalityShift = 0;
  let comfortShift = 0;
  for (const signal of input.feedback) {
    const days = daysSince(signal.day, input.day);
    const force = 0.5 ** (days / PREFERENCE.halfLife);
    const worn = signal.item_ids.flatMap((id) => pieces.get(id) ?? []);
    switch (signal.type) {
      case "like":
      case "dislike": {
        const by = LIKING[signal.type]! * force;
        for (const id of new Set(signal.item_ids)) add(likes.items, id, by * PREFERENCE.item);
        for (const kind of new Set(worn.flatMap((p) => p.kind ?? []))) add(likes.kinds, kind, by * PREFERENCE.kind);
        for (const tag of new Set(worn.flatMap((p) => p.item.style_tags))) add(likes.tags, tag, by * PREFERENCE.tag);
        for (const pair of colourPairsOf(worn)) add(likes.colours, pair, by * PREFERENCE.colourPair);
        if (signal.type === "dislike") {
          const key = keyOf(signal.item_ids);
          dislikedTogether.set(key, Math.max(force, dislikedTogether.get(key) ?? 0));
        }
        break;
      }
      case "dislike_colours":
        for (const pair of colourPairsOf(worn)) add(likes.colours, pair, -force * PREFERENCE.dislikedColours);
        break;
      case "too_formal":
      case "too_casual":
        if (signal.occasion === input.occasion) {
          formalityShift += (signal.type === "too_formal" ? -1 : 1) * force * PREFERENCE.formalityStep;
        }
        break;
      case "too_warm": comfortShift += force * PREFERENCE.comfortStep; break;
      case "too_cold": comfortShift -= force * PREFERENCE.comfortStep; break;
      case "not_this_item":
        if (signal.item_id) {
          const left = Math.max(0, 1 - days / PREFERENCE.rejectionDays);
          if (left > 0) rejected.set(signal.item_id, Math.max(left, rejected.get(signal.item_id) ?? 0));
        }
        break;
    }
  }
  return {
    lastWorn, lastWornTogether, exposure, rejected, dislikedTogether, likes,
    formalityShift: clamp(formalityShift, PREFERENCE.formalityMax),
    comfortShift: clamp(comfortShift, PREFERENCE.comfortMax),
  };
}

/** Different main colours worn together. Accessories are too small to have caused the verdict. */
function colourPairsOf(worn: readonly Piece[]): Set<string> {
  const colours = [...new Set(worn.filter((p) => p.home !== "accessory").flatMap((p) => p.item.main_colour ?? []))];
  return new Set(colours.flatMap((a, i) => colours.slice(i + 1).map((b) => colourKey(a, b))));
}

export function rotationScore(placed: readonly Placed[], key: string, learned: Learned): number {
  let sum = 0;
  let shares = 0;
  let worst = 1;
  for (const { slot, piece } of placed) {
    const share = ROTATION.share[slot];
    if (share === 0) continue;
    const value = freshness(piece, slot, learned);
    sum += value * share;
    shares += share;
    worst = Math.min(worst, value);
  }
  if (shares === 0) return ROTATION.fresh;
  const score = (1 - ROTATION.worst) * (sum / shares) + ROTATION.worst * worst;
  const together = learned.lastWornTogether.get(key);
  const repeated = together === undefined ? 0 : ROTATION.combination * 0.5 ** (together / ROTATION.combinationHalfLife);
  return Math.max(0, score - repeated);
}

/** Taken off the total so that the same few favourites do not fill every outfit. */
export function overexposed(placed: readonly Placed[], learned: Learned): number {
  if (learned.exposure.size === 0) return 0;
  return placed.reduce((sum, { slot, piece }) => sum + OVEREXPOSED.most[slot] * (learned.exposure.get(piece.id) ?? 0), 0);
}

export function freshness(piece: Piece, slot: Placed["slot"], learned: Learned): number {
  const days = learned.lastWorn.get(piece.id);
  if (days === undefined) return ROTATION.fresh;
  if (days >= ROTATION.neglectedDays) return ROTATION.neglected;
  return ROTATION.fresh * (1 - ROTATION.soreness[slot] * Math.exp(-days / ROTATION.fadeDays[slot]));
}

/** What the garment itself has earned, without the company it is in. */
export function liking(piece: Piece, learned: Learned): number {
  const { items, kinds, tags } = learned.likes;
  let value = items.get(piece.id) ?? 0;
  if (piece.kind) value += kinds.get(piece.kind) ?? 0;
  for (const tag of piece.item.style_tags) value += tags.get(tag) ?? 0;
  return value;
}

export function preferenceScore(placed: readonly Placed[], learned: Learned): number {
  let value = 0;
  for (let i = 0; i < placed.length; i += 1) {
    const { piece } = placed[i];
    value += liking(piece, learned);
    if (learned.likes.colours.size === 0 || piece.home === "accessory" || !piece.item.main_colour) continue;
    for (let j = i + 1; j < placed.length; j += 1) {
      const other = placed[j].piece;
      if (other.home === "accessory" || !other.item.main_colour) continue;
      value += learned.likes.colours.get(colourKey(piece.item.main_colour, other.item.main_colour)) ?? 0;
    }
  }
  return 0.5 + 0.5 * Math.tanh(value);
}

/** Total push back for garments and combinations the user turned down recently, each 0..1. */
export function rejection(placed: readonly Placed[], key: string, learned: Learned): { item: number; combination: number } {
  let item = 0;
  if (learned.rejected.size > 0) for (const { piece } of placed) item += learned.rejected.get(piece.id) ?? 0;
  return { item, combination: learned.dislikedTogether.get(key) ?? 0 };
}

export const likedTogether = (feedback: readonly FeedbackSignal[], ids: ReadonlySet<string>): string[] | null => {
  const likes = feedback.filter((f) => f.type === "like").map((f) => f.item_ids.filter((id) => ids.has(id)));
  return likes.filter((shared) => shared.length >= 2).sort((a, b) => b.length - a.length)[0] ?? null;
};


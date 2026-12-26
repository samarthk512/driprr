import { NEUTRAL, PAIRS, STYLE, type Kind } from "./config";
import { isSuit, type Judged, type Placed } from "./colour";
import type { Piece } from "./piece";

const key = (a: Kind, b: Kind) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const TABLE = new Map(PAIRS.list.map(([a, b, value]) => [key(a, b), value]));
const CLASHES = new Set(STYLE.tagClashes.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));

const isSuitPart = (piece: Piece) => piece.kind === "blazer" || piece.kind === "trousers" || piece.kind === "chinos" || piece.kind === "jeans";

/** 0..1, how naturally two garments are worn together, whatever their colour. */
export function styleMatch(a: Piece, b: Piece): number {
  const known = a.kind && b.kind;
  let value = known ? TABLE.get(key(a.kind!, b.kind!)) ?? PAIRS.usual : PAIRS.usual;
  // Smart trainers may go where sports ones do not.
  const trainers = a.kind === "trainers" ? a : b.kind === "trainers" ? b : null;
  if (trainers && trainers.item.formality === "smart casual" && value >= 0.5) value = Math.min(0.9, value + 0.15);
  const other = trainers === a ? b : a;
  if (trainers?.sporty && !other.sporty && other.kind !== "joggers" && other.kind !== "hoodie") value += STYLE.sportsShoes;
  if (isSuit(a, b)) value = Math.min(1, value + STYLE.matchingSuit);
  else if ((a.suit && a.home !== b.home && isSuitPart(b)) || (b.suit && a.home !== b.home && isSuitPart(a))) value += STYLE.brokenSuit;
  return Math.max(0, value);
}

/** Null when either has no tags. */
export function tagMatch(a: Piece, b: Piece): number | null {
  const ta = a.item.style_tags;
  const tb = b.item.style_tags;
  if (ta.length === 0 || tb.length === 0) return null;
  if (ta.some((tag) => tb.includes(tag))) return STYLE.sharedTag;
  return ta.some((x) => tb.some((y) => CLASHES.has(`${x}|${y}`))) ? STYLE.clashingTag : NEUTRAL;
}

const isWide = (piece: Piece | undefined) => piece?.item.fit === "relaxed" || piece?.item.fit === "oversized";

export function styleCoherence(
  placed: readonly Placed[], match: (a: Piece, b: Piece) => number, tags: (a: Piece, b: Piece) => number | null,
): Judged {
  let sum = 0;
  let count = 0;
  let worst = 1;
  let tagSum = 0;
  let tagCount = 0;
  let low = 3;
  let high = 0;
  const at: Partial<Record<Placed["slot"], Piece>> = {};
  for (let i = 0; i < placed.length; i += 1) {
    const { slot, piece } = placed[i];
    at[slot] = piece;
    if (piece.formality !== null && slot !== "accessory") {
      low = Math.min(low, piece.formality);
      high = Math.max(high, piece.formality);
    }
    for (let j = i + 1; j < placed.length; j += 1) {
      const other = placed[j].piece;
      const value = match(piece, other);
      const extra = slot === "accessory" || placed[j].slot === "accessory";
      if (extra && value >= STYLE.accessoryWrongBelow) continue;
      sum += value;
      count += 1;
      worst = Math.min(worst, value);
      const tag = tags(piece, other);
      if (tag !== null) {
        tagSum += tag;
        tagCount += 1;
      }
    }
  }
  if (count === 0) return { score: NEUTRAL, worst: 1 };
  const spread = high > low ? high - low : 0;
  const together = 1 - Math.min(1, Math.max(0, (spread - STYLE.spreadFine) / (STYLE.spreadBad - STYLE.spreadFine)));
  let score = STYLE.pairs * (sum / count) + STYLE.worstPair * worst + STYLE.spread * together
    + STYLE.tags * (tagCount ? tagSum / tagCount : NEUTRAL);
  if (worst <= STYLE.clashBelow) score *= STYLE.clashFactor;
  const top = at.mid ?? at.base;
  if (isWide(top) && isWide(at.bottom)) score += STYLE.bothWide;
  else if (top?.item.fit === "slim" && at.bottom?.item.fit === "slim") score += STYLE.bothSlim;
  else if ((isWide(top) && at.bottom?.item.fit === "slim") || (top?.item.fit === "slim" && isWide(at.bottom))) score += STYLE.balancedFit;
  if (top?.item.fit === "oversized" && at.outerwear?.item.fit === "slim") score += STYLE.wideUnderSlim;
  if (at.mid?.item.warmth === "heavy" && at.outerwear?.kind && STYLE.neatOuter.includes(at.outerwear.kind)) score += STYLE.bulkyUnderNeat;
  if (at.base?.kind) score += at.mid ? 0 : STYLE.onlyLayer[at.base.kind] ?? 0;
  return { score: Math.min(1, Math.max(0, score)), worst };
}

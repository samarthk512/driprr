import {
  REQUIRED_SLOTS, SLOTS, type OutfitItems, type Slot, type StylistInput, type StylistResult, type SuggestedOutfit, type SwapOption,
} from "@/lib/domain/outfit";
import { chooseAccessory } from "./accessories";
import type { Placed } from "./colour";
import { describeBroken } from "./compromises";
import { REPEATED, SEARCH } from "./config";
import { freshness, keyOf, liking } from "./learning";
import { fitsSlot, type Piece } from "./piece";
import { reasonsFor } from "./reasons";
import { occasionFault, warmthOf } from "./rules";
import { assess, createContext, daily, occasionFit, order, place, toItems, weatherScore, type Assessment, type Context } from "./score";

type Look = Partial<Record<Slot, Piece>>;
interface Candidate { look: Look; assessment: Assessment }

/** Hoodies, sweatshirts and jumpers are not worn over one another. */
const isLayerKind = (piece: Piece) => piece.home === "mid";

function placedOf(look: Look): Placed[] {
  const placed: Placed[] = [];
  for (const slot of SLOTS) {
    const piece = look[slot];
    if (piece) placed.push({ slot, piece });
  }
  return placed;
}

function finish(context: Context, placed: readonly Placed[], items: OutfitItems, key?: string): SuggestedOutfit {
  const assessment = assess(context, placed);
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const { parts } = assessment;
  return {
    key: key ?? assessment.key,
    items,
    score: round(assessment.score),
    parts: {
      weather: round(parts.weather), occasion: round(parts.occasion), colour: round(parts.colour), style: round(parts.style),
      rotation: round(parts.rotation), preference: round(parts.preference),
    },
    reasons: reasonsFor(context, placed, assessment),
    compromises: describeBroken(context, placed, assessment.broken),
  };
}

export function evaluateIn(context: Context, items: OutfitItems): SuggestedOutfit {
  const kept = Object.fromEntries(Object.entries(items).filter(([, id]) => id)) as OutfitItems;
  return finish(context, place(context, kept), kept, keyOf(Object.values(kept)));
}

/** The best garments for a slot on their own merits, with a mix of types and colours so that combining has something to work with. */
function shortlist(context: Context, slot: Slot): Piece[] {
  const { usable, learned, conditions, occasion, input } = context;
  const rated = usable.filter((piece) => fitsSlot(piece, slot) && !(slot === "outerwear" && piece.special)).map((piece) => {
    const placed: Placed[] = [{ slot, piece }];
    const fault = occasionFault(piece, slot, occasion, conditions)?.severity ?? 0;
    let value = occasionFit(context, piece) * 0.4 + freshness(piece, slot, learned) * 0.25 + Math.tanh(liking(piece, learned)) * 0.1
      - (learned.rejected.get(piece.id) ?? 0) * 0.4 + daily(input.day, piece.id) * 0.03;
    if (conditions.forecast && slot === "outerwear") value += weatherScore(context, placed, warmthOf(placed, conditions.high)) * 0.2;
    if ((slot === "footwear" || slot === "outerwear") && piece.suede && conditions.wet) value -= 0.5;
    if (piece.kind === "sandals" && conditions.high < 22) value -= 0.4;
    if (piece.kind === "shorts") value += conditions.high >= 24 ? 0.12 : conditions.high < 18 ? -0.4 : 0;
    if (slot === "base" && piece.home === "mid") value -= conditions.high >= 20 ? 0.4 : 0.1;
    return { piece, fault, value };
  });
  const keep = SEARCH.keep[slot];
  if (rated.length <= keep) return rated.map((r) => r.piece);
  const chosen: typeof rated = [];
  const kinds = new Map<string, number>();
  const colours = new Map<string, number>();
  while (chosen.length < keep) {
    let best: (typeof rated)[number] | null = null;
    let bestValue = -Infinity;
    for (const r of rated) {
      const value = r.value - r.fault * 2 - (kinds.get(r.piece.kind ?? "") ?? 0) * SEARCH.sameKind
        - (colours.get(r.piece.item.main_colour ?? "") ?? 0) * SEARCH.sameColour;
      if (value > bestValue && !chosen.includes(r)) {
        best = r;
        bestValue = value;
      }
    }
    if (!best) break;
    chosen.push(best);
    kinds.set(best.piece.kind ?? "", (kinds.get(best.piece.kind ?? "") ?? 0) + 1);
    colours.set(best.piece.item.main_colour ?? "", (colours.get(best.piece.item.main_colour ?? "") ?? 0) + 1);
  }
  return chosen.map((r) => r.piece);
}

/** Second and outer layers together, best for the weather first. Bare and single layers are always kept. */
function layerings(context: Context, mids: Piece[], outers: Piece[], base: Piece, bottom: Piece, footwear: Piece): Look[] {
  const all: { look: Look; sort: Assessment }[] = [];
  for (const mid of [undefined, ...mids]) {
    for (const outerwear of [undefined, ...outers]) {
      const look: Look = { ...(mid && { mid }), ...(outerwear && { outerwear }) };
      all.push({ look, sort: assess(context, placedOf({ base, bottom, footwear, ...look })) });
    }
  }
  all.sort((a, b) => order(a.sort, b.sort));
  const kept = all.slice(0, SEARCH.layerings);
  // Two or three garments should not crowd out every other colour, so each layer gets its best place once.
  for (const piece of [...mids, ...outers]) {
    const best = all.find(({ look }) => look.mid === piece || look.outerwear === piece);
    if (best && !kept.includes(best)) kept.push(best);
  }
  const bare = all.find(({ look }) => !look.mid && !look.outerwear);
  if (bare && !kept.includes(bare)) kept.push(bare);
  return kept.map((k) => k.look);
}

function* combinations(context: Context): Generator<Look> {
  const [bases, mids, outers, bottoms, shoes] = (["base", "mid", "outerwear", "bottom", "footwear"] as const)
    .map((slot) => shortlist(context, slot));
  // Judge the layers over a plain base, so an odd shirt does not decide which jacket is considered.
  const plain = bases.find((piece) => !isLayerKind(piece)) ?? bases[0];
  const layers = layerings(context, mids, outers, plain, bottoms[0], shoes[0]);
  const alone: Look[] = [{}, ...outers.map((outerwear) => ({ outerwear }))];
  for (const base of bases) {
    for (const bottom of bottoms) {
      const over = isLayerKind(base) ? alone : layers;
      const suited = shoes.length <= SEARCH.shoesPerPair ? shoes : shoes
        .map((footwear) => ({ footwear, sort: assess(context, placedOf({ base, bottom, footwear, ...over[0] }), false) }))
        .sort((a, b) => order(a.sort, b.sort)).slice(0, SEARCH.shoesPerPair).map((s) => s.footwear);
      for (const footwear of suited) {
        for (const layer of over) yield { base, bottom, footwear, ...layer };
      }
    }
  }
}

const alike = (a: Piece, b: Piece) => a.kind !== null && a.kind === b.kind && a.item.main_colour !== null
  && a.item.main_colour === b.item.main_colour && a.item.pattern === b.item.pattern;

/** How different two outfits look: a new top and a new bottom make 2. */
export function difference(a: Look, b: Look): number {
  const changed = (x: Piece | undefined, y: Piece | undefined, by: number) =>
    (x === y ? 0 : x && y && alike(x, y) ? by * SEARCH.lookalike : by);
  const topA = a.mid ?? a.base;
  const topB = b.mid ?? b.base;
  const top = topA === topB ? changed(a.base, b.base, SEARCH.coveredBase)
    : changed(topA, topB, a.base === b.base ? SEARCH.slotDifference.mid : SEARCH.slotDifference.base);
  return top + changed(a.bottom, b.bottom, SEARCH.slotDifference.bottom)
    + changed(a.outerwear, b.outerwear, SEARCH.slotDifference.outerwear)
    + changed(a.footwear, b.footwear, SEARCH.slotDifference.footwear);
}

/** Three outfits with the same jacket are one idea, not three. */
function sharedWith(look: Look, chosen: readonly Look[]): number {
  let sum = 0;
  for (const other of chosen) {
    for (const slot of SLOTS) if (look[slot] && look[slot] === other[slot]) sum += REPEATED[slot];
  }
  return sum;
}

/** Outfits to leave out. A shown outfit with another belt is still the same outfit, so accessories do not count. */
function excludedLooks(context: Context): { keys: Set<string>; looks: Look[] } {
  const keys = new Set<string>();
  const looks: Look[] = [];
  for (const key of context.input.exclude ?? []) {
    const ids = key.split("+");
    keys.add(keyOf(ids.filter((id) => context.pieces.get(id)?.home !== "accessory")));
    const look: Look = {};
    for (const id of ids) {
      const piece = context.pieces.get(id);
      if (piece) look[piece.home] = piece;
    }
    if (!look.base && look.mid) {
      look.base = look.mid;
      delete look.mid;
    }
    looks.push(look);
  }
  return { keys, looks };
}

/** The best overall plus the best of every top and bottom, so alternatives that differ clearly survive. */
function finalists(drafts: Candidate[]): Candidate[] {
  drafts.sort((a, b) => order(a.assessment, b.assessment));
  const seen = new Set<string>();
  return drafts.filter(({ look }, i) => {
    const pair = `${(look.mid ?? look.base)?.id}|${look.bottom?.id}`;
    const isNew = !seen.has(pair);
    seen.add(pair);
    return isNew || i < SEARCH.finalists;
  });
}

export function suggest(input: StylistInput, count = 3): StylistResult {
  const context = createContext(input);
  const missing = REQUIRED_SLOTS.filter((slot) => !context.usable.some((piece) => fitsSlot(piece, slot)));
  if (missing.length > 0) return { ok: false, missing };

  const excluded = excludedLooks(context);
  const drafts: Candidate[] = [];
  for (const look of combinations(context)) {
    const assessment = assess(context, placedOf(look), excluded.keys.size > 0);
    if (!excluded.keys.has(assessment.key)) drafts.push({ look, assessment });
  }
  if (drafts.length === 0 || count < 1) return { ok: true, outfits: [] };
  const candidates = finalists(drafts).map((draft) => {
    const accessory = chooseAccessory(context, placedOf(draft.look));
    const look = accessory ? { ...draft.look, accessory } : draft.look;
    return { look, assessment: assess(context, placedOf(look)) };
  });

  const pick = (pool: Candidate[], others: readonly Look[], apart: number, repeats: (look: Look) => number = () => 0) => {
    let best: Candidate | null = null;
    let ranked: Assessment | null = null;
    for (const candidate of pool) {
      const assessment = { ...candidate.assessment, total: candidate.assessment.total - repeats(candidate.look) };
      if (ranked && order(ranked, assessment) <= 0) continue;
      if (others.every((look) => difference(look, candidate.look) >= apart)) [best, ranked] = [candidate, assessment];
    }
    return best;
  };

  const { severity: least } = candidates.reduce((a, b) => (order(a.assessment, b.assessment) <= 0 ? a : b)).assessment;
  const soundest = candidates.filter((c) => c.assessment.severity <= least + 1e-9);
  // After "another", start with something clearly different from what was shown, if there is any.
  let first: Candidate | null = null;
  for (const apart of [...SEARCH.difference, 0]) first ??= pick(soundest, excluded.looks, apart);
  if (!first) return { ok: true, outfits: [] };

  const finished = ({ look }: Candidate) => {
    const placed = placedOf(look);
    return finish(context, placed, toItems(placed));
  };
  const chosen = [first];
  // Another garment that is just as wrong for the occasion is no alternative.
  const wrong = new Set(first.assessment.broken.flatMap((b) => (b.rule === "unsuitable" ? [b.piece.id] : [])));
  let good = candidates.filter(({ assessment }) => assessment.broken.every((b) => b.rule !== "unsuitable" || wrong.has(b.piece.id)) && assessment.score >= first.assessment.score - SEARCH.worse
    && assessment.severity <= first.assessment.severity + SEARCH.extraSeverity);
  while (chosen.length < count) {
    const looks = chosen.map((c) => c.look);
    let next: Candidate | null = null;
    for (const apart of SEARCH.difference) next ??= pick(good, looks, apart, (look) => sharedWith(look, looks));
    if (!next) break;
    const candidate = next;
    const { reasons, compromises } = finished(next);
    // With nothing to say for it, an outfit is a leftover and not an alternative.
    if (reasons.length === 0 && compromises.length === 0) good = good.filter((other) => other !== candidate);
    else chosen.push(next);
  }
  const outfits = chosen.map(finished);
  // Best first. The recommendation stays on top, the alternatives follow by score.
  const [recommended, ...alternatives] = outfits;
  return { ok: true, outfits: [recommended, ...alternatives.sort((a, b) => b.score - a.score)] };
}

export function swapOptions(input: StylistInput, outfit: OutfitItems, slot: Slot): SwapOption[] {
  const context = createContext(input);
  const worn = new Set(Object.values(outfit));
  const base = outfit.base ? context.pieces.get(outfit.base) : undefined;
  // One jumper over another is not an outfit, so those two slots limit each other.
  if (slot === "mid" && base && isLayerKind(base)) return [];
  return context.usable
    .filter((piece) => fitsSlot(piece, slot) && !worn.has(piece.id) && !(slot === "base" && outfit.mid && isLayerKind(piece)))
    .map((piece) => {
      const items: OutfitItems = { ...outfit, [slot]: piece.id };
      return { piece, items, assessment: assess(context, place(context, items)) };
    })
    .sort((a, b) => order(a.assessment, b.assessment))
    .map(({ piece, items }) => ({ item_id: piece.id, outfit: evaluateIn(context, items) }));
}

import type { Slot, StylistItem } from "@/lib/domain/outfit";
import {
  INSULATION, KIND_FORMALITY, RAIN_COVER, UNKNOWN_INSULATION, UNKNOWN_RAIN_COVER, type Kind,
} from "./config";

/** A garment with everything the engine derives from it once, before any combining. */
export interface Piece {
  item: StylistItem;
  id: string;
  /** Position in the wardrobe, for the pair caches. */
  index: number;
  /** Null when the type is not known. */
  kind: Kind | null;
  home: Slot;
  /** 0 sporty to 3 formal, or null when nothing says. */
  formality: number | null;
  /** True, false, or null when not known. */
  sporty: boolean | null;
  /** Denim, linen, chino, cargo and the like, or marked smarter than casual: not made for sport. */
  tailored: boolean;
  denim: boolean;
  suede: boolean;
  /** Made for a purpose that rules it out for ordinary days: swimming, sleeping. */
  special: boolean;
  suit: boolean;
  rainCover: number;
  loud: boolean;
}

/** Tops that go over another top. */
const MID_KINDS: readonly (Kind | null)[] = ["hoodie", "sweatshirt", "jumper", "cardigan"];
/** Of those, the ones people also wear as their only top. */
const EITHER: readonly (Kind | null)[] = ["hoodie", "sweatshirt", "jumper"];
const EVERYDAY_STYLES = ["streetwear", "vintage", "classic", "smart casual", "minimal"];
const STATED_LEVEL = { casual: 1, "smart casual": 2, formal: 3 } as const;

export function kindOf(item: StylistItem): Kind | null {
  const known = item.subcategory !== null && item.subcategory in INSULATION;
  return known ? (item.subcategory as Kind) : null;
}

/** The usual slot. Hoodies, sweatshirts and jumpers can also be the base, see `fitsSlot`. */
export function slotFor(item: StylistItem): Slot | null {
  switch (item.category) {
    case "top": return MID_KINDS.includes(kindOf(item)) ? "mid" : "base";
    case "bottom":
    case "outerwear":
    case "footwear":
    case "accessory": return item.category;
    default: return null;
  }
}

export function fitsSlot(piece: Piece, slot: Slot): boolean {
  return piece.home === slot || (slot === "base" && EITHER.includes(piece.kind));
}

export const isUsable = (item: StylistItem): boolean =>
  item.processing_status === "ready" && item.availability === "available" && item.category !== null;

function formalityOf(item: StylistItem, kind: Kind | null, sporty: boolean): number | null {
  const usual = kind ? KIND_FORMALITY[kind] ?? null : null;
  const stated = item.formality ? STATED_LEVEL[item.formality] : null;
  if (usual === null && stated === null) return null;
  let level = usual === null ? stated! : stated === null ? usual : (usual + stated) / 2;
  if (item.pattern === "graphic" || item.pattern === "camouflage") level -= 0.3;
  if (sporty) level -= 0.4;
  return Math.max(0, level);
}

export function toPiece(item: StylistItem, index: number): Piece | null {
  const home = slotFor(item);
  if (!home) return null;
  const kind = kindOf(item);
  const words = `${item.name ?? ""} ${item.material ?? ""}`.toLowerCase();
  const tailored = /\b(denim|linen|chino|tailored|cargo|corduroy|tweed)\b/.test(words) || item.formality === "smart casual"
    || item.formality === "formal";
  const sportyWords = /\b(gym|running|training|sports?|track|football|tennis|cycling)\b/.test(words);
  // "Sporty" next to one of these describes a look, not sports gear: Air Jordans and track tops are street clothes.
  const everyday = item.style_tags.some((tag) => EVERYDAY_STYLES.includes(tag));
  const sporty = item.style_tags.includes("sporty") && everyday ? null
    : item.style_tags.includes("sporty") || (sportyWords && !tailored) ? true
    : tailored || item.style_tags.length > 0 ? false : null;
  const suede = /\bsuede|\bnubuck/.test(words);
  const waterproof = /\b(waterproof|water-?resistant|rain|anorak|cagoule|parka|gore-?tex|shell)\b/.test(words);
  return {
    item, id: item.id, index, kind, home, sporty, tailored, suede,
    formality: formalityOf(item, kind, sporty === true),
    denim: kind === "jeans" || kind === "denim jacket" || /\bdenim\b/.test(words),
    special: /\b(swim\w*|board ?shorts|py?jamas?|dressing gown)\b/.test(words),
    suit: /\b(suit|tuxedo|dinner jacket)\b/.test(words),
    rainCover: home !== "outerwear" || suede ? 0 : waterproof ? 1
      : kind ? RAIN_COVER[kind] ?? 0 : UNKNOWN_RAIN_COVER,
    loud: item.pattern === "graphic" || item.pattern === "camouflage",
  };
}

export function insulationOf(piece: Piece, slot: Slot): number {
  const row = piece.kind ? INSULATION[piece.kind] : UNKNOWN_INSULATION[slot];
  const { warmth } = piece.item;
  const value = row[warmth === "light" ? 0 : warmth === "heavy" ? 2 : 1];
  // An unspecified hat may just as well be a cap.
  return piece.kind === "hat" && !isWarmHat(piece) ? 0 : value;
}

const nameHas = (piece: Piece, pattern: RegExp) => pattern.test((piece.item.name ?? "").toLowerCase());

export const isWarmHat = (piece: Piece): boolean => piece.kind === "hat" && !isSunHat(piece)
  && (nameHas(piece, /\b(beanie|bobble|wool\w*|knit\w*|fleece|trapper|winter)\b/) || piece.item.warmth === "medium"
    || piece.item.warmth === "heavy");

export const isSunHat = (piece: Piece): boolean =>
  piece.kind === "hat" && nameHas(piece, /\b(cap|straw|panama|sun|bucket)\b/);

export const isRainHat = (piece: Piece): boolean =>
  piece.kind === "hat" && nameHas(piece, /\b(waterproof|rain|waxed)\b/);

export const isSportsBag = (piece: Piece): boolean => piece.kind === "bag"
  && (piece.sporty === true || nameHas(piece, /\b(gym|duffel|holdall|backpack|rucksack)\b/));

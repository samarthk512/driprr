import type { Garment } from "@/lib/domain/garment";
import type { Slot } from "@/lib/domain/outfit";

/**
 * Lays an outfit out the way people lay clothes on a bed before getting dressed: the top above the trousers on one
 * axis, extra layers fanned out beside it, shoes by the hems, the accessory at the side.
 *
 * Works in units of 1/128 of the stage height. Sizes follow real garments (trousers 105 cm, shirt 72 cm, shoes 30 cm)
 * so that everything keeps its true proportion, whatever the size of the photo it came from.
 */
export const STAGE_HEIGHT = 128;
/** A stage narrower or wider than this gets empty ground around the clothes instead of a stretched arrangement. */
export const STAGE_WIDTHS = { min: 92, max: 138 };

const MARGIN = 5;
const MAX_SCALE = 1.22;

export interface Piece {
  slot: Slot;
  subcategory: Garment["subcategory"];
  /** Width divided by height of the picture. */
  aspect: number;
  /** A cut-out garment, or a whole photo with its background. */
  cutout: boolean;
}

export interface Box {
  slot: Slot;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Stacking order, highest on top. */
  z: number;
}

/** What to assume until the picture has loaded. Also the shape of the loading state. */
export const USUAL_ASPECT: Record<Slot, number> = {
  base: 0.82,
  mid: 1,
  outerwear: 0.8,
  bottom: 0.64,
  footwear: 0.78,
  accessory: 0.95,
};

interface Limits {
  height: number;
  width: number;
}

const SLOT_LIMITS: Record<Slot, Limits> = {
  base: { height: 52, width: 49 },
  mid: { height: 52, width: 50 },
  outerwear: { height: 56, width: 50 },
  bottom: { height: 76, width: 50 },
  footwear: { height: 25, width: 32 },
  accessory: { height: 21, width: 25 },
};

const SUBCATEGORY_LIMITS: Record<string, Limits> = {
  coat: { height: 74, width: 50 },
  raincoat: { height: 66, width: 50 },
  shorts: { height: 38, width: 44 },
  boots: { height: 28, width: 32 },
  sandals: { height: 22, width: 30 },
  bag: { height: 30, width: 30 },
  belt: { height: 24, width: 26 },
  scarf: { height: 34, width: 24 },
  tie: { height: 40, width: 16 },
  watch: { height: 16, width: 16 },
  sunglasses: { height: 12, width: 20 },
  socks: { height: 19, width: 20 },
};

/** A photo shows floor or door around the garment, so it needs a frame of its own size. */
const PHOTO_LIMITS: Record<Slot, Limits> = {
  base: { height: 50, width: 40 },
  mid: { height: 50, width: 40 },
  outerwear: { height: 52, width: 40 },
  bottom: { height: 64, width: 46 },
  footwear: { height: 30, width: 30 },
  accessory: { height: 24, width: 24 },
};
const PHOTO_ASPECT = { min: 0.68, max: 1 };

export function shownAspect({ aspect, cutout, slot }: Pick<Piece, "aspect" | "cutout" | "slot">): number {
  const known = Number.isFinite(aspect) && aspect > 0 ? aspect : USUAL_ASPECT[slot];
  // A photo can be cropped a little. A cutout is always shown whole.
  return cutout ? known : Math.min(PHOTO_ASPECT.max, Math.max(PHOTO_ASPECT.min, known));
}

function sizeOf(piece: Piece): { width: number; height: number } {
  const own = SUBCATEGORY_LIMITS[piece.subcategory ?? ""] ?? SLOT_LIMITS[piece.slot];
  const photo = PHOTO_LIMITS[piece.slot];
  const limits = piece.cutout
    ? own
    : { height: Math.min(own.height, photo.height), width: Math.min(own.width, photo.width) };
  const aspect = shownAspect(piece);
  const height = Math.min(limits.height, limits.width / aspect);
  return { width: height * aspect, height };
}

const LAYERS = ["outerwear", "mid", "base"] as const;
/** Trousers slide under the hem of the top, as they do when worn. */
const TUCK = 7;
const GAP = 4;

export function layOut(pieces: readonly Piece[], stageWidth: number): Box[] {
  const width = clampStage(stageWidth);
  const find = (slot: Slot) => pieces.find((piece) => piece.slot === slot);
  const boxes = new Map<Slot, Box>();
  const put = (slot: Slot, x: number, y: number, size: { width: number; height: number }, z: number) => {
    const box = { slot, x, y, ...size, z };
    boxes.set(slot, box);
    return box;
  };

  // 1. The upper half: outermost layer on the left, base on the right, each hanging a little lower than the one under it.
  const layers = LAYERS.flatMap((slot) => find(slot) ?? []);
  const roomy = width > 112;
  const overlap = layers.length === 3 ? (roomy ? 0.24 : 0.42) : roomy ? 0.08 : 0.2;
  layers.forEach((piece, index) => {
    const size = sizeOf(piece);
    const previous = layers[index - 1];
    let x = 0;
    if (previous) {
      const before = boxes.get(previous.slot)!;
      // Two photos on top of each other only hide each other.
      const covered = piece.cutout && previous.cutout ? Math.min(before.width, size.width) * overlap : -GAP / 2;
      x = before.x + before.width - covered;
    }
    put(piece.slot, x, (layers.length - 1 - index) * 3, size, 6 - index);
  });

  // 2. The lower half hangs from the innermost layers.
  const base = boxes.get("base") ?? boxes.get("mid") ?? boxes.get("outerwear");
  const mid = boxes.get("mid");
  const top = base ? { x: base.x + base.width / 2, hem: base.y + base.height } : { x: 0, hem: 0 };
  if (base && mid && mid !== base) {
    top.x = (mid.x + base.x + base.width) / 2;
    top.hem = Math.max(top.hem, mid.y + mid.height);
  }
  const bottomPiece = find("bottom");
  const short = bottomPiece?.subcategory === "shorts";
  let bottom: Box | undefined;
  if (bottomPiece) {
    const size = sizeOf(bottomPiece);
    const tuck = !base ? 0 : bottomPiece.cutout ? TUCK : -GAP / 2;
    bottom = put("bottom", top.x - size.width / 2, top.hem - tuck, size, 2);
  }

  // 3. Shoes at the feet: beside the hems of long trousers, below shorts.
  const shoes = find("footwear");
  const accessory = find("accessory");
  const outer = layers.length > 1 ? boxes.get(layers[0]!.slot) : undefined;
  const floor = bottom ? bottom.y + bottom.height : top.hem;
  const leftEdge = bottom ? bottom.x : top.x;
  if (shoes) {
    const size = sizeOf(shoes);
    if (short) {
      put("footwear", top.x - size.width / 2, floor + GAP, size, 3);
    } else {
      const beside = leftEdge - GAP / 2 - size.width;
      // Under the jacket where possible, but never far from the hems: shoes belong to the feet.
      const under = outer ? outer.x + outer.width * 0.46 - size.width / 2 : beside;
      put("footwear", Math.max(Math.min(under, beside), beside - 9), floor - size.height + 1, size, 3);
    }
  }

  // 4. The accessory takes the free place at the side, between the layers above and the shoes below.
  if (accessory) {
    const size = sizeOf(accessory);
    const feet = short ? undefined : boxes.get("footwear");
    if (outer) {
      const from = Math.max(outer.y + outer.height, mid && mid !== outer ? mid.y + mid.height : 0);
      const to = feet ? feet.y : floor;
      const scale = Math.min(1, Math.max(0.62, (to - from - GAP) / size.height));
      const shown = { width: size.width * scale, height: size.height * scale };
      const column = feet ? feet.x + feet.width / 2 : outer.x + outer.width / 2;
      const x = Math.min(column - shown.width / 2, leftEdge - GAP / 2 - shown.width);
      put("accessory", x, from + (to - from - shown.height) / 2, shown, 4);
    } else {
      const edge = Math.min(base ? base.x : leftEdge, leftEdge);
      const column = feet ? feet.x + feet.width / 2 : edge - GAP - size.width / 2;
      const x = Math.min(column - size.width / 2, edge - GAP / 2 - size.width);
      const hem = base ? base.y + base.height : floor;
      put("accessory", x, Math.max(0, (hem - size.height) * 0.4), size, 4);
    }
  }

  return fit([...boxes.values()], width);
}

export function clampStage(width: number): number {
  return Math.min(STAGE_WIDTHS.max, Math.max(STAGE_WIDTHS.min, width));
}

/** Scales the arrangement as a whole and centres it, so three pieces fill the stage as well as six do. */
function fit(boxes: Box[], width: number): Box[] {
  if (boxes.length === 0) return [];
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const scale = Math.min(MAX_SCALE, (width - 2 * MARGIN) / (right - left), (STAGE_HEIGHT - 2 * MARGIN) / (bottom - top));
  // Centred halfway between its outline and its weight: a lone pair of shoes at the side should not push the rest over.
  const area = boxes.reduce((sum, box) => sum + box.width * box.height, 0);
  const weight = boxes.reduce((sum, box) => sum + (box.x + box.width / 2) * box.width * box.height, 0) / area;
  const free = (width - (right - left) * scale) / 2;
  const lean = (((left + right) / 2 - weight) * scale) / 2;
  const dx = free + Math.max(MARGIN - free, Math.min(free - MARGIN, lean));
  const dy = (STAGE_HEIGHT - (bottom - top) * scale) / 2;
  return boxes.map((box) => ({
    ...box,
    x: (box.x - left) * scale + dx,
    y: (box.y - top) * scale + dy,
    width: box.width * scale,
    height: box.height * scale,
  }));
}

/**
 * The garment meant by a tap. Boxes overlap and pictures have empty corners, so among the boxes under the finger the
 * one whose middle is closest wins, measured against its own size.
 */
export function pieceAt(boxes: readonly Box[], x: number, y: number): Slot | null {
  let best: { slot: Slot; distance: number } | null = null;
  for (const box of boxes) {
    const dx = Math.abs(x - (box.x + box.width / 2)) / (box.width / 2);
    const dy = Math.abs(y - (box.y + box.height / 2)) / (box.height / 2);
    if (dx > 1 || dy > 1) continue;
    const distance = Math.hypot(dx, dy);
    if (!best || distance < best.distance) best = { slot: box.slot, distance };
  }
  return best?.slot ?? null;
}

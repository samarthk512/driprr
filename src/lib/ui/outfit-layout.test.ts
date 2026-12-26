import { describe, expect, it } from "vitest";
import type { Slot } from "@/lib/domain/outfit";
import { layOut, pieceAt, STAGE_HEIGHT, shownAspect, USUAL_ASPECT, type Box, type Piece } from "./outfit-layout";

const piece = (slot: Slot, change: Partial<Piece> = {}): Piece => ({
  slot, subcategory: null, aspect: USUAL_ASPECT[slot], cutout: true, ...change,
});
const ALL: Slot[] = ["base", "mid", "outerwear", "bottom", "footwear", "accessory"];
const lay = (pieces: Piece[], width = 100) => {
  const boxes = layOut(pieces, width);
  return Object.fromEntries(boxes.map((box) => [box.slot, box])) as Record<Slot, Box>;
};
const right = (box: Box) => box.x + box.width;
const bottom = (box: Box) => box.y + box.height;
const middle = (box: Box) => box.x + box.width / 2;

describe("layOut", () => {
  it("keeps every combination on the stage and every picture in proportion", () => {
    const optional: Slot[] = ["mid", "outerwear", "accessory"];
    for (let mask = 0; mask < 8; mask++) {
      const slots: Slot[] = ["base", "bottom", "footwear", ...optional.filter((_, bit) => mask & (1 << bit))];
      for (const width of [60, 92, 100, 138, 200]) {
        for (const aspect of [0.45, 0.8, 1.25]) {
          for (const cutout of [true, false]) {
            const pieces = slots.map((slot) => piece(slot, { aspect, cutout }));
            const boxes = layOut(pieces, width);
            expect(boxes).toHaveLength(slots.length);
            for (const box of boxes) {
              expect(box.x).toBeGreaterThanOrEqual(0);
              expect(right(box)).toBeLessThanOrEqual(Math.min(138, Math.max(92, width)) + 0.01);
              expect(box.y).toBeGreaterThanOrEqual(0);
              expect(bottom(box)).toBeLessThanOrEqual(STAGE_HEIGHT + 0.01);
              expect(box.width / box.height).toBeCloseTo(shownAspect({ slot: box.slot, aspect, cutout }));
            }
          }
        }
      }
    }
  });

  it("puts the trousers under the top and the shoes by the hems", () => {
    const { base, bottom: trousers, footwear } = lay([piece("base"), piece("bottom"), piece("footwear")]);
    expect(middle(trousers)).toBeCloseTo(middle(base));
    expect(trousers.y).toBeLessThan(bottom(base));
    expect(trousers.z).toBeLessThan(base.z);
    expect(right(footwear)).toBeLessThan(trousers.x);
    expect(bottom(footwear)).toBeCloseTo(bottom(trousers), -1);
  });

  it("puts shoes below shorts", () => {
    const { bottom: shorts, footwear } = lay([piece("base"), piece("bottom", { subcategory: "shorts", aspect: 1.2 }), piece("footwear")]);
    expect(footwear.y).toBeGreaterThan(bottom(shorts));
    expect(middle(footwear)).toBeCloseTo(middle(shorts));
  });

  it("fans layers from the outside in, each one still mostly visible", () => {
    const { outerwear, mid, base } = lay(ALL.map((slot) => piece(slot)));
    expect(outerwear.x).toBeLessThan(mid.x);
    expect(mid.x).toBeLessThan(base.x);
    expect(outerwear.z).toBeGreaterThan(mid.z);
    expect(right(outerwear) - mid.x).toBeLessThan(mid.width / 2);
    expect(right(mid) - base.x).toBeLessThan(base.width / 2);
  });

  it("never covers the accessory or the shoes", () => {
    const { accessory, footwear, outerwear, bottom: trousers } = lay(ALL.map((slot) => piece(slot)));
    expect(accessory.y).toBeGreaterThanOrEqual(bottom(outerwear));
    expect(bottom(accessory)).toBeLessThanOrEqual(footwear.y);
    expect(right(accessory)).toBeLessThanOrEqual(trousers.x);
  });

  it("does not stack whole photos on each other", () => {
    const { outerwear, base, bottom: trousers } = lay(
      (["outerwear", "base", "bottom", "footwear"] as const).map((slot) => piece(slot, { cutout: false, aspect: 0.75 })),
    );
    expect(right(outerwear)).toBeLessThanOrEqual(base.x);
    expect(bottom(base)).toBeLessThanOrEqual(trousers.y);
  });

  it("copes with garments that were deleted", () => {
    expect(layOut([], 100)).toEqual([]);
    for (const slot of ALL) expect(layOut([piece(slot)], 100)).toHaveLength(1);
    expect(layOut([piece("bottom"), piece("footwear"), piece("accessory")], 100)).toHaveLength(3);
  });
});

describe("pieceAt", () => {
  const boxes: Box[] = [
    { slot: "outerwear", x: 0, y: 0, width: 50, height: 60, z: 6 },
    { slot: "base", x: 40, y: 0, width: 50, height: 60, z: 4 },
  ];
  it("picks the garment under the finger, the closer one where two overlap", () => {
    expect(pieceAt(boxes, 20, 30)).toBe("outerwear");
    expect(pieceAt(boxes, 42, 30)).toBe("outerwear");
    expect(pieceAt(boxes, 48, 30)).toBe("base");
    expect(pieceAt(boxes, 95, 30)).toBeNull();
  });
});

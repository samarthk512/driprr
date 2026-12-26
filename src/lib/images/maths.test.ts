import { describe, expect, it } from "vitest";
import {
  applyAlpha,
  boundingBox,
  boxBlur,
  cropBox,
  dropSpecks,
  fitEdges,
  fitWithin,
  isTrustworthy,
  measureMask,
  normalise,
  sharpen,
  toLuminance,
  toModelInput,
  type Box,
} from "./maths";

/** A mask that is 1 inside the boxes and 0 elsewhere. */
function maskWith(width: number, height: number, ...boxes: Box[]): Float32Array {
  const mask = new Float32Array(width * height);
  for (const b of boxes) {
    for (let y = b.y; y < b.y + b.height; y++) mask.fill(1, y * width + b.x, y * width + b.x + b.width);
  }
  return mask;
}

describe("fitWithin", () => {
  it("shrinks the long side and keeps the shape", () => {
    expect(fitWithin({ width: 4000, height: 3000 }, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin({ width: 3000, height: 4000 }, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("never enlarges and never reaches zero", () => {
    expect(fitWithin({ width: 400, height: 300 }, 1600)).toEqual({ width: 400, height: 300 });
    expect(fitWithin({ width: 9000, height: 2 }, 1000)).toEqual({ width: 1000, height: 1 });
  });
});

describe("toModelInput", () => {
  it("divides by the brightest value, normalises and orders by channel", () => {
    const out = toModelInput(new Uint8ClampedArray([200, 100, 0, 255, 0, 0, 200, 255]));
    const expected = [
      (1 - 0.485) / 0.229, (0 - 0.485) / 0.229,
      (0.5 - 0.456) / 0.224, (0 - 0.456) / 0.224,
      (0 - 0.406) / 0.225, (1 - 0.406) / 0.225,
    ];
    expect(out).toHaveLength(6);
    expected.forEach((value, i) => expect(out[i]).toBeCloseTo(value, 5));
  });
  it("copes with a black picture", () => {
    expect([...toModelInput(new Uint8ClampedArray([0, 0, 0, 255]))].every(Number.isFinite)).toBe(true);
  });
});

describe("normalise", () => {
  it("stretches to 0..1", () => {
    const out = normalise(new Float32Array([2, 4, 3]));
    expect([...out]).toEqual([0, 1, 0.5]);
  });
  it("gives zeros for a flat input", () => {
    expect([...normalise(new Float32Array([0.7, 0.7]))]).toEqual([0, 0]);
  });
});

describe("dropSpecks", () => {
  const size = { width: 40, height: 40 };
  const large = { x: 2, y: 2, width: 15, height: 20 };
  it("removes a small stray blob and keeps a second shoe", () => {
    const shoe = { x: 22, y: 2, width: 12, height: 20 };
    const speck = { x: 36, y: 36, width: 2, height: 2 };
    expect(dropSpecks(maskWith(40, 40, large, shoe, speck), size)).toEqual(maskWith(40, 40, large, shoe));
  });
  it("does not join blobs across the left and right edges", () => {
    const right = { x: 39, y: 5, width: 1, height: 1 };
    const left = { x: 0, y: 6, width: 20, height: 20 };
    expect(dropSpecks(maskWith(40, 40, right, left), size)).toEqual(maskWith(40, 40, left));
  });
  it("leaves an empty mask empty", () => {
    expect(dropSpecks(new Float32Array(1600), size).some(Boolean)).toBe(false);
  });
});

describe("mask quality", () => {
  const size = { width: 100, height: 100 };
  const check = (mask: Float32Array, raw = mask) => isTrustworthy(measureMask(raw, mask, size));

  it("measures coverage and the outline", () => {
    const mask = maskWith(100, 100, { x: 10, y: 10, width: 50, height: 40 });
    mask.fill(0.5, 9 * 100 + 10, 9 * 100 + 60); // one undecided row above the box
    expect(measureMask(mask, mask, size)).toEqual({
      peak: 1,
      coverage: 0.2,
      uncertainty: 50 / 2000,
      edgeWidth: 50 / 180,
    });
  });
  it("accepts a clean shape", () => {
    expect(check(maskWith(100, 100, { x: 20, y: 20, width: 50, height: 60 }))).toBe(true);
  });
  it("refuses a nearly empty and a nearly full mask", () => {
    expect(check(new Float32Array(10_000))).toBe(false);
    expect(check(maskWith(100, 100, { x: 0, y: 0, width: 10, height: 10 }))).toBe(false);
    expect(check(maskWith(100, 100, { x: 0, y: 0, width: 100, height: 98 }))).toBe(false);
  });
  it("refuses a mask with a large undecided area", () => {
    const mask = maskWith(100, 100, { x: 20, y: 20, width: 50, height: 60 });
    mask.fill(0.3, 0, 1500);
    expect(check(mask)).toBe(false);
  });
  it("refuses a clean shape the model was not sure about before normalising", () => {
    const mask = maskWith(100, 100, { x: 20, y: 20, width: 50, height: 60 });
    expect(check(mask, mask.map((v) => v * 0.2))).toBe(false);
  });
  it("refuses a smeared outline", () => {
    const smeared = boxBlur(maskWith(100, 100, { x: 10, y: 10, width: 80, height: 80 }), size, 6);
    expect(measureMask(smeared, smeared, size).edgeWidth).toBeGreaterThan(5.4);
    expect(check(smeared)).toBe(false);
  });
});

describe("boundingBox and cropBox", () => {
  const mask = { width: 10, height: 10 };
  it("finds the garment", () => {
    const box = { x: 2, y: 3, width: 4, height: 5 };
    expect(boundingBox(maskWith(10, 10, box), mask)).toEqual(box);
    expect(boundingBox(new Float32Array(100), mask)).toBeNull();
  });
  it("scales each axis, adds a margin and stays inside the image", () => {
    const image = { width: 100, height: 200 };
    expect(cropBox({ x: 2, y: 3, width: 4, height: 5 }, mask, image, 0.1)).toEqual({ x: 10, y: 50, width: 60, height: 120 });
    expect(cropBox({ x: 0, y: 0, width: 10, height: 10 }, mask, image, 0.1)).toEqual({ x: 0, y: 0, width: 100, height: 200 });
  });
});

describe("boxBlur", () => {
  it("matches a direct calculation, including at the edges", () => {
    const size = { width: 7, height: 5 };
    const src = Float32Array.from({ length: 35 }, (_, i) => (i * 7919) % 13);
    for (const r of [1, 2, 9]) {
      const out = boxBlur(src, size, r);
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 7; x++) {
          let sum = 0;
          let count = 0;
          for (let v = Math.max(0, y - r); v <= Math.min(4, y + r); v++) {
            for (let u = Math.max(0, x - r); u <= Math.min(6, x + r); u++, count++) sum += src[v * 7 + u];
          }
          expect(out[y * 7 + x]).toBeCloseTo(sum / count, 4);
        }
      }
    }
  });
});

describe("alpha", () => {
  it("sharpen clamps, and rises in between", () => {
    expect(sharpen(-1)).toBe(0);
    expect(sharpen(0.35)).toBe(0);
    expect(sharpen(0.8)).toBe(1);
    expect(sharpen(2)).toBe(1);
    expect(sharpen(0.5)).toBeLessThan(sharpen(0.6));
  });

  it("moves a soft mask edge onto the real edge of a dark garment in a larger picture", () => {
    // 64 px mask of a 256 px picture: dark left of x = 130, light to the right.
    const small = { width: 64, height: 64 };
    const image = { width: 256, height: 256 };
    const paint = (size: typeof small, edge: number) => {
      const rgba = new Uint8ClampedArray(size.width * size.height * 4);
      for (let i = 0; i < rgba.length; i += 4) rgba.fill((i / 4) % size.width < edge ? 40 : 220, i, i + 3);
      return rgba;
    };
    const mask = boxBlur(maskWith(64, 64, { x: 0, y: 0, width: 32, height: 64 }), small, 2);
    const edges = fitEdges(mask, toLuminance(paint(small, 32.5)), small);
    const pixels = paint(image, 130);
    applyAlpha(pixels, image, edges, small, { x: 0, y: 0, ...image }, image);
    const alpha = (x: number) => pixels[(128 * 256 + x) * 4 + 3];
    expect(alpha(20)).toBe(255);
    expect(alpha(126)).toBeGreaterThan(230);
    expect(alpha(133)).toBeLessThan(25);
    expect(alpha(240)).toBe(0);
  });

  it("follows the crop", () => {
    const mask = { width: 10, height: 10 };
    const edges = { gain: new Float32Array(100), offset: maskWith(10, 10, { x: 5, y: 0, width: 5, height: 10 }) };
    const pixels = new Uint8ClampedArray(20 * 40 * 4);
    applyAlpha(pixels, { width: 20, height: 40 }, edges, mask, { x: 60, y: 0, width: 40, height: 100 }, { width: 100, height: 100 });
    for (let i = 3; i < pixels.length; i += 4) expect(pixels[i]).toBe(255);
  });
});

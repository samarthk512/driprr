import type { Size } from "@/lib/images/maths";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of a picture that holds the garment. Null when there is none. */
export function boxOf(rgba: Uint8ClampedArray, { width, height }: Size): Box | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** How much two outlines have in common: 1 is the same shape, 0 no overlap. */
export function overlap(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let both = 0;
  let either = 0;
  for (let i = 3; i < a.length; i += 4) {
    const [inA, inB] = [a[i] >= 128, b[i] >= 128];
    if (inA && inB) both++;
    if (inA || inB) either++;
  }
  return either ? both / either : 0;
}

/**
 * Whether the back picture has to be mirrored to lie on the front's outline. Seen from behind, left and right swap, so
 * normally yes. Shops also photograph the other shoe of a pair, which points the same way and fits as it is.
 */
export const needsMirror = (front: Uint8ClampedArray, plain: Uint8ClampedArray, mirrored: Uint8ClampedArray): boolean =>
  overlap(front, plain) < overlap(front, mirrored) + 0.06;

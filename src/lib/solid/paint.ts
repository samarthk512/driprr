import { boxBlur, type Size } from "@/lib/images/maths";
import { blurInside } from "./shape";

/**
 * Colours for every pixel, also outside the garment: they spread outwards from its edge. The rim of the 3D shape samples
 * there, and would otherwise pick up the background of the photo. Averages down to one pixel and fills back up.
 */
export function spreadColour(rgba: Uint8ClampedArray, { width, height }: Size): Uint8ClampedArray<ArrayBuffer> {
  // Only solid pixels count as garment: half-clear ones are mixed with background.
  type Level = { width: number; height: number; data: Float32Array };
  const base: Level = { width, height, data: new Float32Array(width * height * 4) };
  for (let i = 0; i < rgba.length; i += 4) {
    const w = rgba[i + 3] >= 245 ? 1 : 0;
    for (let c = 0; c < 3; c++) base.data[i + c] = rgba[i + c] * w;
    base.data[i + 3] = w;
  }
  const levels = [base];
  for (let level = base; level.width > 1 || level.height > 1;) {
    const next: Level = { width: Math.ceil(level.width / 2), height: Math.ceil(level.height / 2), data: new Float32Array(0) };
    next.data = new Float32Array(next.width * next.height * 4);
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const from = (y * level.width + x) * 4;
        const to = ((y >> 1) * next.width + (x >> 1)) * 4;
        for (let c = 0; c < 4; c++) next.data[to + c] += level.data[from + c];
      }
    }
    // Keep weights near 1, so that every level counts alike.
    for (let i = 0; i < next.data.length; i += 4) {
      const w = next.data[i + 3];
      if (w > 1) for (let c = 0; c < 4; c++) next.data[i + c] /= w;
    }
    levels.push(next);
    level = next;
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const { width: w, height: h, data } = levels[l];
    const up = levels[l + 1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = (y * w + x) * 4;
        const missing = 1 - data[at + 3];
        if (missing <= 0) continue;
        const from = ((y >> 1) * up.width + (x >> 1)) * 4;
        const scale = up.data[from + 3] > 0 ? missing / up.data[from + 3] : 0;
        for (let c = 0; c < 4; c++) data[at + c] += up.data[from + c] * scale;
      }
    }
  }
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++) out[i + c] = base.data[i + c];
    out[i + 3] = 255;
  }
  return out;
}

/**
 * What the narrow sides show. Seen from the side, the last few pixels of a photo are stretched over the whole depth and
 * turn into streaks, so towards the outline the picture gives way to its own soft colours.
 */
export function softSides(rgba: Uint8ClampedArray, size: Size, width: number): { colours: Float32Array[]; share: Float32Array } {
  const radius = Math.max(1, Math.round(Math.max(size.width, size.height) * width));
  const mask = Float32Array.from({ length: size.width * size.height }, (_, i) => (rgba[i * 4 + 3] >= 245 ? 1 : 0));
  const colours = [0, 1, 2].map((c) =>
    blurInside(blurInside(mask.map((_, i) => rgba[i * 4 + c]), mask, size, radius), mask, size, Math.ceil(radius / 2)));
  const near = Math.max(1, Math.round(radius * 0.6));
  // About a half at a straight outline and one well inside.
  const share = boxBlur(boxBlur(mask, size, near), size, near).map((v) => {
    const t = Math.min(1, Math.max(0, (v - 0.52) / 0.4));
    return 1 - t * t * (3 - 2 * t);
  });
  return { colours, share };
}

export function blendSides(rgba: Uint8ClampedArray, { colours, share }: ReturnType<typeof softSides>): void {
  for (let i = 0; i < share.length; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] += (colours[c][i] - rgba[i * 4 + c]) * share[i];
  }
}

/** The colour most of the cloth has, found by voting, so a print or a logo does not tint it. */
export function clothColour(rgba: Uint8ClampedArray): [number, number, number] {
  const votes = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < rgba.length; i += 16) {
    if (rgba[i + 3] < 245) continue;
    const key = ((rgba[i] >> 5) << 6) | ((rgba[i + 1] >> 5) << 3) | (rgba[i + 2] >> 5);
    const vote = votes.get(key) ?? [0, 0, 0, 0];
    votes.set(key, [vote[0] + rgba[i], vote[1] + rgba[i + 1], vote[2] + rgba[i + 2], vote[3] + 1]);
  }
  const best = [...votes.values()].reduce((a, b) => (b[3] > a[3] ? b : a), [128, 128, 128, 1]);
  return [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
}

/** Surface directions as a glTF normal map, from a height per pixel. */
export function normalMap(heights: Float32Array, { width, height }: Size, strength: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  const at = (x: number, y: number) =>
    heights[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const scale = 127 / Math.hypot(dx, dy, 1);
      const i = (y * width + x) * 4;
      out[i] = 128 - dx * scale;
      out[i + 1] = 128 + dy * scale;
      out[i + 2] = 128 + scale;
      out[i + 3] = 255;
    }
  }
  return out;
}

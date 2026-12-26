/** Pure image maths for the photo pipeline. No browser APIs, so all of it runs in unit tests. */

export interface Size {
  width: number;
  height: number;
}

export interface Box extends Size {
  x: number;
  y: number;
}

/** Side of the square U2-Net takes in and gives back. */
export const MODEL_SIZE = 320;

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** The largest size with the same shape whose long side is at most `max`. Never enlarges. */
export function fitWithin({ width, height }: Size, max: number): Size {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** RGBA bytes to U2-Net input: divided by the brightest value, ImageNet-normalised, planar RGB. */
export function toModelInput(rgba: Uint8ClampedArray): Float32Array {
  const pixels = rgba.length / 4;
  let max = 1;
  for (let i = 0; i < rgba.length; i += 4) max = Math.max(max, rgba[i], rgba[i + 1], rgba[i + 2]);
  const out = new Float32Array(pixels * 3);
  for (let c = 0; c < 3; c++) {
    for (let p = 0; p < pixels; p++) out[c * pixels + p] = (rgba[p * 4 + c] / max - MEAN[c]) / STD[c];
  }
  return out;
}

/** Brightness of each pixel, 0 to 1. */
export function toLuminance(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(rgba.length / 4);
  for (let p = 0; p < out.length; p++) out[p] = luminance(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
  return out;
}

function luminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Stretches values to exactly 0..1. A flat input gives all zeros. */
export function normalise(values: Float32Array): Float32Array {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = max - min;
  return range > 1e-6 ? values.map((v) => (v - min) / range) : new Float32Array(values.length);
}

/**
 * Removes stray blobs: connected areas much smaller than the largest one. Pairs of shoes survive because the
 * second shoe is of similar size.
 */
export function dropSpecks(mask: Float32Array, { width, height }: Size, minShare = 0.1): Float32Array {
  const labels = new Int32Array(mask.length);
  const areas = [0];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (labels[start] || mask[start] <= 0.3) continue;
    const label = areas.push(0) - 1;
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      areas[label] += mask[p];
      const x = p % width;
      const y = (p - x) / width;
      for (const [q, inside] of [
        [p - 1, x > 0],
        [p + 1, x < width - 1],
        [p - width, y > 0],
        [p + width, y < height - 1],
      ] as const) {
        if (inside && !labels[q] && mask[q] > 0.3) {
          labels[q] = label;
          stack.push(q);
        }
      }
    }
  }
  const smallest = areas.reduce((a, b) => Math.max(a, b), 0) * minShare;
  return mask.map((v, p) => (labels[p] && areas[labels[p]] < smallest ? 0 : v));
}

export interface MaskQuality {
  /** Highest raw model output, before normalising. Low means the model saw no clear subject. */
  peak: number;
  /** Share of the picture that is garment. */
  coverage: number;
  /** Undecided pixels compared with garment pixels. High means a blurry, guessed shape. */
  uncertainty: number;
  /** Average width of the undecided band along the outline, in mask pixels. High means a smeared outline. */
  edgeWidth: number;
}

export function measureMask(raw: Float32Array, mask: Float32Array, { width }: Size): MaskQuality {
  let inside = 0;
  let undecided = 0;
  let outline = 0;
  for (let p = 0; p < mask.length; p++) {
    const v = mask[p];
    if (v > 0.5) inside++;
    if (v > 0.1 && v < 0.9) undecided++;
    if (p % width > 0 && v > 0.5 !== mask[p - 1] > 0.5) outline++;
    if (p >= width && v > 0.5 !== mask[p - width] > 0.5) outline++;
  }
  return {
    peak: raw.reduce((a, b) => Math.max(a, b), 0),
    coverage: inside / mask.length,
    uncertainty: undecided / Math.max(1, inside),
    edgeWidth: undecided / Math.max(1, outline),
  };
}

/**
 * Limits set by looking at the masks of 372 real garment photos. They refuse 16 of those, most of which had
 * lost part of the garment or kept part of the background. A clean mask that misses a sleeve still passes.
 */
export function isTrustworthy({ peak, coverage, uncertainty, edgeWidth }: MaskQuality): boolean {
  return peak >= 0.5 && coverage >= 0.03 && coverage <= 0.92 && uncertainty <= 0.2 && edgeWidth <= 5.4;
}

/** Smallest box around values above the threshold, or null when there are none. */
export function boundingBox(mask: Float32Array, { width, height }: Size, threshold = 0.5): Box | null {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] <= threshold) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** Maps a box from mask pixels to image pixels, adds a margin (share of the long side) and stays inside the image. */
export function cropBox(box: Box, mask: Size, image: Size, margin = 0.04): Box {
  const sx = image.width / mask.width;
  const sy = image.height / mask.height;
  const pad = Math.max(box.width * sx, box.height * sy) * margin;
  const x = Math.max(0, Math.floor(box.x * sx - pad));
  const y = Math.max(0, Math.floor(box.y * sy - pad));
  return {
    x,
    y,
    width: Math.min(image.width, Math.ceil((box.x + box.width) * sx + pad)) - x,
    height: Math.min(image.height, Math.ceil((box.y + box.height) * sy + pad)) - y,
  };
}

/** Mean of the (2r+1) square around each pixel, clipped at the edges. */
export function boxBlur(src: Float32Array, { width, height }: Size, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  blurLines(src, tmp, width, height, 1, width, r);
  blurLines(tmp, out, height, width, width, 1, r);
  return out;
}

function blurLines(
  src: Float32Array,
  dst: Float32Array,
  length: number,
  lines: number,
  step: number,
  lineStep: number,
  r: number,
) {
  for (let line = 0; line < lines; line++) {
    const at = line * lineStep;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < Math.min(r, length); i++, count++) sum += src[at + i * step];
    for (let i = 0; i < length; i++) {
      if (i + r < length) {
        sum += src[at + (i + r) * step];
        count++;
      }
      if (i - r - 1 >= 0) {
        sum -= src[at + (i - r - 1) * step];
        count--;
      }
      dst[at + i * step] = sum / count;
    }
  }
}

/** `alpha = gain * brightness + offset`, per mask pixel. */
export interface EdgeModel {
  gain: Float32Array;
  offset: Float32Array;
}

/**
 * Guided filter (He et al.): explains the mask as a local linear function of brightness. Applied to the
 * full-size picture, that moves the soft 320 px edge onto the real edge of the garment.
 */
export function fitEdges(mask: Float32Array, light: Float32Array, size: Size, radius = 4, eps = 1e-3): EdgeModel {
  const blur = (values: Float32Array) => boxBlur(values, size, radius);
  const meanLight = blur(light);
  const meanMask = blur(mask);
  const meanBoth = blur(mask.map((m, i) => m * light[i]));
  const meanSquare = blur(light.map((l) => l * l));
  const gain = meanLight.map((l, i) => (meanBoth[i] - l * meanMask[i]) / (meanSquare[i] - l * l + eps));
  const offset = meanMask.map((m, i) => m - gain[i] * meanLight[i]);
  return { gain: blur(gain), offset: blur(offset) };
}

/** Pushes the undecided middle towards clear or solid, so edges stay thin instead of muddy. */
export function sharpen(alpha: number, low = 0.35, high = 0.8): number {
  const t = Math.min(1, Math.max(0, (alpha - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

/**
 * Writes the alpha channel of `rgba`, which shows the `crop` part of an image of size `image`.
 * The edge model covers the whole image at `maskSize` and is interpolated between its pixels.
 */
export function applyAlpha(
  rgba: Uint8ClampedArray,
  out: Size,
  edges: EdgeModel,
  maskSize: Size,
  crop: Box,
  image: Size,
): void {
  const { gain, offset } = edges;
  const last = maskSize.width - 1;
  const x0 = new Int32Array(out.width);
  const fx = new Float32Array(out.width);
  for (let x = 0; x < out.width; x++) {
    const at = ((crop.x + ((x + 0.5) * crop.width) / out.width) * maskSize.width) / image.width - 0.5;
    const clamped = Math.min(last, Math.max(0, at));
    x0[x] = Math.min(Math.max(0, last - 1), Math.floor(clamped));
    fx[x] = clamped - x0[x];
  }
  const lastRow = maskSize.height - 1;
  for (let y = 0; y < out.height; y++) {
    const at = ((crop.y + ((y + 0.5) * crop.height) / out.height) * maskSize.height) / image.height - 0.5;
    const clamped = Math.min(lastRow, Math.max(0, at));
    const y0 = Math.min(Math.max(0, lastRow - 1), Math.floor(clamped));
    const fy = clamped - y0;
    for (let x = 0; x < out.width; x++) {
      const p = y0 * maskSize.width + x0[x];
      const q = p + maskSize.width;
      const w00 = (1 - fx[x]) * (1 - fy);
      const w10 = fx[x] * (1 - fy);
      const w01 = (1 - fx[x]) * fy;
      const w11 = fx[x] * fy;
      const g = gain[p] * w00 + gain[p + 1] * w10 + gain[q] * w01 + gain[q + 1] * w11;
      const o = offset[p] * w00 + offset[p + 1] * w10 + offset[q] * w01 + offset[q + 1] * w11;
      const i = (y * out.width + x) * 4;
      rgba[i + 3] = Math.round(255 * sharpen(g * luminance(rgba[i], rgba[i + 1], rgba[i + 2]) + o));
    }
  }
}

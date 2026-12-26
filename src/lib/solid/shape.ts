import { boxBlur, dropSpecks, type Size } from "@/lib/images/maths";

/** How a garment fills out. All lengths are shares of its long side. */
export interface Fullness {
  /** Half the thickness that wide parts settle at. */
  depth: number;
  /** Thickness of the back compared with the front. */
  back: number;
  /**
   * How much a top or bottom edge closes the shape, 0 to 1. A shoe is closed all round (1). A torso or a leg is a tube:
   * low values keep it full right up to the hem.
   */
  closed: number;
  /** How far folds and seams stand out. */
  relief: number;
}

export interface Mesh {
  /** Three per point: x and y in -0.5..0.5 of the long side, z towards the viewer. */
  positions: Float32Array;
  normals: Float32Array;
  /** Two per point, from the top left of the picture. */
  uvs: Float32Array;
  /** The same points serve both sides at the rim, but each side has its own picture. */
  front: Uint32Array;
  back: Uint32Array;
}

/** Fills holes too small to be a real opening: they are flaws in the cutout. */
export function fillPinholes(mask: Float32Array, size: Size, share = 0.004): Float32Array {
  const inside = mask.reduce((sum, v) => sum + (v > 0.5 ? 1 : 0), 0);
  const { width, height } = size;
  const seen = new Uint8Array(mask.length);
  const out = mask.slice();
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || mask[start] > 0.5) continue;
    const hole = [start];
    let outer = false;
    seen[start] = 1;
    for (let i = 0; i < hole.length; i++) {
      const p = hole[i];
      const x = p % width;
      const y = (p - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        outer = true;
        continue;
      }
      for (const q of [p - 1, p + 1, p - width, p + width]) {
        if (!seen[q] && mask[q] <= 0.5) {
          seen[q] = 1;
          hole.push(q);
        }
      }
    }
    if (!outer && hole.length < inside * share) for (const p of hole) out[p] = 1;
  }
  return out;
}

/**
 * A clean, slightly rounded outline: no stray blobs, pinholes or stair steps. The outermost cells are always clear, because
 * a shape that runs off the grid would have a hole there.
 */
export function cleanMask(mask: Float32Array, size: Size): Float32Array {
  let clean = fillPinholes(dropSpecks(mask, size), size);
  for (let i = 0; i < 3; i++) clean = boxBlur(clean, size, 1);
  const { width, height } = size;
  return clean.map((v, p) => {
    const x = p % width;
    const y = (p - x) / width;
    return x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 0 : v;
  });
}

/** Average around each pixel that leaves out what is not garment, so the outline does not bleed in. */
export function blurInside(values: Float32Array, mask: Float32Array, size: Size, radius: number): Float32Array {
  const weights = mask.map((m) => (m > 0.5 ? 1 : 0));
  const sums = boxBlur(values.map((v, i) => v * weights[i]), size, radius);
  const counts = boxBlur(weights, size, radius);
  return sums.map((s, i) => (counts[i] > 1e-6 ? s / counts[i] : 0));
}

/**
 * Inflates the outline like a cushion. Solves Poisson's equation, whose square root is a circle across any strip, so a
 * sleeve becomes a tube as thick as it is wide, and wide parts level off at `depth`. In grid cells.
 */
export function inflate(mask: Float32Array, { width, height }: Size, { depth, closed }: Fullness): Float32Array {
  const u = new Float32Array(mask.length);
  const long = Math.max(width, height);
  const wy = Math.max(0.02, closed);
  // The outline runs between cells. Each cell next to it gets the true distance, or slanted sides would show steps.
  const cells: number[] = [];
  const pull = new Float32Array(mask.length * 5);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (mask[p] <= 0.5) continue;
      cells.push(p);
      const gap = (q: number) => (mask[q] > 0.5 ? 1 : Math.max(0.1, (mask[p] - 0.5) / (mask[p] - mask[q])));
      const [left, right, up, down] = [gap(p - 1), gap(p + 1), gap(p - width), gap(p + width)];
      const across = 2 / (left + right);
      const along = (2 * wy) / (up + down);
      const w = [across / left, across / right, along / up, along / down];
      const sum = w[0] + w[1] + w[2] + w[3];
      pull.set([w[0] / sum, w[1] / sum, w[2] / sum, w[3] / sum, 1 / sum], p * 5);
    }
  }
  // Over-relaxation, both colours of a chessboard in turn. The factor is the usual one for a grid of this size.
  const omega = 2 / (1 + Math.sin(Math.PI / (long / 2)));
  const colours = [0, 1].map((colour) => Int32Array.from(cells.filter((p) => ((p % width) + Math.floor(p / width)) % 2 === colour)));
  for (let round = 0; round < long * 1.5; round++) {
    for (const half of colours) {
      for (const p of half) {
        const i = p * 5;
        const next = pull[i] * u[p - 1] + pull[i + 1] * u[p + 1] + pull[i + 2] * u[p - width] + pull[i + 3] * u[p + width] + pull[i + 4];
        u[p] += omega * (next - u[p]);
      }
    }
  }
  const cap = depth * long;
  return u.map((v) => {
    const round = Math.sqrt(2 * Math.max(0, v));
    return round === 0 ? 0 : (round * cap) / Math.hypot(round, cap);
  });
}

/** Marching squares over the mask, so the rim follows the outline exactly and not the grid. */
export function buildMesh(mask: Float32Array, heights: Float32Array, { width, height }: Size, back: number): Mesh {
  const long = Math.max(width, height);
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const add = (x: number, y: number, z: number) => zs.push(z) - 1 + 0 * (xs.push(x) + ys.push(y));
  const points = new Int32Array(mask.length).fill(-1);
  const rims = new Map<number, number>();
  const inside = (p: number) => mask[p] > 0.5;
  const point = (p: number) => (points[p] < 0 ? (points[p] = add(p % width, Math.floor(p / width), heights[p])) : points[p]);
  const rim = (p: number, q: number) => {
    const [a, b] = p < q ? [p, q] : [q, p];
    const key = a * 2 + (b - a === 1 ? 0 : 1);
    let index = rims.get(key);
    if (index === undefined) {
      // Not too close to a corner: slivers have no usable direction.
      const t = Math.min(0.95, Math.max(0.05, (0.5 - mask[a]) / (mask[b] - mask[a])));
      const across = b - a === 1;
      index = add((a % width) + (across ? t : 0), Math.floor(a / width) + (across ? 0 : t), 0);
      rims.set(key, index);
    }
    return index;
  };

  const faces: number[] = [];
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const p = y * width + x;
      const corners = [p, p + 1, p + width + 1, p + width];
      const count = corners.filter(inside).length;
      if (count === 0) continue;
      const polygon: number[] = [];
      for (let i = 0; i < 4; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        if (inside(a)) polygon.push(point(a));
        if (inside(a) !== inside(b)) polygon.push(rim(a, b));
      }
      if (polygon.length === 4 && count === 4) {
        // Split along the flatter diagonal, which keeps folds smooth.
        const [a, b, c, d] = polygon;
        if (Math.abs(zs[a] - zs[c]) > Math.abs(zs[b] - zs[d])) polygon.push(polygon.shift()!);
      }
      for (let i = 2; i < polygon.length; i++) faces.push(polygon[0], polygon[i], polygon[i - 1]);
    }
  }

  const n = xs.length;
  const positions = new Float32Array(n * 6);
  const uvs = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = (xs[i] - (width - 1) / 2) / long;
    const y = ((height - 1) / 2 - ys[i]) / long;
    positions.set([x, y, zs[i] / long], i * 3);
    positions.set([x, y, (-zs[i] * back) / long], (n + i) * 3);
    const uv = [(xs[i] + 0.5) / width, (ys[i] + 0.5) / height];
    uvs.set(uv, i * 2);
    uvs.set(uv, (n + i) * 2);
  }
  const front = Uint32Array.from(faces);
  const rear = new Uint32Array(front.length);
  for (let i = 0; i < front.length; i += 3) rear.set([front[i] + n, front[i + 2] + n, front[i + 1] + n], i);
  return { positions, normals: smoothNormals(positions, [front, rear], rims.values(), n), uvs, front, back: rear };
}

function smoothNormals(positions: Float32Array, sides: Uint32Array[], rims: Iterable<number>, n: number): Float32Array {
  const normals = new Float32Array(positions.length);
  for (const faces of sides) {
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = [faces[i] * 3, faces[i + 1] * 3, faces[i + 2] * 3];
      const [ux, uy, uz] = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
      const [vx, vy, vz] = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
      const face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const p of [a, b, c]) for (let k = 0; k < 3; k++) normals[p + k] += face[k];
    }
  }
  // Front and back meet at the rim and must agree there, or a crease would show.
  for (const rim of rims) {
    for (let k = 0; k < 3; k++) normals[rim * 3 + k] = normals[(rim + n) * 3 + k] = normals[rim * 3 + k] + normals[(rim + n) * 3 + k];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length > 0) for (let k = 0; k < 3; k++) normals[i + k] /= length;
    else normals[i + 2] = i < normals.length / 2 ? 1 : -1;
  }
  return normals;
}

/** Folds are darker than the cloth around them. Returns that difference, -1 to 1, without large light changes. */
export function foldsOf(light: Float32Array, mask: Float32Array, size: Size, fine: number, coarse: number): Float32Array {
  const near = blurInside(light, mask, size, fine);
  const far = blurInside(light, mask, size, coarse);
  return near.map((v, i) => (mask[i] > 0.5 ? Math.max(-1, Math.min(1, (v - far[i]) * 4)) : 0));
}

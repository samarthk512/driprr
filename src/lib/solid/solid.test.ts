import { describe, expect, it } from "vitest";
import { boxOf, needsMirror, overlap } from "./align";
import { writeGlb } from "./glb";
import { lookOf } from "./look";
import { clothColour, normalMap, spreadColour } from "./paint";
import { buildMesh, cleanMask, inflate, type Mesh } from "./shape";

const size = { width: 80, height: 60 };
const draw = (inside: (x: number, y: number) => boolean) =>
  Float32Array.from({ length: size.width * size.height }, (_, i) => (inside(i % size.width, Math.floor(i / size.width)) ? 1 : 0));
const disc = draw((x, y) => Math.hypot(x - 40, y - 30) < 20);
const shape = (mask: Float32Array, more = {}) => {
  const clean = cleanMask(mask, size);
  const heights = inflate(clean, size, { depth: 0.5, back: 1, closed: 1, relief: 0, ...more });
  return { heights, mesh: buildMesh(clean, heights, size, 0.8) };
};

/** Edges that only one triangle uses. Front and back count as joined where their points coincide, which is at the rim. */
function openEdges({ positions, front, back }: Mesh): number {
  const at = (i: number) => `${positions[i * 3]},${positions[i * 3 + 1]},${positions[i * 3 + 2] === 0 ? 0 : positions[i * 3 + 2]}`;
  const edges = new Map<string, number>();
  for (const faces of [front, back]) {
    for (let i = 0; i < faces.length; i++) {
      const [a, b] = [at(faces[i]), at(faces[i % 3 === 2 ? i - 2 : i + 1])];
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
    }
  }
  return [...edges].filter(([edge, count]) => edges.get(edge.split("|").reverse().join("|")) !== count).length;
}

describe("the shape", () => {
  it("turns a disc into a round cushion", () => {
    const { heights } = shape(disc, { depth: 10 });
    const middle = heights[30 * 80 + 40];
    expect(middle).toBeGreaterThan(10);
    expect(middle).toBeLessThan(20);
    expect(heights[30 * 80 + 55]).toBeLessThan(middle);
    expect(heights[30 * 80 + 55]).toBeCloseTo(heights[30 * 80 + 25], 3);
    expect(heights[0]).toBe(0);
  });

  it("levels wide parts off at the depth it was given", () => {
    expect(Math.max(...shape(disc, { depth: 0.05 }).heights)).toBeLessThanOrEqual(0.05 * 80);
  });

  it("keeps a tube full up to its hem", () => {
    const leg = draw((x, y) => x > 30 && x < 50 && y > 5 && y < 55);
    const nearHem = (closed: number) => { const { heights } = shape(leg, { closed }); return heights[52 * 80 + 40] / heights[30 * 80 + 40]; };
    expect(nearHem(0.1)).toBeGreaterThan(nearHem(1) + 0.1);
  });

  it.each([
    ["a disc", disc],
    ["a ring, with its opening", draw((x, y) => Math.abs(Math.hypot(x - 40, y - 30) - 18) < 5)],
    ["two separate shoes", draw((x, y) => (x > 8 && x < 34 || x > 46 && x < 72) && y > 15 && y < 45)],
    ["something cut off by the edge of the photo", draw((x, y) => x > 40 && y > 20)],
    ["the whole photo", draw(() => true)],
  ])("is watertight and has sound normals: %s", (_what, mask) => {
    const { mesh } = shape(mask);
    expect(mesh.front.length).toBeGreaterThan(300);
    expect(openEdges(mesh)).toBe(0);
    for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.hypot(...mesh.normals.subarray(i, i + 3))).toBeCloseTo(1, 3);
    expect([...mesh.front].every((i) => mesh.normals[i * 3 + 2] > -0.05)).toBe(true);
    expect([...mesh.back].every((i) => mesh.normals[i * 3 + 2] < 0.05)).toBe(true);
  });

  it("closes flaws in a cutout but keeps real openings", () => {
    const at = (mask: Float32Array) => cleanMask(mask, size)[30 * 80 + 40];
    expect(at(draw((x, y) => Math.hypot(x - 40, y - 30) < 20 && !(x === 40 && y === 30)))).toBeGreaterThan(0.9);
    expect(at(draw((x, y) => Math.abs(Math.hypot(x - 40, y - 30) - 15) < 5))).toBe(0);
  });

  it("survives an empty cutout", () => {
    expect(shape(draw(() => false)).mesh.front).toHaveLength(0);
  });
});

describe("the paint", () => {
  const two = { width: 8, height: 4 };
  const pixels = () => new Uint8ClampedArray(two.width * two.height * 4).fill(255);

  it("replaces the photo's background with the colours next to it", () => {
    const rgba = pixels();
    for (let i = 0; i < rgba.length; i += 4) rgba.set((i / 4) % 8 < 4 ? [200, 10, 10, 255] : [0, 255, 0, 100], i);
    const out = spreadColour(rgba, two);
    for (let i = 0; i < out.length; i += 4) expect([...out.subarray(i, i + 4)]).toEqual([200, 10, 10, 255]);
  });

  it("finds the cloth under a print", () => {
    const rgba = pixels();
    for (let i = 0; i < rgba.length; i += 4) rgba.set(i / 4 < 24 ? [20, 20, 60, 255] : [250, 250, 250, 255], i);
    expect(clothColour(rgba)).toEqual([20, 20, 60]);
  });

  it("draws a flat surface as facing the viewer", () => {
    expect([...normalMap(new Float32Array(32), two, 1).subarray(0, 4)]).toEqual([128, 128, 255, 255]);
  });
});

describe("a picture of the back", () => {
  const cut = (inside: (x: number, y: number) => boolean) => {
    const rgba = new Uint8ClampedArray(size.width * size.height * 4);
    draw(inside).forEach((v, i) => { rgba[i * 4 + 3] = v * 255; });
    return rgba;
  };
  // A shoe pointing left: low toe, high heel.
  const left = cut((x, y) => x >= 10 && x < 70 && y >= 50 - (x - 10) / 2 && y < 50);
  const right = cut((x, y) => x >= 10 && x < 70 && y >= 50 - (69 - x) / 2 && y < 50);

  it("finds where the garment is", () => {
    expect(boxOf(cut((x, y) => x >= 10 && x < 30 && y >= 5 && y < 50), size)).toEqual({ x: 10, y: 5, width: 20, height: 45 });
    expect(boxOf(cut(() => false), size)).toBeNull();
  });

  it("is mirrored like any back, except for the other shoe of a pair", () => {
    expect(overlap(left, left)).toBe(1);
    expect(overlap(left, right)).toBeLessThan(0.8);
    expect(needsMirror(left, right, left)).toBe(true);
    expect(needsMirror(left, left, right)).toBe(false);
    // Clothes look the same either way round, so nothing can be told from them.
    expect(needsMirror(left, left, left)).toBe(true);
  });
});

describe("the look", () => {
  it("knows how thick things are and what their back shows", () => {
    const kind = { category: null, subcategory: null, pattern: null, material: null };
    const of = (more: object) => lookOf({ ...kind, ...more });
    expect(of({ category: "outerwear", subcategory: "puffer" }).depth).toBeGreaterThan(of({ category: "top", subcategory: "t-shirt" }).depth);
    expect(of({ category: "top", pattern: "graphic" }).rear).toBe("plain");
    expect(of({ category: "top", pattern: "striped" }).rear).toBe("same");
    expect(of({ category: "footwear" }).rear).toBe("same");
    expect(of({ material: "Leather" }).roughness).toBeLessThan(of({ material: "wool" }).roughness);
    expect(of({}).depth).toBeGreaterThan(0);
  });
});

describe("the file", () => {
  it("is a well-formed GLB", () => {
    const { mesh } = shape(disc);
    const picture = { bytes: new Uint8Array([1, 2, 3, 4, 5]), mime: "image/jpeg" as const };
    const file = writeGlb(mesh, { front: picture, back: picture, normals: picture, roughness: 0.9 });
    const view = new DataView(file.buffer);
    expect([view.getUint32(0, true), view.getUint32(4, true), view.getUint32(8, true)]).toEqual([0x46546c67, 2, file.length]);
    const length = view.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + length)));
    expect(view.getUint32(20 + length, true)).toBe(json.buffers[0].byteLength);
    expect(file.length).toBe(28 + length + json.buffers[0].byteLength);
    for (const part of json.bufferViews) {
      expect(part.byteOffset % 4).toBe(0);
      expect(part.byteOffset + part.byteLength).toBeLessThanOrEqual(json.buffers[0].byteLength);
    }
    expect(json.accessors[0].min[2]).toBeCloseTo(-0.8 * json.accessors[0].max[2], 4);
  });
});

import type { ModelMaker, Progress } from "./types";

/** An orange box for tests and offline development. Nobody can take it for a shoe. */
export class MockModelMaker implements ModelMaker {
  async submit(): Promise<string> {
    return `mock-${crypto.randomUUID()}`;
  }

  async check(): Promise<Progress> {
    return { state: "ready", file: box() };
  }
}

/** The smallest valid GLB: eight corners, twelve triangles, one colour. */
export function box(): Uint8Array {
  const corners = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? 1 : -1, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5]));
  const triangles = new Uint16Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);
  const scene = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.35, 0.05, 1], metallicFactor: 0 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -0.5, -0.5], max: [1, 0.5, 0.5] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
    ],
    bufferViews: [{ buffer: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }],
    buffers: [{ byteLength: 168 }],
  });
  const text = new TextEncoder().encode(scene.padEnd(Math.ceil(scene.length / 4) * 4));
  const file = new Uint8Array(12 + 8 + text.length + 8 + 168);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, text.length, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  file.set(text, 20);
  view.setUint32(20 + text.length, 168, true);
  view.setUint32(24 + text.length, 0x004e4942, true);
  file.set(new Uint8Array(corners.buffer), 28 + text.length);
  file.set(new Uint8Array(triangles.buffer), 28 + text.length + 96);
  return file;
}

import type { Mesh } from "./shape";

export interface Picture {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
}

export interface Skin {
  front: Picture;
  back: Picture;
  /** Folds of the front. */
  normals: Picture;
  /** Folds of the back, when it has a photo of its own. */
  backNormals?: Picture;
  /** 0 is a mirror, 1 is chalk. */
  roughness: number;
}

const FLOAT = 5126;
const UINT = 5125;

/** Packs a mesh and its pictures as a binary glTF file, the format every 3D viewer reads. */
export function writeGlb(mesh: Mesh, skin: Skin): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const bufferViews: object[] = [];
  let length = 0;
  const view = (data: ArrayBufferView, target?: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(target && { target }) });
    parts.push(bytes);
    length += pad(bytes.length);
    return bufferViews.length - 1;
  };
  const accessors: object[] = [];
  const accessor = (data: Float32Array | Uint32Array, type: "VEC3" | "VEC2" | "SCALAR", extra: object = {}) =>
    accessors.push({
      bufferView: view(data, type === "SCALAR" ? 34963 : 34962), componentType: type === "SCALAR" ? UINT : FLOAT,
      count: data.length / { VEC3: 3, VEC2: 2, SCALAR: 1 }[type], type, ...extra,
    }) - 1;

  const attributes = {
    POSITION: accessor(mesh.positions, "VEC3", bounds(mesh.positions)),
    NORMAL: accessor(mesh.normals, "VEC3"),
    TEXCOORD_0: accessor(mesh.uvs, "VEC2"),
  };
  const pictures = [skin.front, skin.back, skin.normals, ...(skin.backNormals ? [skin.backNormals] : [])];
  const surface = (index: number) => ({
    baseColorTexture: { index }, metallicFactor: 0, roughnessFactor: skin.roughness,
  });
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: "2.0", generator: "driprr" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{
      primitives: [
        { attributes, indices: accessor(mesh.front, "SCALAR"), material: 0 },
        { attributes, indices: accessor(mesh.back, "SCALAR"), material: 1 },
      ],
    }],
    materials: [{ pbrMetallicRoughness: surface(0), normalTexture: { index: 2 } }, {
      pbrMetallicRoughness: surface(1), ...(skin.backNormals && { normalTexture: { index: 3 } }),
    }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    textures: pictures.map((_, source) => ({ source, sampler: 0 })),
    images: pictures.map(({ bytes, mime }) => ({ bufferView: view(bytes), mimeType: mime })),
    accessors, bufferViews, buffers: [{ byteLength: length }],
  }));

  const file = new Uint8Array(12 + 8 + pad(json.length) + 8 + length);
  const header = new DataView(file.buffer);
  [0x46546c67, 2, file.length, pad(json.length), 0x4e4f534a].forEach((value, i) => header.setUint32(i * 4, value, true));
  file.fill(0x20, 20, 20 + pad(json.length));
  file.set(json, 20);
  let at = 20 + pad(json.length);
  header.setUint32(at, length, true);
  header.setUint32(at + 4, 0x004e4942, true);
  at += 8;
  for (const part of parts) {
    file.set(part, at);
    at += pad(part.length);
  }
  return file;
}

const pad = (n: number) => Math.ceil(n / 4) * 4;

function bounds(positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  return { min, max };
}

import { fitWithin, toLuminance, type Size } from "@/lib/images/maths";
import { boxOf, needsMirror } from "./align";
import { writeGlb, type Picture } from "./glb";
import { lookOf, type Kind, type Look } from "./look";
import { blendSides, clothColour, normalMap, softSides, spreadColour } from "./paint";
import { buildMesh, cleanMask, foldsOf, inflate } from "./shape";

/** Cells along the long side. Enough for a smooth outline, few enough for a phone. */
const GRID = 230;
/** Clear cells all round, so that smoothing the outline never pushes it off the grid. */
const MARGIN = 4;
const FRONT_MAX = 1000;
const BACK_MAX = 512;

type Canvas = { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D };

function canvasOf({ width, height }: Size): Canvas {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas");
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

function pixelsOf(image: ImageBitmap, size: Size, margin = 0): Uint8ClampedArray {
  const { context } = canvasOf(size);
  context.drawImage(image, margin, margin, size.width - 2 * margin, size.height - 2 * margin);
  return context.getImageData(0, 0, size.width, size.height).data;
}

async function pictureOf(rgba: Uint8ClampedArray<ArrayBuffer>, size: Size, quality: number): Promise<Picture> {
  const { canvas, context } = canvasOf(size);
  context.putImageData(new ImageData(rgba, size.width, size.height), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: "image/jpeg" };
}

/** The back picture, stretched so that it lies on the front's outline. Null when either picture is empty. */
async function backOnFront(cutout: Blob, front: Uint8ClampedArray, size: Size): Promise<Uint8ClampedArray | null> {
  const image = await createImageBitmap(cutout);
  try {
    const small = fitWithin({ width: image.width, height: image.height }, BACK_MAX);
    const from = boxOf(pixelsOf(image, small), small);
    const to = boxOf(front, size);
    if (!from || !to) return null;
    const scale = image.width / small.width;
    const place = (mirror: boolean) => {
      const { context } = canvasOf(size);
      if (mirror) context.setTransform(-1, 0, 0, 1, 2 * to.x + to.width, 0);
      context.drawImage(image, from.x * scale, from.y * scale, from.width * scale, from.height * scale, to.x, to.y, to.width, to.height);
      return context.getImageData(0, 0, size.width, size.height).data;
    };
    const [plain, mirrored] = [place(false), place(true)];
    return needsMirror(front, plain, mirrored) ? mirrored : plain;
  } finally {
    image.close();
  }
}

/**
 * Turns a cutout into a 3D file: its outline inflated to the garment's usual thickness, dressed in its own photo.
 * With a cutout of the back, the back shows that. Without, it is made up from the front.
 */
export async function buildSolid(cutout: Blob, kind: Kind, backCutout: Blob | null = null): Promise<Blob> {
  const image = await createImageBitmap(cutout);
  try {
    const look = lookOf(kind);

    const inner = fitWithin({ width: image.width * GRID, height: image.height * GRID }, GRID - 2 * MARGIN);
    const grid = { width: inner.width + 2 * MARGIN, height: inner.height + 2 * MARGIN };
    const small = pixelsOf(image, grid, MARGIN);
    const mask = cleanMask(Float32Array.from({ length: grid.width * grid.height }, (_, i) => small[i * 4 + 3] / 255), grid);
    const heights = inflate(mask, grid, look);
    const folds = foldsOf(toLuminance(small), mask, grid, 1, 9);
    const long = Math.max(grid.width, grid.height);
    // Fades out towards the rim, where the shape is thin.
    for (let i = 0; i < heights.length; i++) {
      heights[i] = Math.max(0, heights[i] + folds[i] * look.relief * long * smooth(heights[i] / (0.075 * long)));
    }
    const mesh = buildMesh(mask, heights, grid, look.back);

    const frontSize = fitWithin({ width: image.width, height: image.height }, FRONT_MAX);
    // The mesh covers the picture plus the margin.
    fitUvs(mesh.uvs, grid);
    const front = pixelsOf(image, frontSize);
    const light = toLuminance(front);
    const solid = Float32Array.from(light, (_, i) => front[i * 4 + 3] / 255);
    const step = Math.max(frontSize.width, frontSize.height) / GRID;
    const detail = foldsOf(light, solid, frontSize, 1, Math.round(4 * step));

    const realBack = backCutout && (await backOnFront(backCutout, front, frontSize));
    const backSize = realBack ? frontSize : fitWithin(frontSize, BACK_MAX);
    const back = pixelsOf(image, backSize);
    // Both pictures end in the same colours, so no seam shows where they meet.
    const sides = softSides(back, backSize, look.sides);
    let backNormals: Picture | undefined;
    if (realBack) {
      const backLight = toLuminance(realBack);
      const backSolid = Float32Array.from(backLight, (_, i) => realBack[i * 4 + 3] / 255);
      const backDetail = foldsOf(backLight, backSolid, backSize, 1, Math.round(4 * step));
      backNormals = await pictureOf(normalMap(backDetail, backSize, foldStrength(look)), backSize, 0.9);
      // The two outlines never match exactly, so the back's colours run on to wherever the front ends.
      const spread = spreadColour(realBack, backSize);
      for (let i = 0; i < back.length; i += 4) for (let c = 0; c < 3; c++) back[i + c] = spread[i + c];
    } else if (look.rear === "plain") {
      paintPlain(back, backSize);
    }
    blendSides(back, sides);
    blendSides(front, softSides(front, frontSize, look.sides));

    const file = writeGlb(mesh, {
      front: await pictureOf(spreadColour(front, frontSize), frontSize, 0.9),
      back: await pictureOf(spreadColour(back, backSize), backSize, 0.88),
      normals: await pictureOf(normalMap(detail, frontSize, foldStrength(look)), frontSize, 0.9),
      backNormals,
      roughness: look.roughness,
    });
    return new Blob([file], { type: "model/gltf-binary" });
  } finally {
    image.close();
  }
}

const foldStrength = (look: Look) => Math.min(1, look.relief * 60);

function fitUvs(uvs: Float32Array, { width, height }: Size) {
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = (uvs[i] * width - MARGIN) / (width - 2 * MARGIN);
    uvs[i + 1] = (uvs[i + 1] * height - MARGIN) / (height - 2 * MARGIN);
  }
}

const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};

/** Leaves the garment's cloth with a hint of the front's folds, but none of its print. */
function paintPlain(pixels: Uint8ClampedArray, size: Size): void {
  const cloth = clothColour(pixels);
  const mask = Float32Array.from({ length: size.width * size.height }, (_, i) => pixels[i * 4 + 3] / 255);
  const folds = foldsOf(toLuminance(pixels), mask, size, 3, 24);
  for (let i = 0; i < folds.length; i++) {
    const shade = 1 + Math.max(-0.12, Math.min(0.12, folds[i] * 0.25));
    for (let c = 0; c < 3; c++) pixels[i * 4 + c] = cloth[c] * shade;
  }
}

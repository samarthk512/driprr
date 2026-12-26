/**
 * Background removal, off the main thread. `cutout.ts` sends one photo at a time.
 *
 * ONNX Runtime is loaded from public/ort with the browser's own `import()`, not bundled. Bundling it makes
 * Turbopack emit a second copy of the 14 MB .wasm file.
 */
import type * as Ort from "onnxruntime-web/wasm";
import {
  applyAlpha,
  boundingBox,
  cropBox,
  dropSpecks,
  fitEdges,
  fitWithin,
  isTrustworthy,
  measureMask,
  MODEL_SIZE,
  normalise,
  toLuminance,
  toModelInput,
  type MaskQuality,
} from "./maths";

export interface CutoutRequest {
  image: Blob;
  evenIfDoubtful: boolean;
}
export interface CutoutReply {
  /** Null when the mask was not good enough, or on a failure. */
  cutout: Blob | null;
  quality?: MaskQuality;
  /** "setup": the runtime or model did not load. "photo": this photo could not be processed. */
  failed?: "setup" | "photo";
  /** For debugging only. */
  error?: string;
}

const MAX_SIDE = 1000;
const MASK = { width: MODEL_SIZE, height: MODEL_SIZE };

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<CutoutRequest>) => void) | null;
  postMessage(reply: CutoutReply): void;
};

async function load() {
  const url = (path: string) => new URL(path, self.location.origin).href;
  const ort: typeof Ort = await import(/* turbopackIgnore: true */ url("/ort/ort.wasm.bundle.min.mjs"));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: url("/ort/ort-wasm-simd-threaded.wasm") };
  const response = await fetch(url("/models/u2netp.onnx"));
  if (!response.ok) throw new Error(`Model request failed: ${response.status}`);
  const session = await ort.InferenceSession.create(new Uint8Array(await response.arrayBuffer()), {
    executionProviders: ["wasm"],
  });
  return { ort, session };
}

type Model = Awaited<ReturnType<typeof load>>;
let model: Model | undefined;

async function predict({ ort, session }: Model, rgba: Uint8ClampedArray): Promise<Float32Array> {
  const input = new ort.Tensor("float32", toModelInput(rgba), [1, 3, MODEL_SIZE, MODEL_SIZE]);
  // The first output is the fused mask, the others are coarser side outputs.
  const [name] = session.outputNames;
  const output = (await session.run({ [session.inputNames[0]]: input }, [name]))[name];
  const raw = Float32Array.from(output.data as Float32Array);
  output.dispose();
  return raw;
}

function draw(bitmap: ImageBitmap, source: { x: number; y: number; width: number; height: number }, out: typeof MASK) {
  const canvas = new OffscreenCanvas(out.width, out.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, source.x, source.y, source.width, source.height, 0, 0, out.width, out.height);
  return { canvas, context, pixels: context.getImageData(0, 0, out.width, out.height) };
}

async function cutOut(model: Model, { image: photo, evenIfDoubtful }: CutoutRequest): Promise<CutoutReply> {
  const bitmap = await createImageBitmap(photo);
  try {
    const small = draw(bitmap, { x: 0, y: 0, width: bitmap.width, height: bitmap.height }, MASK).pixels.data;
    const raw = await predict(model, small);
    const mask = dropSpecks(normalise(raw), MASK);
    const quality = measureMask(raw, mask, MASK);
    const box = boundingBox(mask, MASK);
    if (!box || !(evenIfDoubtful || isTrustworthy(quality))) return { cutout: null, quality };

    const crop = cropBox(box, MASK, bitmap);
    const size = fitWithin(crop, MAX_SIDE);
    const { canvas, context, pixels } = draw(bitmap, crop, size);
    applyAlpha(pixels.data, size, fitEdges(mask, toLuminance(small), MASK), MASK, crop, bitmap);
    context.putImageData(pixels, 0, 0);
    // Browsers that cannot write WebP (Safari) return a PNG here, which also keeps the alpha.
    return { cutout: await canvas.convertToBlob({ type: "image/webp", quality: 0.85 }), quality };
  } finally {
    bitmap.close();
  }
}

worker.onmessage = async ({ data }) => {
  try {
    model ??= await load();
    worker.postMessage(await cutOut(model, data));
  } catch (error) {
    worker.postMessage({ cutout: null, failed: model ? "photo" : "setup", error: String(error) });
  }
};

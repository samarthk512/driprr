// Copies the ONNX Runtime files the background-removal worker loads into public/ort, so the browser never
// needs a CDN. Run after every install: the JavaScript and the .wasm must come from the same version.
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const from = path.join(root, "node_modules/onnxruntime-web/dist");
const to = path.join(root, "public/ort");

// The CPU-only bundle. Despite its name, the .wasm is also the single-threaded build: with
// `numThreads = 1` it starts no threads and needs no cross-origin isolation headers.
const files = ["ort.wasm.bundle.min.mjs", "ort-wasm-simd-threaded.wasm"];

await mkdir(to, { recursive: true });
for (const file of files) await copyFile(path.join(from, file), path.join(to, file));
console.log(`Copied ${files.length} ONNX Runtime files to public/ort`);

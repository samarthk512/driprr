import type { Kind } from "./look";
import type { SolidReply, SolidRequest } from "./solid.worker";

export type { Kind } from "./look";

const TIMEOUT_MS = 30_000;

/** Makes a 3D file from a cutout and, if there is one, a cutout of the back, on this device and off the main thread. Null when that fails. */
export function makeSolid(cutout: Blob, kind: Kind, back: Blob | null = null): Promise<Blob | null> {
  if (typeof Worker === "undefined") return Promise.resolve(null);
  const worker = new Worker(new URL("./solid.worker.ts", import.meta.url), { type: "module" });
  return new Promise<Blob | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    worker.onerror = () => resolve(null);
    worker.onmessage = ({ data }: MessageEvent<SolidReply>) => {
      clearTimeout(timer);
      resolve(data);
    };
    worker.postMessage({ cutout, kind, back } satisfies SolidRequest);
  }).finally(() => worker.terminate());
}

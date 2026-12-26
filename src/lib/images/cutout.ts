import type { CutoutReply, CutoutRequest } from "./cutout.worker";

/** The first photo also downloads the model and the runtime, about 8 MB compressed. */
const FIRST_TIMEOUT_MS = 90_000;
const TIMEOUT_MS = 30_000;
/** After a failed setup, photos queued behind it are not made to wait for the same failure again. */
const PAUSE_MS = 60_000;
/** The model holds a few hundred MB, which a phone wants back. Starting again from the HTTP cache is quick. */
const IDLE_MS = 30_000;

let worker: Worker | undefined;
/** Whether the current worker has loaded the model. */
let ready = false;
let pausedUntil = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Cuts the garment out of its background: WebP with alpha (PNG where the browser cannot write WebP), cropped,
 * at most 1000 px. Never throws. Null means "show the original photo": the result was doubtful, or it failed.
 * `evenIfDoubtful` also returns a rough result, for uses where any outline beats none.
 * Calls run one at a time in the order they were made.
 */
export function createCutout(image: Blob, { evenIfDoubtful = false } = {}): Promise<Blob | null> {
  const result = queue.then(() => run({ image, evenIfDoubtful })).catch(() => null);
  queue = result;
  return result;
}

async function run(request: CutoutRequest): Promise<Blob | null> {
  if (typeof Worker === "undefined" || Date.now() < pausedUntil) return null;
  clearTimeout(idleTimer);
  const { cutout, failed } = await ask(request);
  if (failed === "setup") {
    // The runtime cannot start twice in one worker, so the next attempt needs a new one.
    stop();
    pausedUntil = Date.now() + PAUSE_MS;
  } else if (worker) {
    ready = true;
    idleTimer = setTimeout(stop, IDLE_MS);
  }
  return cutout;
}

function stop() {
  worker?.terminate();
  worker = undefined;
  ready = false;
}

function ask(request: CutoutRequest): Promise<CutoutReply> {
  worker ??= new Worker(new URL("./cutout.worker.ts", import.meta.url), { type: "module" });
  const current = worker;
  return new Promise((resolve) => {
    // Crashed or too slow. A worker that had been working is replaced, and the next photo gets its chance.
    const giveUp = () => {
      clearTimeout(timer);
      const failed = ready ? "photo" : "setup";
      stop();
      resolve({ cutout: null, failed });
    };
    const timer = setTimeout(giveUp, ready ? TIMEOUT_MS : FIRST_TIMEOUT_MS);
    current.onerror = giveUp;
    current.onmessage = ({ data }: MessageEvent<CutoutReply>) => {
      clearTimeout(timer);
      resolve(data);
    };
    current.postMessage(request);
  });
}

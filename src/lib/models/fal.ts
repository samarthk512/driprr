import { MakerRefused, MakerUnavailable, type ModelMaker, type Progress } from "./types";

const QUEUE = "https://queue.fal.run/fal-ai/trellis-2";
const REQUEST_ID = /^[A-Za-z0-9-]{8,80}$/;
/** Must stay below the storage bucket's limit. */
const MAX_BYTES = 25 * 1024 * 1024;
const QUICK = 20_000;
const DOWNLOAD = 60_000;
/** fal's copy of the model. Ours is made within minutes, so theirs can go the next day. */
const KEEP_SECONDS = 24 * 60 * 60;

/** Trellis 2 on fal.ai. $0.30 for each accepted job at this resolution (December 2026). */
export class FalModelMaker implements ModelMaker {
  constructor(private readonly apiKey: string, private readonly fetcher: typeof fetch = fetch) {}

  async submit(photoUrl: string): Promise<string> {
    // Never retried: a lost answer does not mean a lost job, and each job costs money.
    const response = await this.call(QUEUE, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Do not keep the request, which holds a link to the photo.
        "X-Fal-Store-IO": "0",
        "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: KEEP_SECONDS }),
      },
      // Few enough points for a phone; most of what you see is in the texture.
      body: JSON.stringify({ image_url: photoUrl, resolution: 1024, texture_size: 2048, decimation_target: 60_000 }),
    });
    if (response.status >= 400 && response.status < 500) throw new MakerRefused(response.status);
    if (!response.ok) throw new MakerUnavailable(`submit: HTTP ${response.status}`);
    const { request_id: id } = await read<{ request_id?: unknown }>(response);
    if (typeof id !== "string" || !REQUEST_ID.test(id)) throw new MakerUnavailable("submit: no request id");
    return id;
  }

  async check(requestId: string): Promise<Progress> {
    const job = `${QUEUE}/requests/${requestId}`;
    const status = await this.call(`${job}/status`);
    if (isGone(status)) return { state: "failed" };
    if (!status.ok) throw new MakerUnavailable(`status: HTTP ${status.status}`);
    const { status: phase, error } = await read<{ status?: unknown; error?: unknown }>(status);
    if (phase !== "COMPLETED") return { state: "making" };
    if (error) return { state: "failed" };

    const result = await this.call(job);
    if (isGone(result)) return { state: "failed" };
    if (!result.ok) throw new MakerUnavailable(`result: HTTP ${result.status}`);
    const url = (await read<{ model_glb?: { url?: unknown } }>(result)).model_glb?.url;
    if (typeof url !== "string" || !url.startsWith("https://")) return { state: "failed" };
    return { state: "ready", file: await this.download(url) };
  }

  private async download(url: string): Promise<Uint8Array> {
    // The file is public to anyone with its address, so our key stays out of this request.
    const response = await this.reach(url, { signal: AbortSignal.timeout(DOWNLOAD) });
    if (!response.ok) throw new MakerUnavailable(`download: HTTP ${response.status}`);
    if (Number(response.headers.get("content-length")) > MAX_BYTES) throw new MakerUnavailable("download: too large");
    let file: Uint8Array;
    try {
      file = new Uint8Array(await response.arrayBuffer());
    } catch {
      throw new MakerUnavailable("download: interrupted");
    }
    if (file.byteLength > MAX_BYTES) throw new MakerUnavailable("download: too large");
    if (new TextDecoder().decode(file.subarray(0, 4)) !== "glTF") throw new MakerUnavailable("download: not a GLB file");
    return file;
  }

  private call(url: string, init: RequestInit = {}): Promise<Response> {
    return this.reach(url, {
      ...init, headers: { ...init.headers, Authorization: `Key ${this.apiKey}` }, signal: AbortSignal.timeout(QUICK),
    });
  }

  private async reach(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetcher(url, { ...init, cache: "no-store" });
    } catch {
      throw new MakerUnavailable("no connection or timeout");
    }
  }
}

/** The job was refused, failed on its input, or has expired. A key problem (401, 403) or 429 says nothing about the job. */
const isGone = ({ status }: Response) => [400, 404, 410, 422].includes(status);

async function read<T extends object>(response: Response): Promise<T> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) return body as T;
  } catch {
    // Handled below: not JSON is as useless as the wrong JSON.
  }
  throw new MakerUnavailable("unreadable answer");
}

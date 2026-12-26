import { afterEach, describe, expect, it, vi } from "vitest";
import { getVisionProvider } from "./index";
import { GeminiVisionProvider, retryDelaySeconds } from "./gemini";
import { VisionBadResponse, VisionRateLimited, VisionUnavailable } from "./types";

const answer = JSON.stringify({ is_garment: false, multiple_garments: false, attributes: null, confidence: {} });
const ok = (content: string | null = answer, finish_reason = "stop") => () => Response.json({ choices: [{ finish_reason, message: { content } }] });
const status = (code: number, body = "") => () => new Response(body, { status: code });
const throws = (error: Error) => (): Response => { throw error; };

function setup(...replies: (() => Response)[]) {
  let time = 0;
  const waits: number[] = [];
  const fetch = vi.fn<(url: unknown, init?: RequestInit) => Promise<Response>>(async () => {
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected call");
    return reply();
  });
  const provider = new GeminiVisionProvider({
    apiKey: "key", model: "main", fallbackModel: "spare", fetch: fetch as unknown as typeof globalThis.fetch,
    sleep: async (ms) => { waits.push(ms); time += ms; }, now: () => time,
  });
  return {
    waits, fetch, advance: (ms: number) => { time += ms; },
    run: () => provider.tagGarment(new Uint8Array([1, 2, 3]), "image/jpeg"),
    models: () => fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model),
  };
}

describe("GeminiVisionProvider", () => {
  it("sends the photo as a data URI and the key as a bearer token", async () => {
    const { run, fetch } = setup(ok());
    expect(await run()).toMatchObject({ is_garment: false, model: "main" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer key" });
    const body = JSON.parse(String(init?.body));
    expect(body.messages[1].content[1].image_url.url).toBe("data:image/jpeg;base64,AQID");
    expect(body.response_format.type).toBe("json_schema");
  });

  it("retries an overloaded model with backoff, then uses the fallback and names it", async () => {
    const { run, models, waits } = setup(status(503), throws(new TypeError("fetch failed")), ok());
    expect(await run()).toMatchObject({ model: "spare" });
    expect(models()).toEqual(["main", "main", "spare"]);
    expect(waits).toEqual([1000, 1500]);
  });

  it("goes straight to the fallback when the model no longer exists", async () => {
    const { run, models } = setup(status(404), ok());
    await run();
    expect(models()).toEqual(["main", "spare"]);
  });

  it("gives up after three attempts, or when the time is used up", async () => {
    await expect(setup(status(503), status(500), status(503)).run()).rejects.toBeInstanceOf(VisionUnavailable);
    const slow = setup(() => { slow.advance(48_000); throw new DOMException("", "TimeoutError"); });
    await expect(slow.run()).rejects.toThrow(/timed out/);
    expect(slow.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry a rate limit or a refused request", async () => {
    const limited = setup(status(429, '[{"error":{"details":[{"retryDelay":"12.2s"}]}}]'));
    await expect(limited.run()).rejects.toEqual(new VisionRateLimited(13));
    const refused = setup(status(400, "secret details"));
    await expect(refused.run()).rejects.toThrow(/^Gemini refused the request: HTTP 400$/);
    expect(refused.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([ok(null), ok("not json"), ok(answer, "length"), ok(answer, "content_filter"), status(200, "<html>"), status(200, "{}")])(
    "reports an unusable answer (%#)", async (reply) => {
      await expect(setup(reply).run()).rejects.toBeInstanceOf(VisionBadResponse);
    });
});

describe("retryDelaySeconds", () => {
  it.each([
    ['{"retryDelay": "31s"}', {}, 31], ["Please retry in 4.5s.", {}, 5], ["", { "retry-after": "7" }, 7], ["", {}, 30],
    ['{"quotaId":"GenerateRequestsPerDayPerProject","retryDelay":"3s"}', {}, 3600], ['{"retryDelay":"0s"}', {}, 30],
  ])("%s %j -> %d", (body, headers, seconds) => {
    expect(retryDelaySeconds(new Headers(headers as Record<string, string>), body)).toBe(seconds);
  });
});

describe("getVisionProvider", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the mock only when asked, and never as a stand-in for a missing key", async () => {
    vi.stubEnv("VISION_PROVIDER", "mock");
    expect((await getVisionProvider().tagGarment(new Uint8Array(), "")).model).toBe("mock");
    vi.stubEnv("VISION_PROVIDER", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(() => getVisionProvider()).toThrow(VisionUnavailable);
    vi.stubEnv("VISION_PROVIDER", "other");
    expect(() => getVisionProvider()).toThrow(VisionUnavailable);
  });
});

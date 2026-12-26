import { describe, expect, it, vi } from "vitest";
import { FalModelMaker } from "./fal";
import { box } from "./mock";

const ID = "764cabcf-b745-4b3e-ae38-1200304cf45b";
const FILE = "https://v3.fal.media/files/a/model.glb";

function maker(...answers: (Response | Error)[]) {
  const fetcher = vi.fn<typeof fetch>(async () => {
    const answer = answers.shift();
    if (!answer) throw new Error("unexpected request");
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { fal: new FalModelMaker("secret", fetcher), fetcher };
}
const answer = (body: unknown, status = 200) => Response.json(body, { status });
const glb = (bytes = box()) => new Response(new Uint8Array(bytes));
const done = answer.bind(null, { status: "COMPLETED", request_id: ID });

describe("submit", () => {
  it("sends the photo once and keeps the request off fal's records", async () => {
    const { fal, fetcher } = maker(answer({ request_id: ID, status: "IN_QUEUE" }));
    expect(await fal.submit("https://photo.example/x")).toBe(ID);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://queue.fal.run/fal-ai/trellis-2");
    expect(init).toMatchObject({ method: "POST", headers: { Authorization: "Key secret", "X-Fal-Store-IO": "0" } });
    expect(JSON.parse(init!.body as string)).toMatchObject({ image_url: "https://photo.example/x", resolution: 1024 });
  });

  it.each([401, 403, 422, 429])("tells a refusal (%i), which is free", async (status) => {
    await expect(maker(answer({ detail: "no" }, status)).fal.submit("x")).rejects.toMatchObject({ name: "MakerRefused", status });
  });

  it("never repeats a request that may have been accepted", async () => {
    for (const unclear of [new Error("timeout"), answer({}, 502), answer({}), answer({ request_id: "../../x" })]) {
      const { fal, fetcher } = maker(unclear);
      await expect(fal.submit("x")).rejects.toMatchObject({ name: "MakerUnavailable" });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });
});

describe("check", () => {
  it.each(["IN_QUEUE", "IN_PROGRESS"])("waits while %s", async (status) => {
    expect(await maker(answer({ status }, 202)).fal.check(ID)).toEqual({ state: "making" });
  });

  it("fetches the finished file without showing our key to the file server", async () => {
    const { fal, fetcher } = maker(done(), answer({ model_glb: { url: FILE } }), glb());
    expect(await fal.check(ID)).toEqual({ state: "ready", file: box() });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      `https://queue.fal.run/fal-ai/trellis-2/requests/${ID}/status`, `https://queue.fal.run/fal-ai/trellis-2/requests/${ID}`, FILE,
    ]);
    expect(JSON.stringify(fetcher.mock.calls[2][1])).not.toContain("secret");
  });

  it("knows a failed or forgotten job", async () => {
    expect(await maker(answer({}, 404)).fal.check(ID)).toEqual({ state: "failed" });
    expect(await maker(answer({ status: "COMPLETED", error: "out of memory" })).fal.check(ID)).toEqual({ state: "failed" });
    expect(await maker(done(), answer({ detail: [] }, 422)).fal.check(ID)).toEqual({ state: "failed" });
    expect(await maker(done(), answer({})).fal.check(ID)).toEqual({ state: "failed" });
  });

  it("does not give up a paid job over a hiccup", async () => {
    for (const answers of [[answer({}, 500)], [answer({}, 401)], [answer({}, 429)], [new Error("offline")], [done(), answer({}, 503)],
      [done(), answer({ model_glb: { url: FILE } }), new Response("<html>")]]) {
      await expect(maker(...answers).fal.check(ID)).rejects.toMatchObject({ name: "MakerUnavailable" });
    }
  });
});

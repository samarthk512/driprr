import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Garment } from "@/lib/domain/garment";
import { Failure } from "./failures";
import { formatWait, summarise, type Stage } from "./queue";
import { testGarment } from "./test-garment";
import { createUploadEngine, type EngineDeps } from "./upload-engine";

const file = (name: string) => ({ name }) as File;
const settle = () => vi.advanceTimersByTimeAsync(0);

/** A promise the test finishes by hand, to look at the queue while work is in flight. */
function gate<T>() {
  let open!: (value: T) => void;
  let fail!: (error: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => ((open = resolve), (fail = reject)));
  return { promise, open, fail };
}

function setup(change: Partial<EngineDeps> = {}) {
  let ids = 0;
  const saved: Garment[] = [];
  const deps = {
    prepare: vi.fn(async (photo: File) => ({ name: photo.name }) as unknown as Blob),
    upload: vi.fn(async (_photo: Blob, key: string) =>
      testGarment({ id: `g-${key}`, client_upload_id: key, processing_status: "uploaded" })),
    tag: vi.fn(async (id: string) => testGarment({ id, processing_status: "needs_review" })),
    getGarment: vi.fn(async (id: string) => testGarment({ id, processing_status: "failed" })),
    cutOut: vi.fn(async (): Promise<Blob | null> => ({}) as Blob),
    putCutout: vi.fn(async (id: string) => testGarment({ id, cutout_url: "cutout" })),
    loadPhoto: vi.fn(async () => ({}) as Blob),
    cutoutAttempts: { worthTrying: vi.fn((id: string) => id !== "hopeless"), record: vi.fn() },
    previewUrl: vi.fn(() => "blob:preview"),
    releasePreview: vi.fn(),
    newId: () => `k${++ids}`,
    onGarment: (garment: Garment) => void saved.push(garment),
    ...change,
  } satisfies EngineDeps;
  const engine = createUploadEngine(deps);
  const stages = (): Stage[] => engine.getState().items.map((item) => item.stage);
  return { deps, engine, saved, stages };
}

beforeEach(() => vi.useFakeTimers({ now: Date.parse("2026-01-01T12:00:00Z") }));
afterEach(() => vi.useRealTimers());

describe("the happy path", () => {
  it("prepares, uploads, tags and attaches a cutout", async () => {
    const { engine, deps, saved, stages } = setup();
    engine.add([file("a.jpg")]);
    expect(stages()).toEqual(["preparing"]);
    expect(engine.hasUnsavedPhotos()).toBe(true);
    await settle();
    expect(stages()).toEqual(["done"]);
    expect(deps.upload).toHaveBeenCalledWith(expect.anything(), "k1");
    expect(deps.putCutout).toHaveBeenCalledWith("g-k1", expect.anything());
    expect(saved.at(-1)?.id).toBe("g-k1");
    expect(engine.hasUnsavedPhotos()).toBe(false);
  });

  it("uploads two at a time and tags one at a time", async () => {
    const uploads = new Map<string, ReturnType<typeof gate<Garment>>>();
    const tags = new Map<string, ReturnType<typeof gate<Garment>>>();
    const open = (map: typeof uploads, key: string) => {
      map.set(key, gate<Garment>());
      return map.get(key)!.promise;
    };
    const { engine, stages } = setup({ upload: vi.fn((_, key) => open(uploads, key)), tag: vi.fn((id) => open(tags, id)) });
    engine.add(["1", "2", "3", "4"].map(file));
    await settle();
    expect(stages()).toEqual(["uploading", "uploading", "queued", "queued"]);
    uploads.get("k1")!.open(testGarment({ id: "g1" }));
    uploads.get("k2")!.open(testGarment({ id: "g2" }));
    await settle();
    expect(stages()).toEqual(["tagging", "waiting", "uploading", "uploading"]);
    expect([...tags.keys()]).toEqual(["g1"]);
    tags.get("g1")!.open(testGarment({ id: "g1", processing_status: "needs_review" }));
    await settle();
    expect(stages()).toEqual(["done", "tagging", "uploading", "uploading"]);
  });
});

describe("when something fails", () => {
  it("retries an upload with the same id and without preparing again", async () => {
    const upload = vi.fn<EngineDeps["upload"]>();
    upload.mockRejectedValueOnce(new Failure("network"));
    upload.mockImplementation(async (_, key) => testGarment({ id: "g1", client_upload_id: key }));
    const { engine, deps, stages } = setup({ upload });
    engine.add([file("a")]);
    await settle();
    expect(engine.getState().items[0]).toMatchObject({ stage: "failed", error: "No connection. Check your signal and try again." });
    expect(engine.hasUnsavedPhotos()).toBe(true);
    engine.retryAll();
    await settle();
    expect(stages()).toEqual(["done"]);
    expect(upload.mock.calls.map(([, key]) => key)).toEqual(["k1", "k1"]);
    expect(deps.prepare).toHaveBeenCalledTimes(1);
  });

  it("carries on with the others when one photo cannot be read", async () => {
    const { engine, stages } = setup({
      prepare: vi.fn(async (photo: File) => {
        if (photo.name === "bad") throw new Failure("unreadable_photo", "This file is damaged.");
        return {} as Blob;
      }),
    });
    engine.add([file("bad"), file("good")]);
    await settle();
    expect(stages()).toEqual(["failed", "done"]);
    expect(engine.getState().items[0]?.error).toBe("This file is damaged.");
  });

  it("retries tagging without uploading again, and refreshes the failed item", async () => {
    const tag = vi.fn<EngineDeps["tag"]>();
    tag.mockRejectedValueOnce(new Failure("ai_unavailable"));
    tag.mockResolvedValue(testGarment({ processing_status: "needs_review" }));
    const { engine, deps, saved, stages } = setup({ tag });
    engine.add([file("a")]);
    await settle();
    expect(stages()).toEqual(["failed"]);
    expect(engine.hasUnsavedPhotos()).toBe(false);
    expect(saved.some((garment) => garment.processing_status === "failed")).toBe(true);
    engine.retry(["k1"]);
    await settle();
    expect(stages()).toEqual(["done"]);
    expect(deps.upload).toHaveBeenCalledTimes(1);
  });

  it("shows the reason when the photo is not clothing", async () => {
    const { engine } = setup({
      tag: vi.fn(async () => testGarment({ processing_status: "failed", processing_error: "No clothing found in this photo." })),
    });
    engine.add([file("cat")]);
    await settle();
    expect(engine.getState().items[0]).toMatchObject({ stage: "failed", error: "No clothing found in this photo." });
  });

  it.each([
    ["making the cutout", { cutOut: vi.fn(async () => Promise.reject(new Error("wasm"))) }],
    ["uploading the cutout", { putCutout: vi.fn(async () => Promise.reject(new Failure("too_large"))) }],
    ["finding a good cutout", { cutOut: vi.fn(async () => null) }],
  ])("says nothing about %s", async (_, change) => {
    const { engine, stages } = setup(change);
    engine.add([file("a")]);
    await settle();
    expect(stages()).toEqual(["done"]);
  });
});

describe("limits", () => {
  it("waits as long as asked when busy, then carries on alone", async () => {
    const tag = vi.fn<EngineDeps["tag"]>();
    tag.mockRejectedValueOnce(new Failure("rate_limited", "", 40));
    tag.mockResolvedValue(testGarment({ processing_status: "needs_review" }));
    const { engine, stages } = setup({ tag });
    engine.add([file("a"), file("b")]);
    await settle();
    expect(stages()).toEqual(["waiting", "waiting"]);
    expect(engine.getState().pause).toEqual({ reason: "busy", until: Date.now() + 40_000 });
    expect(summarise(engine.getState()).active).toBe(true);
    await vi.advanceTimersByTimeAsync(39_000);
    expect(tag).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stages()).toEqual(["done", "done"]);
    expect(engine.getState().pause).toBeNull();
  });

  it("stops at the daily limit, keeps uploading, and resumes on a new day", async () => {
    const tag = vi.fn<EngineDeps["tag"]>().mockRejectedValueOnce(new Failure("quota_exceeded"));
    tag.mockResolvedValue(testGarment({ processing_status: "needs_review" }));
    const { engine, stages } = setup({ tag });
    engine.add([file("a"), file("b"), file("c")]);
    await settle();
    expect(stages()).toEqual(["waiting", "waiting", "waiting"]);
    expect(tag).toHaveBeenCalledTimes(1);
    expect(summarise(engine.getState())).toMatchObject({ active: false, failed: 0, untagged: 3, unsaved: 0 });
    engine.resumeIfNewDay();
    expect(tag).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.parse("2026-01-02T07:00:00Z"));
    engine.resumeIfNewDay();
    await settle();
    expect(stages()).toEqual(["done", "done", "done"]);
  });

  it.each(["consent_required", "unauthenticated"] as const)("holds uploads on %s and loses nothing", async (code) => {
    const upload = vi.fn<EngineDeps["upload"]>();
    upload.mockRejectedValueOnce(new Failure(code)).mockRejectedValueOnce(new Failure(code));
    upload.mockImplementation(async (_, key) => testGarment({ id: `g-${key}`, client_upload_id: key }));
    const { engine, stages } = setup({ upload });
    engine.add([file("a"), file("b"), file("c")]);
    await settle();
    expect(stages()).toEqual(["queued", "queued", "queued"]);
    expect(summarise(engine.getState())).toMatchObject({ active: false, unsaved: 3 });
    engine.resume();
    await settle();
    expect(stages()).toEqual(["done", "done", "done"]);
  });
});

describe("work left from before", () => {
  it("tags what was uploaded, and never queues it twice", async () => {
    const { engine, deps, stages } = setup();
    const left = testGarment({ id: "g9", client_upload_id: "c9", processing_status: "uploaded" });
    engine.pickUp([left]);
    engine.pickUp([left]);
    await settle();
    expect(stages()).toEqual(["done"]);
    expect(deps.upload).not.toHaveBeenCalled();
    expect(deps.tag).toHaveBeenCalledTimes(1);
  });

  it("makes cutouts that are missing, except where it is hopeless or already under way", async () => {
    const { engine, deps } = setup({ upload: () => new Promise(() => {}) });
    engine.add([file("a")]);
    await settle();
    vi.mocked(deps.cutOut).mockClear();
    void engine.fillCutouts([
      testGarment({ id: "lost", client_upload_id: "x" }),
      testGarment({ id: "has one", client_upload_id: "y", cutout_url: "cutout" }),
      testGarment({ id: "hopeless", client_upload_id: "z" }),
      testGarment({ id: "uploading here", client_upload_id: "k1" }),
    ]);
    await settle();
    expect(vi.mocked(deps.putCutout).mock.calls.map(([id]) => id)).toEqual(["lost"]);
    expect(deps.cutOut).toHaveBeenCalledTimes(1);
  });

  it("remembers when a photo gives no good cutout", async () => {
    const { engine, deps } = setup({ cutOut: vi.fn(async () => null) });
    void engine.fillCutouts([testGarment({ id: "g5" })]);
    await settle();
    expect(deps.cutoutAttempts.record).toHaveBeenCalledWith("g5");
    expect(deps.putCutout).not.toHaveBeenCalled();
  });

  it("does not pick up a photo this tab is still uploading", async () => {
    const { engine, stages } = setup({ upload: () => new Promise(() => {}) });
    engine.add([file("a")]);
    await settle();
    engine.pickUp([testGarment({ id: "new", client_upload_id: "k1", processing_status: "uploaded" })]);
    expect(stages()).toEqual(["uploading"]);
  });

  it("follows a photo another tab is tagging", async () => {
    const { engine, stages } = setup({
      tag: vi.fn(async () => Promise.reject(new Failure("already_processing"))),
      getGarment: vi.fn(async (id: string) => testGarment({ id, processing_status: "needs_review" })),
    });
    engine.pickUp([testGarment({ processing_status: "uploaded" })]);
    await settle();
    expect(stages()).toEqual(["tagging"]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(stages()).toEqual(["done"]);
  });

  it("can tag a finished item again, and forgets a deleted one", async () => {
    const { engine, deps } = setup();
    engine.tagAgain(testGarment());
    await settle();
    engine.tagAgain(testGarment());
    await settle();
    expect(deps.tag).toHaveBeenCalledTimes(2);
    expect(engine.getState().items).toHaveLength(1);
    engine.removeGarment("g1");
    expect(engine.getState().items).toHaveLength(0);
  });
});

it("writes waiting times plainly", () => {
  expect([0, 1, 42, 89, 90, 600].map(formatWait)).toEqual(["1 second", "1 second", "42 seconds", "89 seconds", "2 minutes", "10 minutes"]);
});

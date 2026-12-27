import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiResult } from "@/lib/domain/garment";
import { MockVisionProvider } from "@/lib/vision/mock";
import { VisionBadResponse, VisionRateLimited, VisionUnavailable, type VisionProvider } from "@/lib/vision/types";
import { FakeSupabase, STALE, USER_ID, garmentRow } from "./fake-supabase";
import {
  createGarment, deleteGarment, getGarment, giveConsent, itemIdFor, listGarments, patchGarment, removeView, saveCutout, saveView, tagGarment,
} from "./service";

const UPLOAD_ID = "33333333-3333-4333-8333-333333333333";
let db: FakeSupabase;
let context: { supabase: FakeSupabase["client"]; userId: string };
let photo: Uint8Array;

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db = new FakeSupabase();
  context = { supabase: db.client, userId: USER_ID };
  photo ??= await sharp({ create: { width: 40, height: 30, channels: 3, background: "navy" } }).jpeg().toBuffer();
});
afterEach(() => vi.restoreAllMocks());

const addItem = (values: Parameters<typeof garmentRow>[0] = {}) => {
  const row = garmentRow(values);
  db.items.push(row);
  db.files.set(row.original_path, photo);
  return row.id;
};
const tag = (id: string, provider: Partial<VisionProvider> = new MockVisionProvider()) =>
  tagGarment(context, id, { vision: () => provider as VisionProvider, dailyLimit: 50 });
const failsWith = (error: Error): Partial<VisionProvider> => ({ tagGarment: async () => { throw error; } });

describe("createGarment", () => {
  it("stores the photo and the row, and returns the same item on a repeat", async () => {
    const first = await createGarment(context, UPLOAD_ID, photo);
    expect(first.created).toBe(true);
    expect(first.garment).toMatchObject({ processing_status: "uploaded", original_url: expect.stringContaining("signed:"), cutout_url: null });
    expect(first.garment).not.toHaveProperty("user_id");
    expect(first.garment).not.toHaveProperty("original_path");
    const again = await createGarment(context, UPLOAD_ID, photo);
    expect(again).toMatchObject({ created: false, garment: { id: first.garment.id } });
    expect(db.items).toHaveLength(1);
    expect(db.files.size).toBe(1);
  });

  it("returns the winner and keeps its photo when two identical requests race", async () => {
    db.beforeInsert = () => { db.items.push(garmentRow({ id: itemIdFor(USER_ID, UPLOAD_ID), client_upload_id: UPLOAD_ID })); };
    const { created, garment } = await createGarment(context, UPLOAD_ID, photo);
    expect(created).toBe(false);
    expect(garment.original_url).not.toBeNull();
    expect(db.files.size).toBe(1);
  });

  it("removes the photo when the row cannot be written", async () => {
    db.failing.add("insert");
    await expect(createGarment(context, UPLOAD_ID, photo)).rejects.toMatchObject({ code: "internal" });
    expect(db.files.size).toBe(0);
  });

  it("writes nothing without consent, for a bad photo or when storage is down", async () => {
    await expect(createGarment(context, UPLOAD_ID, new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: "unsupported_image" });
    db.failing.add("upload");
    await expect(createGarment(context, UPLOAD_ID, photo)).rejects.toMatchObject({ code: "internal" });
    db.profile.ai_consent_at = null;
    await expect(createGarment(context, UPLOAD_ID, photo)).rejects.toMatchObject({ code: "consent_required" });
    expect(db.items).toHaveLength(0);
    expect(db.files.size).toBe(0);
  });
});

describe("tagGarment", () => {
  it("fills the item and asks for review", async () => {
    const garment = await tag(addItem());
    expect(garment).toMatchObject({ processing_status: "needs_review", name: "Navy checked shirt", ai_result: { model: "mock" } });
    expect(db.quotaCalls).toBe(1);
  });

  it("respects an edit made while the AI was running", async () => {
    const id = addItem();
    const garment = await tag(id, {
      tagGarment: async () => {
        await patchGarment(context, id, { name: "My shirt", category: "outerwear" });
        return new MockVisionProvider().tagGarment();
      },
    });
    expect(garment).toMatchObject({
      name: "My shirt", category: "outerwear", subcategory: null, main_colour: "navy", processing_status: "needs_review",
    });
  });

  it("respects an edit that lands between reading and writing the row", async () => {
    const id = addItem();
    db.beforeUpdate = () => { Object.assign(db.items[0], { name: "Mine", user_confirmed_fields: ["name"], updated_at: db.tick() }); };
    expect(await tag(id)).toMatchObject({ name: "Mine", category: "top" });
  });

  it("refuses a second run without charging, and takes over a stale one", async () => {
    const id = addItem({ processing_status: "processing", processing_started_at: "t9" });
    await expect(tag(id)).rejects.toMatchObject({ code: "already_processing" });
    expect(db.quotaCalls).toBe(0);
    db.items[0].processing_started_at = STALE;
    expect(await tag(id)).toMatchObject({ processing_status: "needs_review" });
  });

  it("does not overwrite a newer run that took over the claim", async () => {
    const id = addItem();
    await expect(tag(id, {
      tagGarment: async () => {
        db.items[0].processing_started_at = "newer";
        return new MockVisionProvider().tagGarment();
      },
    })).rejects.toMatchObject({ code: "already_processing" });
    expect(db.items[0]).toMatchObject({ processing_status: "processing", name: null });
  });

  it("puts the row back when the daily limit is reached", async () => {
    db.quotaLeft = 0;
    const id = addItem({ processing_status: "failed", processing_error: "old" });
    const vision = { tagGarment: vi.fn<() => Promise<AiResult>>() };
    await expect(tag(id, vision)).rejects.toMatchObject({ code: "quota_exceeded" });
    expect(vision.tagGarment).not.toHaveBeenCalled();
    expect(db.items[0]).toMatchObject({ processing_status: "failed", processing_error: "old" });
  });

  it.each([
    [new VisionRateLimited(12), "rate_limited", 12, "uploaded"],
    [new VisionUnavailable("down"), "ai_unavailable", undefined, "failed"],
    [new VisionBadResponse("odd"), "ai_unavailable", undefined, "failed"],
    [new TypeError("bug"), "internal", undefined, "failed"],
  ])("maps %s", async (error, code, retryAfterSeconds, status) => {
    const id = addItem();
    await expect(tag(id, failsWith(error))).rejects.toMatchObject({ code, retryAfterSeconds });
    expect(db.items[0].processing_status).toBe(status);
  });

  it("keeps a ready item ready when the AI is down", async () => {
    const id = addItem({ processing_status: "ready", name: "Shirt", category: "top" });
    await expect(tag(id, failsWith(new VisionUnavailable("down")))).rejects.toMatchObject({ code: "ai_unavailable" });
    expect(db.items[0]).toMatchObject({ processing_status: "ready", name: "Shirt", processing_error: null });
  });

  it("does not charge or get stuck when the photo cannot be loaded or the provider is not configured", async () => {
    const id = addItem();
    db.failing.add("download");
    await expect(tag(id)).rejects.toMatchObject({ code: "internal" });
    expect(db.items[0].processing_status).toBe("failed");
    await expect(tagGarment(context, id, { vision: () => { throw new VisionUnavailable("no key"); }, dailyLimit: 5 }))
      .rejects.toMatchObject({ code: "ai_unavailable" });
    expect(db.items[0].processing_status).toBe("failed");
    expect(db.quotaCalls).toBe(0);
  });

  it("answers not_found for an unknown, malformed or just deleted item", async () => {
    await expect(tag("nope")).rejects.toMatchObject({ code: "not_found" });
    await expect(tag(UPLOAD_ID)).rejects.toMatchObject({ code: "not_found" });
    const id = addItem();
    await expect(tag(id, {
      tagGarment: async () => { db.items = []; return new MockVisionProvider().tagGarment(); },
    })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("cutouts, deletion, lists and consent", () => {
  const cutout = () => sharp({ create: { width: 20, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: { create: { width: 8, height: 8, channels: 4, background: "red" } } }]).png().toBuffer();

  it("saves a cutout and deletes everything with the item", async () => {
    const id = addItem();
    const garment = await saveCutout(context, id, await cutout());
    expect(garment.cutout_url).toContain("cutout.webp");
    await deleteGarment(context, id);
    expect(db.items).toHaveLength(0);
    expect(db.files.size).toBe(0);
  });

  it("keeps one picture per side for the 3D model, each under a new name", async () => {
    const id = addItem();
    const first = await saveView(context, id, "back", await cutout());
    expect(first).toMatchObject({ front_url: null, back_url: expect.stringMatching(/back-\w{8}\.webp/) });
    expect(first).not.toHaveProperty("back_path");
    const second = await saveView(context, id, "back", await cutout());
    expect(second.back_url).not.toBe(first.back_url);
    await saveView(context, id, "front", await cutout());
    expect(db.files.size).toBe(3);
    expect(await removeView(context, id, "back")).toMatchObject({ front_url: expect.any(String), back_url: null });
    expect(db.files.size).toBe(2);
    await expect(saveView(context, id, "original", await cutout())).rejects.toMatchObject({ code: "not_found" });
    await deleteGarment(context, id);
    expect(db.files.size).toBe(0);
  });

  it("leaves no 3D picture behind when saving the row fails", async () => {
    const id = addItem();
    db.failing.add("update");
    await expect(saveView(context, id, "front", await cutout())).rejects.toMatchObject({ code: "internal" });
    expect(db.files.size).toBe(1);
  });

  it("leaves no cutout behind when saving the row fails", async () => {
    const id = addItem();
    db.failing.add("update");
    await expect(saveCutout(context, id, await cutout())).rejects.toMatchObject({ code: "internal" });
    expect(db.files.size).toBe(1);
  });

  it("keeps the item when its photos cannot be deleted", async () => {
    const id = addItem();
    db.failing.add("remove");
    await expect(deleteGarment(context, id)).rejects.toMatchObject({ code: "internal" });
    expect(db.items).toHaveLength(1);
  });

  it("still lists items when signing fails", async () => {
    addItem();
    db.failing.add("sign");
    expect(await listGarments(context)).toMatchObject([{ original_url: null }]);
    await expect(getGarment(context, UPLOAD_ID)).rejects.toMatchObject({ code: "not_found" });
  });

  it("records consent once", async () => {
    db.profile.ai_consent_at = null;
    await giveConsent(context);
    const first = db.profile.ai_consent_at;
    expect(first).toEqual(expect.any(String));
    await giveConsent(context);
    expect(db.profile.ai_consent_at).toBe(first);
  });
});

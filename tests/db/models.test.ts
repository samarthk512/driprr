import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteGarment } from "@/lib/garments/service";
import { finishModel, getModel, startModel } from "@/lib/models/service";
import { box } from "@/lib/models/mock";
import { MakerRefused, MakerUnavailable, type ModelMaker, type Progress } from "@/lib/models/types";
import { addItem, admin, cleanUp, createUser, must, newAnon, type TestUser } from "./helpers";

/** The table counts all attempts ever made, so each limit here is set from what is already in it. */
const used = async () => (await admin.from("garment_models").select("*", { count: "exact", head: true }).throwOnError()).count!;
const mine: string[] = [];
const ID = "764cabcf-b745-4b3e-ae38-1200304cf45b";

let alice: TestUser;
let shoes: string;
const context = (user: TestUser) => ({ supabase: user.db, userId: user.id });
const storedModels = async (user: TestUser) => must(await admin.storage.from("models").list(user.id)) ?? [];
const rows = async (user: TestUser) => must(await admin.from("garment_models").select().eq("user_id", user.id))!;

class Maker implements ModelMaker {
  submit = vi.fn(async () => ID);
  progress: Progress | Error = { state: "making" };
  check = async () => {
    if (this.progress instanceof Error) throw this.progress;
    return this.progress;
  };
}

async function addShoes(user: TestUser) {
  const item = await addItem(user, { category: "footwear" });
  must(await user.db.storage.from("wardrobe").upload(item.original_path, new Blob(["photo"], { type: "image/jpeg" })));
  return item.id as string;
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  alice = await createUser();
  mine.push(alice.id);
  shoes = await addShoes(alice);
});
afterAll(async () => {
  for (const id of mine) must(await admin.from("garment_models").delete().eq("user_id", id));
  await cleanUp();
});

describe("making a model", () => {
  it("goes from none to ready, is paid once, and disappears with the garment", async () => {
    const maker = new Maker();
    expect(await getModel(context(alice), shoes, maker)).toEqual({ state: "none", url: null });
    const limit = (await used()) + 5;
    const answers = await Promise.all([1, 2, 3].map(() => startModel(context(alice), shoes, maker, limit)));
    expect(answers.map((a) => a.state)).toEqual(["making", "making", "making"]);
    expect(maker.submit).toHaveBeenCalledTimes(1);
    expect(maker.submit.mock.calls[0]).toEqual([expect.stringContaining("/original.jpg?token=")]);

    expect((await getModel(context(alice), shoes, maker)).state).toBe("making");
    maker.progress = new MakerUnavailable("hiccup");
    expect((await getModel(context(alice), shoes, maker)).state).toBe("making");
    maker.progress = { state: "ready", file: box() };
    await finishModel(context(alice), shoes, maker, { forMs: 1000, everyMs: 1 });

    const model = await getModel(context(alice), shoes, null);
    expect(model.state).toBe("ready");
    expect(new Uint8Array(await (await fetch(model.url!)).arrayBuffer())).toEqual(box());
    expect((await startModel(context(alice), shoes, maker, limit)).state).toBe("ready");
    expect(maker.submit).toHaveBeenCalledTimes(1);

    await deleteGarment(context(alice), shoes);
    expect(await storedModels(alice)).toEqual([]);
    expect(await rows(alice)).toMatchObject([{ item_id: null, status: "ready" }]);
  });

  it("gives the attempt back when refused, but not when unclear", async () => {
    const maker = new Maker();
    const limit = (await used()) + 1;
    maker.submit.mockRejectedValueOnce(new MakerRefused(403));
    await expect(startModel(context(alice), shoes, maker, limit)).rejects.toMatchObject({ code: "ai_unavailable" });
    expect(await rows(alice)).toEqual([]);
    maker.submit.mockRejectedValueOnce(new MakerUnavailable("timeout"));
    await expect(startModel(context(alice), shoes, maker, limit)).rejects.toMatchObject({ code: "ai_unavailable" });
    expect(await rows(alice)).toMatchObject([{ status: "failed" }]);
    await expect(startModel(context(alice), shoes, maker, limit)).rejects.toMatchObject({ code: "quota_exceeded" });
  });

  it("is offered for shoes only, and only with a maker", async () => {
    const shirt = (await addItem(alice, { category: "top", subcategory: "shirt" })).id;
    expect((await getModel(context(alice), shirt, new Maker())).state).toBe("off");
    expect((await getModel(context(alice), shoes, null)).state).toBe("off");
    await expect(startModel(context(alice), shirt, new Maker(), 1000)).rejects.toMatchObject({ code: "invalid_input" });
    await expect(startModel(context(alice), shoes, null, 1000)).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("the spending limit", () => {
  it("holds when everybody clicks at once", async () => {
    const all = [shoes, ...await Promise.all([1, 2, 3, 4].map(() => addShoes(alice)))];
    const maker = new Maker();
    const limit = (await used()) + 2;
    const results = await Promise.allSettled(all.map((id) => startModel(context(alice), id, maker, limit)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(maker.submit).toHaveBeenCalledTimes(2);
  });

  it("cannot be reset by the user", async () => {
    await startModel(context(alice), shoes, new Maker(), (await used()) + 1);
    const [row] = await rows(alice);
    const { db } = alice;
    expect((await db.from("garment_models").delete().eq("id", row.id)).error).not.toBeNull();
    expect((await db.from("garment_models").update({ request_id: null }).eq("id", row.id)).error).not.toBeNull();
    expect((await db.from("garment_models").insert({ user_id: alice.id })).error).not.toBeNull();
    await db.rpc("cancel_garment_model", { p_id: row.id });
    expect(await rows(alice)).toMatchObject([{ id: row.id, request_id: ID }]);
  });
});

describe("other people", () => {
  it("can neither see, start nor change someone's model", async () => {
    await startModel(context(alice), shoes, new Maker(), (await used()) + 1);
    const [row] = await rows(alice);
    const file = `${alice.id}/${shoes}/model.glb`;
    must(await alice.db.storage.from("models").upload(file, new Blob([new Uint8Array(box())], { type: "model/gltf-binary" })));
    const bob = await createUser();
    await expect(getModel(context(bob), shoes, new Maker())).rejects.toMatchObject({ code: "not_found" });
    for (const db of [bob.db, newAnon()]) {
      expect((await db.from("garment_models").select()).data ?? []).toEqual([]);
      expect((await db.rpc("start_garment_model", { p_item: shoes, p_limit: 1000 })).data ?? []).toEqual([]);
      expect((await db.rpc("record_garment_model", { p_id: row.id, p_status: "failed" })).data ?? []).toEqual([]);
      expect((await db.storage.from("models").download(file)).error).not.toBeNull();
    }
    expect(await rows(alice)).toMatchObject([{ status: "making" }]);
    must(await alice.db.storage.from("models").remove([file]));
  });
});

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outfitKey } from "@/lib/domain/outfit";
import { admin, cleanUp, createUser, must, newAnon, PERMISSION_DENIED, UNIQUE_VIOLATION, type TestUser } from "./helpers";
import { addWardrobe, DAY, entry, found, FOREIGN_KEY_VIOLATION, parts, plan, savePlan, weather, type Wardrobe } from "./outfit-helpers";

let alice: TestUser;
let bob: TestUser;
let hers: Wardrobe;
let his: Wardrobe;
let aliceOutfit: string;
let bobOutfit: string;
let aliceFeedback: string;

const casual = (w: Wardrobe) => ({ base: w.shirt, bottom: w.jeans, footwear: w.boots });
const count = async (table: string, column: string, value: string) =>
  (await admin.from(table).select("*", { count: "exact", head: true }).eq(column, value)).count;

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser(), createUser()]);
  [hers, his] = await Promise.all([addWardrobe(alice), addWardrobe(bob)]);
  [aliceOutfit] = (await plan(alice, [entry(casual(hers))])).outfit_ids;
  [bobOutfit] = (await plan(bob, [entry(casual(his))])).outfit_ids;
  must(await alice.db.from("outfit_wears").insert({ outfit_id: aliceOutfit, user_id: alice.id, day: DAY }));
  aliceFeedback = found(await alice.db.from("outfit_feedback")
    .insert({ outfit_id: aliceOutfit, user_id: alice.id, type: "not_this_item", item_id: hers.jeans, day: DAY })
    .select("id").single()).id;
});
afterAll(cleanUp);

const TABLES = ["outfits", "outfit_items", "outfit_wears", "outfit_feedback", "daily_plans"];

describe("another user's outfits", () => {
  it.each(TABLES)("%s: only your own rows can be read", async (table) => {
    expect(found(await alice.db.from(table).select()).length).toBeGreaterThan(0);
    expect(must(await bob.db.from(table).select().eq("user_id", alice.id))).toEqual([]);
    for (const row of found(await bob.db.from(table).select())) expect(row.user_id).toBe(bob.id);
  });

  it("cannot be changed or deleted", async () => {
    const byAlice = (table: string) => [bob.db.from(table), "user_id", alice.id] as const;
    const updates: Record<string, Record<string, unknown>> = {
      outfits: { name: "Taken" }, outfit_items: { slot: "mid" }, daily_plans: { shown_keys: [] },
    };
    for (const [table, change] of Object.entries(updates)) {
      const [query, column, value] = byAlice(table);
      expect(must(await query.update(change).eq(column, value).select()), table).toEqual([]);
    }
    for (const table of ["outfit_wears", "outfit_feedback"]) {
      const [query, column, value] = byAlice(table);
      expect(must(await query.delete().eq(column, value).select()), table).toEqual([]);
    }
    expect(found(await admin.from("outfits").select("name").eq("id", aliceOutfit).single()).name).toBeNull();
    expect(await count("outfit_items", "outfit_id", aliceOutfit)).toBe(3);
    expect(await count("outfit_wears", "outfit_id", aliceOutfit)).toBe(1);
    expect(await count("outfit_feedback", "id", aliceFeedback)).toBe(1);
  });

  it("cannot be added in their name", async () => {
    const rows: Record<string, Record<string, unknown>> = {
      outfits: {
        user_id: alice.id, item_key: outfitKey(casual(his)), source: "generated", occasion: "gym", score: 1, parts,
        reasons: [], compromises: [], explanation: "Planted.",
      },
      outfit_items: { user_id: alice.id, outfit_id: aliceOutfit, item_id: hers.jumper, slot: "mid" },
      outfit_wears: { user_id: alice.id, outfit_id: aliceOutfit, day: "2026-12-25" },
      outfit_feedback: { user_id: alice.id, outfit_id: aliceOutfit, type: "like", day: DAY },
      daily_plans: { user_id: alice.id, day: "2026-12-25", occasion: "gym" },
    };
    for (const table of TABLES) {
      expect((await bob.db.from(table).insert(rows[table])).error?.code, table).toBe(PERMISSION_DENIED);
    }
  });

  it("cannot be linked to your own rows", async () => {
    const insert = async (table: string, row: Record<string, unknown>) =>
      (await bob.db.from(table).insert({ user_id: bob.id, ...row })).error?.code;
    // Her garment in his outfit, his garment in her outfit, her outfit worn or judged by him.
    expect(await insert("outfit_items", { outfit_id: bobOutfit, item_id: hers.jumper, slot: "mid" })).toBe(FOREIGN_KEY_VIOLATION);
    expect(await insert("outfit_items", { outfit_id: aliceOutfit, item_id: his.jumper, slot: "mid" })).toBe(FOREIGN_KEY_VIOLATION);
    expect(await insert("outfit_wears", { outfit_id: aliceOutfit, day: DAY })).not.toBeUndefined();
    expect(await insert("outfit_wears", { outfit_id: aliceOutfit, day: "2026-12-24" })).toBe(FOREIGN_KEY_VIOLATION);
    expect(await insert("outfit_feedback", { outfit_id: aliceOutfit, type: "like", day: DAY })).toBe(FOREIGN_KEY_VIOLATION);
    expect(await insert("outfit_feedback", { outfit_id: bobOutfit, type: "not_this_item", item_id: hers.jeans, day: DAY })).toBe(FOREIGN_KEY_VIOLATION);
    expect(await insert("daily_plans", { day: "2026-12-24", occasion: "gym", outfit_ids: [aliceOutfit] })).toBe(FOREIGN_KEY_VIOLATION);
    expect((await bob.db.from("daily_plans").update({ outfit_ids: [bobOutfit, aliceOutfit] }).eq("day", DAY)).error?.code).toBe(FOREIGN_KEY_VIOLATION);
    expect(must(await admin.from("daily_plans").select("outfit_ids").eq("user_id", bob.id))).toEqual([{ outfit_ids: [bobOutfit] }]);
  });

  it("cannot be reached through save_daily_plan, which then writes nothing at all", async () => {
    const day = { p_day: "2026-12-25" };
    const own = entry({ base: his.tee, bottom: his.jeans, footwear: his.boots });
    for (const stolen of [entry({ ...casual(his), bottom: hers.jeans }), { id: aliceOutfit }, entry({ ...casual(his), bottom: randomUUID() })]) {
      expect((await savePlan(bob, [own, stolen], day)).error?.code).toBe(FOREIGN_KEY_VIOLATION);
    }
    expect(await count("outfits", "user_id", bob.id)).toBe(1);
    expect(must(await bob.db.from("daily_plans").select("day"))).toEqual([{ day: DAY }]);
  });

  it("does not let owners rewrite identity or history", async () => {
    const denied: [string, Record<string, unknown>][] = [
      ["outfits", { user_id: bob.id }], ["outfits", { item_key: "x" }], ["outfits", { created_at: DAY }],
      ["outfit_items", { item_id: hers.tee }], ["outfit_wears", { day: "2020-01-01" }], ["outfit_feedback", { type: "like" }],
      ["daily_plans", { user_id: bob.id }], ["daily_plans", { updated_at: DAY }],
    ];
    for (const [table, change] of denied) {
      expect((await alice.db.from(table).update(change).eq("user_id", alice.id)).error?.code, JSON.stringify(change)).toBe(PERMISSION_DENIED);
    }
    for (const table of ["outfits", "outfit_items", "daily_plans"]) {
      expect((await alice.db.from(table).delete().eq("user_id", alice.id)).error?.code, table).toBe(PERMISSION_DENIED);
    }
  });
});

describe("a visitor who is not signed in", () => {
  it.each(TABLES)("has no access to %s", async (table) => {
    const query = () => newAnon().from(table);
    const results = [
      await query().select(), await query().insert({ user_id: alice.id }),
      await query().update({ user_id: alice.id }).eq("user_id", alice.id), await query().delete().eq("user_id", alice.id),
    ];
    for (const { error } of results) expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it("cannot call save_daily_plan", async () => {
    const { error } = await newAnon().rpc("save_daily_plan", {
      p_day: DAY, p_occasion: "casual", p_weather: null, p_outfits: [], p_expected: null,
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("save_daily_plan", () => {
  const items = (outfitId: string) => admin.from("outfit_items").select("slot, item_id").eq("outfit_id", outfitId).order("slot");

  it("stores the outfits in order, with the same key as outfitKey()", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const outfits = [casual(w), { ...casual(w), mid: w.jumper }, { base: w.tee, bottom: w.chinos, footwear: w.trainers }];
    const stored = await plan(user, outfits.map((outfit) => entry(outfit)));
    expect(stored).toMatchObject({ day: DAY, occasion: "casual", weather, shown_keys: outfits.map(outfitKey) });
    const rows = must(await user.db.from("outfits").select()) as { id: string }[];
    expect(stored.outfit_ids.map((id) => rows.find((row) => row.id === id))).toMatchObject(outfits.map((outfit) => ({
      item_key: outfitKey(outfit), source: "generated", occasion: "casual", score: 0.71, explanation_ai: false, saved_at: null, name: null,
    })));
    expect(must(await items(stored.outfit_ids[0]))).toEqual([
      { slot: "base", item_id: w.shirt }, { slot: "bottom", item_id: w.jeans }, { slot: "footwear", item_id: w.boots },
    ]);
  });

  it("lets one of many parallel first plans win, and the rest write nothing", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const results = await Promise.all(Array.from({ length: 8 }, (_, index) =>
      savePlan(user, [entry({ ...casual(w), base: index % 2 ? w.shirt : w.tee })])));
    expect(results.map((result) => must(result).length).sort()).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(must(await user.db.from("outfits").select())).toHaveLength(1);

    // The same for a plan that replaces another.
    const [{ updated_at }] = found(await user.db.from("daily_plans").select());
    const next = await Promise.all(Array.from({ length: 8 }, () => savePlan(user, [entry({ ...casual(w), mid: w.jumper })], { p_expected: updated_at })));
    expect(next.filter((result) => must(result).length === 1)).toHaveLength(1);
    expect(must(await savePlan(user, [], { p_expected: null }))).toEqual([]);
  });

  it("reuses the row for the same clothes, with its name, wears and feedback", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const first = await plan(user, [entry(casual(w))]);
    const [id] = first.outfit_ids;
    must(await user.db.from("outfits").update({ saved_at: new Date().toISOString(), name: "Pub" }).eq("id", id));
    must(await user.db.from("outfit_wears").insert({ outfit_id: id, user_id: user.id, day: DAY }));
    const reasons = [{ part: "style", text: "Something else." }];
    const again = await plan(user, [entry(casual(w), { reasons, explanation: "Something else.", source: "swapped" })], { p_expected: first.updated_at });
    expect(again.outfit_ids).toEqual([id]);
    expect(again.shown_keys).toHaveLength(1);
    expect(must(await user.db.from("outfits").select("*, outfit_wears(day)").single())).toMatchObject({
      name: "Pub", explanation: "Something else.", reasons, source: "generated", outfit_wears: [{ day: DAY }],
    });
    // Another occasion is another outfit.
    const party = await plan(user, [entry(casual(w))], { p_expected: again.updated_at, p_occasion: "party" });
    expect(party.outfit_ids).not.toEqual([id]);
  });

  it("lets garments trade slots", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const rest = { bottom: w.jeans, footwear: w.boots };
    const first = await plan(user, [entry({ ...rest, base: w.shirt, mid: w.jumper })]);
    const second = await plan(user, [entry({ ...rest, base: w.jumper, mid: w.shirt })], { p_expected: first.updated_at });
    expect(second.outfit_ids).toEqual(first.outfit_ids);
    expect(must(await items(second.outfit_ids[0]))).toContainEqual({ slot: "base", item_id: w.jumper });
  });

  it("keeps AI wording only while the facts are the same", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    let current = await plan(user, [entry(casual(w))]);
    const reword = () => user.db.from("outfits").update({ explanation: "By the AI.", explanation_ai: true }).eq("id", current.outfit_ids[0]);
    const stored = async () => found(await user.db.from("outfits").select("explanation, explanation_ai").eq("id", current.outfit_ids[0]).single());
    const replan = async (values: Record<string, unknown>, forecast: unknown) => {
      current = await plan(user, [entry(casual(w), values)], { p_expected: current.updated_at, p_weather: forecast });
    };
    must(await reword());
    await replan({}, { ...weather, fetched_at: "later" });
    expect(await stored()).toEqual({ explanation: "By the AI.", explanation_ai: true });
    await replan({}, { ...weather, feels_max: 20 });
    expect(await stored()).toEqual({ explanation: "Navy and beige go together.", explanation_ai: false });
    must(await reword());
    await replan({ reasons: [] }, { ...weather, feels_max: 20 });
    expect((await stored()).explanation_ai).toBe(false);
  });

  it("keeps outfits named by id, remembers what was shown, and forgets it on a restart", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const [a, b, c] = [casual(w), { ...casual(w), base: w.tee }, { ...casual(w), bottom: w.chinos }];
    const first = await plan(user, [entry(a), entry(b)], { p_weather: null });
    expect(first.weather).toBeNull();
    const second = await plan(user, [entry(c), { id: first.outfit_ids[1] }], { p_expected: first.updated_at });
    expect(second.outfit_ids[1]).toBe(first.outfit_ids[1]);
    expect([...second.shown_keys].sort()).toEqual([a, b, c].map(outfitKey).sort());
    const third = await plan(user, [entry(a)], { p_expected: second.updated_at, p_restart: true });
    expect(third.shown_keys).toEqual([outfitKey(a)]);
    // The same outfit twice is refused.
    expect((await savePlan(user, [entry(a), entry(a)], { p_expected: third.updated_at })).error?.code).toBe(FOREIGN_KEY_VIOLATION);
  });
});

describe("repeats and clean-up", () => {
  it("counts a wear once a day and the same feedback once", async () => {
    const wear = { outfit_id: aliceOutfit, user_id: alice.id, day: DAY };
    expect((await alice.db.from("outfit_wears").insert(wear)).error?.code).toBe(UNIQUE_VIOLATION);
    const like = { outfit_id: aliceOutfit, user_id: alice.id, type: "like", day: DAY };
    must(await alice.db.from("outfit_feedback").insert(like));
    expect((await alice.db.from("outfit_feedback").insert(like)).error?.code).toBe(UNIQUE_VIOLATION);
  });

  it("deleting a garment removes it from outfits and takes feedback about it along, but keeps the outfit", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const [id] = (await plan(user, [entry(casual(w))])).outfit_ids;
    must(await user.db.from("outfit_wears").insert({ outfit_id: id, user_id: user.id, day: DAY }));
    must(await user.db.from("outfit_feedback").insert([
      { outfit_id: id, user_id: user.id, type: "not_this_item", item_id: w.jeans, day: DAY },
      { outfit_id: id, user_id: user.id, type: "like", item_id: null, day: DAY },
    ]));
    must(await user.db.from("wardrobe_items").delete().eq("id", w.jeans));
    expect(await count("outfit_items", "outfit_id", id)).toBe(2);
    expect(await count("outfit_wears", "outfit_id", id)).toBe(1);
    expect(must(await user.db.from("outfit_feedback").select("type"))).toEqual([{ type: "like" }]);
    expect(found(await user.db.from("outfits").select("item_key").single()).item_key).toContain(w.jeans);
  });

  it("deleting the user removes everything", async () => {
    const user = await createUser();
    const w = await addWardrobe(user);
    const [id] = (await plan(user, [entry(casual(w))])).outfit_ids;
    must(await user.db.from("outfit_wears").insert({ outfit_id: id, user_id: user.id, day: DAY }));
    must(await user.db.from("outfit_feedback").insert({ outfit_id: id, user_id: user.id, type: "like", day: DAY }));
    const { error } = await admin.auth.admin.deleteUser(user.id);
    expect(error).toBeNull();
    for (const table of TABLES) expect(await count(table, "user_id", user.id), table).toBe(0);
  });
});

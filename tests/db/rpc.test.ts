import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addItem, admin, cleanUp, createUser, must, storedItem, type TestUser } from "./helpers";

afterAll(cleanUp);

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

describe("consume_ai_quota", () => {
  const consume = async (user: TestUser, limit: number | null) =>
    must(await user.db.rpc("consume_ai_quota", { p_limit: limit })) as boolean;
  const used = async (user: TestUser) =>
    must(await admin.from("ai_usage").select("count").eq("user_id", user.id).maybeSingle())?.count ?? 0;

  it("stops exactly at the limit under parallel calls", async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    const results = await Promise.all(Array.from({ length: 30 }, () => consume(user, 10)));
    expect(results.filter(Boolean)).toHaveLength(10);
    expect(await used(user)).toBe(10);
    expect(await consume(user, 10)).toBe(false);

    // Each user has their own allowance.
    expect(await consume(other, 10)).toBe(true);
  });

  it("never allows more than 200 a day, whatever limit is passed", async () => {
    const user = await createUser();
    const day = new Date().toISOString().slice(0, 10);
    must(await admin.from("ai_usage").insert({ user_id: user.id, day, count: 199 }));
    expect(await consume(user, 1_000_000)).toBe(true);
    expect(await consume(user, 1_000_000)).toBe(false);
    expect(await used(user)).toBe(200);
  });

  it("refuses a zero, negative or missing limit without counting it", async () => {
    const user = await createUser();
    for (const limit of [0, -1, null]) expect(await consume(user, limit)).toBe(false);
    expect(await used(user)).toBe(0);
  });

  it("starts again on a new day", async () => {
    const user = await createUser();
    const yesterday = minutesAgo(24 * 60).slice(0, 10);
    must(await admin.from("ai_usage").insert({ user_id: user.id, day: yesterday, count: 10 }));
    expect(await consume(user, 10)).toBe(true);
  });
});

describe("claim_garment_for_tagging", () => {
  let alice: TestUser;
  let bob: TestUser;
  const claim = async (user: TestUser, id: string) =>
    must(await user.db.rpc("claim_garment_for_tagging", { p_id: id })) as Record<string, unknown>[];

  beforeAll(async () => {
    [alice, bob] = await Promise.all([createUser(), createUser()]);
  });

  it("lets only one of many parallel claims through", async () => {
    const item = await addItem(alice, { processing_status: "failed", processing_error: "Try again" });
    const results = await Promise.all(Array.from({ length: 20 }, () => claim(alice, item.id)));
    const winners = results.flat();
    expect(winners).toHaveLength(1);
    expect(winners[0]).toMatchObject({ id: item.id, processing_status: "processing", processing_error: null });
    const age = Date.now() - Date.parse(String(winners[0].processing_started_at));
    expect(Math.abs(age)).toBeLessThan(30_000);
  });

  it("allows only one parallel claim of a row whose earlier claim is over 2 minutes old", async () => {
    const item = await addItem(alice, { processing_status: "processing", processing_started_at: minutesAgo(2.1) });
    const results = await Promise.all(Array.from({ length: 10 }, () => claim(alice, item.id)));
    expect(results.flat()).toHaveLength(1);
  });

  it("refuses a row whose claim is under 2 minutes old", async () => {
    const item = await addItem(alice, { processing_status: "processing", processing_started_at: minutesAgo(1.5) });
    expect(await claim(alice, item.id)).toEqual([]);
  });

  it("never claims another user's row", async () => {
    const item = await addItem(alice);
    expect(await claim(bob, item.id)).toEqual([]);
    expect(await storedItem(item.id)).toMatchObject({ processing_status: "uploaded", processing_started_at: null });
  });
});

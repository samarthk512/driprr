import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addItem, admin, cleanUp, createUser, must, newAnon, newItem, PERMISSION_DENIED, storedItem, type TestUser,
} from "./helpers";

let alice: TestUser;
let bob: TestUser;
let aliceItem: { id: string; client_upload_id: string; updated_at: string };

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser({ full_name: "Alice" }), createUser()]);
  aliceItem = await addItem(alice, { name: "Navy jumper" });
  must(await alice.db.rpc("consume_ai_quota", { p_limit: 5 }));
});
afterAll(cleanUp);

describe("wardrobe_items", () => {
  it("lets the owner read, update and delete their own item", async () => {
    const item = await addItem(alice, { name: "Old name" });
    expect(must(await alice.db.from("wardrobe_items").select().eq("id", item.id))).toHaveLength(1);

    const updated = must(
      await alice.db.from("wardrobe_items").update({ name: "New name" }).eq("id", item.id).select().single(),
    );
    expect(updated.name).toBe("New name");
    expect(Date.parse(updated.updated_at)).toBeGreaterThan(Date.parse(item.updated_at));

    must(await alice.db.from("wardrobe_items").delete().eq("id", item.id));
    expect(await storedItem(item.id)).toBeNull();
  });

  it("hides another user's items", async () => {
    expect(must(await bob.db.from("wardrobe_items").select())).toEqual([]);
    expect(must(await bob.db.from("wardrobe_items").select().eq("id", aliceItem.id))).toEqual([]);
  });

  it("does not update another user's item", async () => {
    const changed = must(
      await bob.db.from("wardrobe_items").update({ name: "Taken" }).eq("id", aliceItem.id).select(),
    );
    expect(changed).toEqual([]);
    expect((await storedItem(aliceItem.id)).name).toBe("Navy jumper");
  });

  it("does not delete another user's item", async () => {
    expect(must(await bob.db.from("wardrobe_items").delete().eq("id", aliceItem.id).select())).toEqual([]);
    expect(await storedItem(aliceItem.id)).not.toBeNull();
  });

  it("does not insert an item for another user", async () => {
    const item = newItem(alice.id);
    const { error } = await bob.db.from("wardrobe_items").insert(item);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await storedItem(item.id)).toBeNull();
  });

  it("does not overwrite another user's item through an upsert", async () => {
    const { error } = await bob.db
      .from("wardrobe_items")
      .upsert({ ...newItem(bob.id), id: aliceItem.id, original_path: `${bob.id}/${aliceItem.id}/original.jpg` });
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect((await storedItem(aliceItem.id)).user_id).toBe(alice.id);
  });

  it.each(["id", "user_id", "client_upload_id"])("does not let the owner change %s", async (column) => {
    const value = column === "user_id" ? bob.id : randomUUID();
    const { error } = await alice.db.from("wardrobe_items").update({ [column]: value }).eq("id", aliceItem.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await storedItem(aliceItem.id)).toMatchObject({
      user_id: alice.id, client_upload_id: aliceItem.client_upload_id,
    });
  });
});

describe("profiles", () => {
  it("creates a profile at sign-up, named from the sign-in provider", async () => {
    const profile = must(await alice.db.from("profiles").select().single());
    expect(profile).toMatchObject({ id: alice.id, display_name: "Alice", ai_consent_at: null });
    expect(must(await bob.db.from("profiles").select().single())).toMatchObject({ id: bob.id, display_name: null });
  });

  it("lets a user change only display_name and ai_consent_at", async () => {
    const consent = new Date().toISOString();
    must(await bob.db.from("profiles").update({ display_name: "Bob", ai_consent_at: consent }).eq("id", bob.id));
    const profile = must(await bob.db.from("profiles").select().single());
    expect(profile.display_name).toBe("Bob");
    expect(Date.parse(profile.ai_consent_at)).toBe(Date.parse(consent));

    for (const patch of [{ id: randomUUID() }, { created_at: consent }, { updated_at: consent }]) {
      const { error } = await bob.db.from("profiles").update(patch).eq("id", bob.id);
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });

  it("hides and protects another user's profile", async () => {
    expect(must(await bob.db.from("profiles").select().eq("id", alice.id))).toEqual([]);
    expect(
      must(await bob.db.from("profiles").update({ display_name: "Taken" }).eq("id", alice.id).select()),
    ).toEqual([]);
    expect((await bob.db.from("profiles").delete().eq("id", alice.id)).error?.code).toBe(PERMISSION_DENIED);
    expect((await bob.db.from("profiles").insert({ id: alice.id })).error?.code).toBe(PERMISSION_DENIED);
    expect(must(await admin.from("profiles").select().eq("id", alice.id).single()).display_name).toBe("Alice");
  });
});

describe("ai_usage", () => {
  it("shows a user only their own usage", async () => {
    expect(must(await alice.db.from("ai_usage").select())).toMatchObject([{ user_id: alice.id, count: 1 }]);
    expect(must(await bob.db.from("ai_usage").select())).toEqual([]);
  });

  it("refuses direct writes, to another user's usage and to your own", async () => {
    for (const user of [alice, bob]) {
      const table = () => user.db.from("ai_usage");
      const results = [
        await table().insert({ user_id: alice.id, day: "2020-01-01", count: 0 }),
        await table().update({ count: 0 }).eq("user_id", alice.id),
        await table().delete().eq("user_id", alice.id),
      ];
      for (const { error } of results) expect(error?.code).toBe(PERMISSION_DENIED);
    }
    expect(must(await admin.from("ai_usage").select().eq("user_id", alice.id))).toMatchObject([{ count: 1 }]);
  });
});

describe("invited_emails", () => {
  it("cannot be read or changed by a signed-in user", async () => {
    const table = () => bob.db.from("invited_emails");
    const results = [
      await table().select(),
      await table().insert({ email: "friend@example.com" }),
      await table().update({ email: "friend@example.com" }).eq("email", bob.email),
      await table().delete().eq("email", bob.email),
    ];
    for (const { error } of results) expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("a visitor who is not signed in", () => {
  const rows: Record<string, () => Record<string, unknown>> = {
    wardrobe_items: () => newItem(alice.id),
    profiles: () => ({ id: alice.id }),
    ai_usage: () => ({ user_id: alice.id, day: "2020-01-01" }),
    invited_emails: () => ({ email: "friend@example.com" }),
  };

  it.each(Object.keys(rows))("has no access to %s", async (name) => {
    const row = rows[name]();
    const [column, value] = Object.entries(row)[0];
    const table = () => newAnon().from(name);
    const results = [
      await table().select(),
      await table().insert(row),
      await table().update(row).eq(column, value),
      await table().delete().eq(column, value),
    ];
    for (const { error } of results) expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it("cannot call the RPCs", async () => {
    const quota = await newAnon().rpc("consume_ai_quota", { p_limit: 5 });
    const claim = await newAnon().rpc("claim_garment_for_tagging", { p_id: aliceItem.id });
    expect(quota.error?.code).toBe(PERMISSION_DENIED);
    expect(claim.error?.code).toBe(PERMISSION_DENIED);
  });
});

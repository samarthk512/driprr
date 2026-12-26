import { afterAll, describe, expect, it } from "vitest";
import {
  addItem, admin, cleanUp, createUser, invite, must, newAnon, newEmail, signUp,
} from "./helpers";

afterAll(cleanUp);

describe("invite-only sign-up", () => {
  it("refuses an email until it is invited", async () => {
    const email = newEmail();
    const refused = await signUp(email);
    expect(refused.user).toBeNull();
    // Supabase Auth hides the trigger's own message from clients.
    expect(refused.error?.message).toBe("Database error saving new user");

    // The same request works once invited, so the invitation is what made the difference.
    await invite(email);
    const accepted = await signUp(email);
    expect(accepted.error).toBeNull();
    expect(accepted.user?.email).toBe(email);
  });

  it("applies to users created with the secret key too", async () => {
    const { data, error } = await admin.auth.admin.createUser({ email: newEmail(), email_confirm: true });
    expect(data.user).toBeNull();
    expect(error).not.toBeNull();
  });

  it("refuses an account without an email", async () => {
    const { data, error } = await admin.auth.admin.createUser({ phone: "447700900123", phone_confirm: true });
    expect(data.user).toBeNull();
    expect(error).not.toBeNull();
    expect((await newAnon().auth.signInAnonymously()).data.user).toBeNull();
  });

  it("accepts an invited email in any letter case and creates one profile", async () => {
    const email = newEmail();
    await invite(email);
    const { db, user, error } = await signUp(email.toUpperCase());
    expect(error).toBeNull();
    expect(must(await db.from("profiles").select("id"))).toEqual([{ id: user!.id }]);
  });

  it("keeps the invitation list in lower case, so an invitation cannot silently fail to match", async () => {
    const { error } = await admin.from("invited_emails").insert({ email: "Someone@Example.com" });
    expect(error?.code).toBe("23514");
  });
});

it("deleting an auth user removes their rows and nobody else's", async () => {
  const [leaving, staying] = await Promise.all([createUser(), createUser()]);
  for (const user of [leaving, staying]) {
    await addItem(user);
    must(await user.db.rpc("consume_ai_quota", { p_limit: 5 }));
  }

  const { error } = await admin.auth.admin.deleteUser(leaving.id);
  expect(error).toBeNull();

  for (const [table, column] of [["profiles", "id"], ["wardrobe_items", "user_id"], ["ai_usage", "user_id"]]) {
    expect(must(await admin.from(table).select().eq(column, leaving.id)), table).toEqual([]);
    expect(must(await admin.from(table).select().eq(column, staying.id)), table).toHaveLength(1);
  }
});

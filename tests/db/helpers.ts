import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Settings of the running local stack, read at test time so that no key is ever stored in the repo. */
function readStack(): { url: string; publishableKey: string; secretKey: string; mailUrl: string } {
  const output = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_INTERNAL_IMAGE_REGISTRY: "docker.io" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output.slice(output.indexOf("{"))) as Record<string, string>;
  const { API_URL: url, PUBLISHABLE_KEY: publishableKey, SECRET_KEY: secretKey, MAILPIT_URL: mailUrl } = status;
  // These tests create and delete users, so they must never reach a hosted project.
  if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    throw new Error("Database tests only run against the local stack. Start it with `npx supabase start`.");
  }
  return { url, publishableKey, secretKey, mailUrl };
}

export const stack = readStack();
const PASSWORD = `test-${randomUUID()}`;

function client(key: string): SupabaseClient {
  return createClient(stack.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Bypasses all access rules. Only for setup, clean-up and checking what is really stored. */
export const admin = client(stack.secretKey);
/** A visitor who is not signed in. */
export const newAnon = () => client(stack.publishableKey);

export interface TestUser {
  id: string;
  email: string;
  db: SupabaseClient;
}

const createdUserIds = new Set<string>();
const invitedEmails = new Set<string>();

export const newEmail = () => `db-test-${randomUUID()}@example.com`;

export async function invite(email: string) {
  invitedEmails.add(email);
  must(await admin.from("invited_emails").insert({ email }));
}

export async function signUp(email: string) {
  const db = newAnon();
  const { data, error } = await db.auth.signUp({ email, password: PASSWORD });
  if (data.user) createdUserIds.add(data.user.id);
  return { db, user: data.user, error };
}

/** Invites, creates and signs in a real user. */
export async function createUser(metadata: Record<string, unknown> = {}): Promise<TestUser> {
  const email = newEmail();
  await invite(email);
  const created = await admin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: metadata,
  });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  createdUserIds.add(id);

  const db = newAnon();
  const signedIn = await db.auth.signInWithPassword({ email, password: PASSWORD });
  if (signedIn.error) throw signedIn.error;
  return { id, email, db };
}

/** Has cleanUp() remove a user who signed up through the app itself. */
export async function trackByEmail(email: string) {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const user = data.users.find((candidate) => candidate.email === email);
  if (user) createdUserIds.add(user.id);
}

/** Removes every user, invitation and file this test file made. */
export async function cleanUp() {
  for (const id of createdUserIds) {
    const files = await listFiles(id);
    if (files.length > 0) must(await admin.storage.from("wardrobe").remove(files));
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error && error.status !== 404) throw error;
  }
  if (invitedEmails.size > 0) {
    must(await admin.from("invited_emails").delete().in("email", [...invitedEmails]));
  }
}

async function listFiles(userId: string): Promise<string[]> {
  const bucket = admin.storage.from("wardrobe");
  const folders = must(await bucket.list(userId)) ?? [];
  const files: string[] = [];
  for (const folder of folders) {
    const entries = must(await bucket.list(`${userId}/${folder.name}`)) ?? [];
    files.push(...entries.map((entry) => `${userId}/${folder.name}/${entry.name}`));
  }
  return files;
}

/** Unwraps a Supabase result, failing the test on an unexpected error. */
export function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function newItem(userId: string, values: Record<string, unknown> = {}) {
  const id = randomUUID();
  return {
    id,
    user_id: userId,
    client_upload_id: randomUUID(),
    original_path: `${userId}/${id}/original.jpg`,
    ...values,
  };
}

export async function addItem(user: TestUser, values: Record<string, unknown> = {}) {
  return must(await user.db.from("wardrobe_items").insert(newItem(user.id, values)).select().single());
}

/** The stored row, read past the access rules. */
export async function storedItem(id: string) {
  return must(await admin.from("wardrobe_items").select().eq("id", id).maybeSingle());
}

export const PERMISSION_DENIED = "42501";
export const CHECK_VIOLATION = "23514";
export const UNIQUE_VIOLATION = "23505";

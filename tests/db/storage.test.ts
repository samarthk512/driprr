import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanUp, createUser, must, newAnon, type TestUser } from "./helpers";

const BUCKET = "wardrobe";
const jpeg = (text: string) => new Blob([text], { type: "image/jpeg" });

let alice: TestUser;
let bob: TestUser;
let alicePath: string;

const files = (user: TestUser) => user.db.storage.from(BUCKET);

/** The stored bytes, read past the access rules. */
async function storedText(path: string) {
  return must(await admin.storage.from(BUCKET).download(path))!.text();
}

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser(), createUser()]);
  alicePath = `${alice.id}/${randomUUID()}/original.jpg`;
  must(await files(alice).upload(alicePath, jpeg("alice")));
});
afterAll(cleanUp);

describe("the owner", () => {
  it("can upload, overwrite, read, sign and delete their own photo", async () => {
    const path = `${alice.id}/${randomUUID()}/cutout.webp`;
    must(await files(alice).upload(path, new Blob(["one"], { type: "image/webp" })));
    must(await files(alice).upload(path, new Blob(["two"], { type: "image/webp" }), { upsert: true }));
    expect(await must(await files(alice).download(path))!.text()).toBe("two");

    const { signedUrl } = must(await files(alice).createSignedUrl(path, 60))!;
    expect(await (await fetch(signedUrl)).text()).toBe("two");

    expect(must(await files(alice).remove([path]))).toHaveLength(1);
    expect((await admin.storage.from(BUCKET).download(path)).error).not.toBeNull();
  });
});

// Each attempt is checked twice: the call must fail, and the stored file must be unchanged.
describe.each([
  ["another user", () => bob.db],
  ["a visitor who is not signed in", newAnon],
])("%s", (_who, getClient) => {
  const bucket = () => getClient().storage.from(BUCKET);

  it("cannot read, list or sign the photo", async () => {
    expect((await bucket().download(alicePath)).error).not.toBeNull();
    expect((await bucket().createSignedUrl(alicePath, 60)).data).toBeNull();
    const signed = (await bucket().createSignedUrls([alicePath], 60)).data ?? [];
    expect(signed.filter((entry) => entry.signedUrl)).toEqual([]);
    expect((await bucket().list(alice.id)).data ?? []).toEqual([]);
    expect((await fetch(bucket().getPublicUrl(alicePath).data.publicUrl)).ok).toBe(false);
  });

  it("cannot upload into the owner's folder", async () => {
    const path = `${alice.id}/${randomUUID()}/original.jpg`;
    expect((await bucket().upload(path, jpeg("intruder"))).error).not.toBeNull();
    expect((await bucket().createSignedUploadUrl(path)).error).not.toBeNull();
    expect((await admin.storage.from(BUCKET).download(path)).error).not.toBeNull();
  });

  it("cannot overwrite the photo", async () => {
    expect((await bucket().upload(alicePath, jpeg("intruder"), { upsert: true })).error).not.toBeNull();
    expect((await bucket().update(alicePath, jpeg("intruder"))).error).not.toBeNull();
    expect(await storedText(alicePath)).toBe("alice");
  });

  it("cannot delete, move or copy the photo", async () => {
    const target = `${bob.id}/${randomUUID()}/original.jpg`;
    // Storage answers a refused delete with an empty list, so the stored file is the real check.
    expect((await bucket().remove([alicePath])).data ?? []).toEqual([]);
    expect((await bucket().move(alicePath, target)).error).not.toBeNull();
    expect((await bucket().copy(alicePath, target)).error).not.toBeNull();
    expect(await storedText(alicePath)).toBe("alice");
  });
});

describe("bucket rules", () => {
  it("does not let a user move their photo into another user's folder", async () => {
    const own = `${bob.id}/${randomUUID()}/original.jpg`;
    const target = `${alice.id}/${randomUUID()}/original.jpg`;
    must(await files(bob).upload(own, jpeg("bob")));
    expect((await files(bob).move(own, target)).error).not.toBeNull();
    expect((await files(bob).copy(own, target)).error).not.toBeNull();
    expect(await storedText(own)).toBe("bob");
  });

  it("does not accept files outside a user folder", async () => {
    expect((await files(bob).upload("original.jpg", jpeg("bob"))).error).not.toBeNull();
    expect((await files(bob).upload(`shared/${bob.id}/original.jpg`, jpeg("bob"))).error).not.toBeNull();
  });

  it("refuses other file types and files over 5 MB", async () => {
    const folder = `${bob.id}/${randomUUID()}`;
    const svg = new Blob(["<svg/>"], { type: "image/svg+xml" });
    expect((await files(bob).upload(`${folder}/original.jpg`, svg)).error).not.toBeNull();
    const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/jpeg" });
    expect((await files(bob).upload(`${folder}/original.jpg`, big)).error).not.toBeNull();
  });
});

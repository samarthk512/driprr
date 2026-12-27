import { expect, test } from "@playwright/test";
import { admin, newEmail } from "../db/helpers";
import { TAGGING_VERSION } from "@/lib/domain/garment";
import { photo, removeEveryone, requestLink, shoot, signIn, watchOffSite } from "./helpers";

test.afterAll(removeEveryone);

test("signed-out visitors and uninvited addresses are kept out", async ({ page, request }) => {
  await page.goto("/wardrobe");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  expect((await request.get("/api/garments")).status()).toBe(401);
  await requestLink(page, newEmail());
  await expect(page.getByText(/not on the tester list/)).toBeVisible();
});

test("photos become tagged, reviewed garments that only their owner can see", async ({ browser, page: first }) => {
  const page = await signIn(browser, first);
  const offSite = watchOffSite(page);
  await shoot(page, "1-empty");

  // Consent comes before the first photo.
  await page.goto("/wardrobe/add");
  await expect(page.getByText(/Google Gemini/).first()).toBeVisible();
  await shoot(page, "2-consent");
  await page.getByRole("button", { name: "I agree" }).click();

  await page.getByLabel("Choose photos").setInputFiles(["t-shirt.jpg", "trousers.jpg", "shoes.jpg"].map(photo));
  const list = async () => (await (await page.request.get("/api/garments")).json()).garments;
  await expect.poll(async () => (await list()).filter((g: { processing_status: string }) => g.processing_status === "needs_review").length,
    { timeout: 80_000 }).toBe(3);
  await expect.poll(async () => (await list()).filter((g: { cutout_url: string | null }) => g.cutout_url).length,
    { timeout: 40_000 }).toBeGreaterThan(0);
  await shoot(page, "3-added");
  const garments = await list();
  console.log(garments.map((g: Record<string, unknown>) =>
    [g.name, g.category, g.subcategory, g.main_colour, g.pattern, g.warmth, g.formality, g.material, g.cutout_url ? "cutout" : "no cutout"].join(" | ")).join("\n"));

  // Review all three.
  await page.goto("/wardrobe");
  await expect(page.getByText("3 to review")).toBeVisible();
  await page.goto("/wardrobe/review");
  for (let left = 3; left > 0; left--) {
    await expect(page.getByText(left === 1 ? "Last one" : `${left} to review`)).toBeVisible();
    if (left === 3) await shoot(page, "4-review");
    await page.getByRole("button", { name: "Looks good" }).click();
  }
  await expect(page.getByText("All reviewed")).toBeVisible();
  expect((await list()).every((g: { processing_status: string }) => g.processing_status === "ready")).toBe(true);
  await page.goto("/wardrobe");
  const tiles = page.getByRole("main").locator("li img");
  await expect(tiles).toHaveCount(3);
  await expect.poll(() => tiles.evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await shoot(page, "5-wardrobe");

  // Tagged before the app knew products: looked at again on the next visit, without a new review.
  const older = await list();
  const { data: before } = await admin.from("wardrobe_items").select("ai_result").eq("id", older[0].id).single();
  await admin.from("wardrobe_items").update({
    ai_result: { ...before!.ai_result, version: 1 }, name: "Air Jordan 1 High", brand: "Jordan", product: "Air Jordan 1 High",
    colourway: "Pine Green", user_confirmed_fields: ["name", "brand", "product", "colourway"],
  }).eq("id", older[0].id).throwOnError();
  await page.reload();
  await expect.poll(async () => (await list()).map((g: { processing_status: string; ai_result: { version: number } }) =>
    `${g.processing_status} ${g.ai_result.version}`)).toEqual(Array(3).fill(`ready ${TAGGING_VERSION}`));
  await page.goto(`/wardrobe/${older[0].id}`);
  await expect(page.getByRole("heading", { name: "Air Jordan 1 High" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Colourway.*Pine Green/ })).toBeVisible();
  // Every garment turns up in 3D by itself, made on the device.
  await expect(page.getByRole("button", { name: "Show photo" })).toBeVisible();
  await expect(page.getByText("Loading 3D")).toHaveCount(0);
  await expect(page.getByText("3D could not be shown")).toHaveCount(0);
  await shoot(page, "6-solid");
  // Pictures found online make it better. They are cut out here, saved, and used from then on.
  expect(await page.getByRole("link", { name: "Search by name" }).getAttribute("href")).toContain("Air+Jordan+1+High");
  const model = () => page.locator("model-viewer").getAttribute("src");
  const guessed = await model();
  await page.getByLabel("Choose picture: front").setInputFiles(photo("t-shirt.jpg"));
  await expect(page.getByRole("img", { name: "Front, change it" })).toBeVisible({ timeout: 40_000 });
  await page.getByLabel("Choose picture: back").setInputFiles(photo("trousers.jpg"));
  await expect(page.getByRole("img", { name: "Back, change it" })).toBeVisible({ timeout: 40_000 });
  await expect.poll(async () => (await page.locator("model-viewer").count()) === 1 && (await model()) !== guessed).toBe(true);
  await expect(page.getByText("The depth is estimated")).toBeVisible();
  await expect(page.getByText("Loading 3D")).toHaveCount(0);
  await shoot(page, "6-pictures");
  await page.getByRole("heading", { name: "Better 3D" }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Remove back" }).scrollIntoViewIfNeeded();
  await shoot(page, "6-slots");
  await page.getByRole("button", { name: "Remove back" }).click();
  await expect(page.getByRole("img", { name: "Back, change it" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("img", { name: "Front, change it" })).toBeVisible();
  await page.getByRole("button", { name: "Show photo" }).click();
  await expect(page.getByRole("button", { name: "Show in 3D" })).toBeVisible();
  await page.getByRole("button", { name: /Colourway/ }).scrollIntoViewIfNeeded();
  await shoot(page, "7-product");

  // Shoes can also get a paid model, which then takes the place of ours. It is saved, so it is there again after a reload.
  await expect(page.getByRole("button", { name: "Make 3D model" })).toHaveCount(0);
  await admin.from("wardrobe_items").update({ category: "footwear", subcategory: "trainers" }).eq("id", older[0].id).throwOnError();
  await page.reload();
  await shoot(page, "8-offer");
  await page.getByRole("button", { name: "Make 3D model" }).click();
  await expect(page.getByText("Making the more exact 3D model")).toBeVisible();
  await expect(page.getByText("Making the more exact 3D model")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText("Loading 3D")).toHaveCount(0);
  await expect(page.getByText("3D could not be shown")).toHaveCount(0);
  await shoot(page, "9-model");
  await page.reload();
  await expect(page.getByRole("button", { name: "Make 3D model" })).toHaveCount(0);
  await admin.from("garment_models").delete().eq("item_id", older[0].id).throwOnError();

  // Someone else sees none of it.
  const stranger = await signIn(browser, first);
  expect((await (await stranger.request.get("/api/garments")).json()).garments).toEqual([]);
  const target = garments[0];
  expect((await stranger.request.get(`/api/garments/${target.id}`)).status()).toBe(404);
  expect((await stranger.request.delete(`/api/garments/${target.id}`)).status()).toBe(404);

  // Delete one, photo files included.
  await page.goto(`/wardrobe/${target.id}`);
  await shoot(page, "6-detail");
  await page.getByRole("button", { name: /^Delete/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/wardrobe$/);
  expect(await list()).toHaveLength(2);
  const { data: owner } = await admin.from("wardrobe_items").select("user_id").eq("id", garments[1].id).single();
  const { data: files } = await admin.storage.from("wardrobe").list(`${owner!.user_id}/${target.id}`);
  expect(files).toEqual([]);

  // The browser itself talks to nobody but us and Supabase.
  expect(offSite).toEqual([]);
});

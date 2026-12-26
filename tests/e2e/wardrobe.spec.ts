import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { admin, cleanUp, invite, newEmail, stack, trackByEmail } from "../db/helpers";

const photo = (name: string) => path.join(__dirname, "photos", name);
const shots = process.env.E2E_SHOTS;
const shoot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
};

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await trackByEmail(email);
  await cleanUp();
});

async function requestLink(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /email|link/i }).first().click();
}

async function linkFor(email: string): Promise<string> {
  let html = "";
  await expect.poll(async () => {
    const found = await (await fetch(`${stack.mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (!found.messages?.length) return false;
    html = (await (await fetch(`${stack.mailUrl}/api/v1/message/${found.messages[0].ID}`)).json()).HTML;
    return true;
  }).toBe(true);
  return html.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&");
}

/** Signs up a new, invited person by email link. The link is opened in a different browser on purpose. */
async function signIn(browser: Browser, page: Page): Promise<Page> {
  const email = newEmail();
  emails.push(email);
  await invite(email);
  await requestLink(page, email);
  const other = await (await browser.newContext()).newPage();
  await other.goto(await linkFor(email));
  await expect(other).toHaveURL(/\/wardrobe$/);
  return other;
}

test("signed-out visitors and uninvited addresses are kept out", async ({ page, request }) => {
  await page.goto("/wardrobe");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  expect((await request.get("/api/garments")).status()).toBe(401);
  await requestLink(page, newEmail());
  await expect(page.getByText(/not on the tester list/)).toBeVisible();
});

test("photos become tagged, reviewed garments that only their owner can see", async ({ browser, page: first }) => {
  const offSite: string[] = [];
  const page = await signIn(browser, first);
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith("http") && hostname !== "127.0.0.1") offSite.push(request.url());
  });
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

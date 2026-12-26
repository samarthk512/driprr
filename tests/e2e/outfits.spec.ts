import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Outfit, TodayPlan } from "@/lib/domain/outfit";
import { photo, removeEveryone, shoot, signIn, watchOffSite } from "./helpers";

test.afterAll(removeEveryone);

const REAL_AI = process.env.E2E_VISION === "gemini";
const base = { secondary_colours: [], pattern: "plain", material: null, fit: "regular", style_tags: ["minimal"], seasons: ["spring", "autumn"] };

/** Known details instead of the tagger's, so that the outfits do not depend on it. */
const CLOTHES = [
  ["t-shirt.jpg", { name: "Plain tee", category: "top", subcategory: "t-shirt", main_colour: "white", warmth: "light", formality: "casual" }],
  ["t-shirt.jpg", { name: "Second tee", category: "top", subcategory: "t-shirt", main_colour: "grey", warmth: "medium", formality: "casual" }],
  ["trousers.jpg", { name: "Navy chinos", category: "bottom", subcategory: "chinos", main_colour: "navy", warmth: "medium", formality: "smart casual" }],
  ["trousers.jpg", { name: "Black jeans", category: "bottom", subcategory: "jeans", main_colour: "black", warmth: "medium", formality: "casual" }],
  ["shoes.jpg", { name: "White trainers", category: "footwear", subcategory: "trainers", main_colour: "white", warmth: null, formality: "casual" }],
] as const;

async function addClothes(page: Page) {
  const api = page.request;
  // The routes only accept requests from our own pages.
  const headers = { origin: new URL(page.url()).origin };
  expect((await api.post("/api/consent", { headers })).status()).toBe(204);
  for (const [file, details] of CLOTHES) {
    const added = await api.post("/api/garments", {
      headers,
      multipart: { client_upload_id: randomUUID(), file: { name: file, mimeType: "image/jpeg", buffer: readFileSync(photo(file)) } },
    });
    expect(added.status()).toBe(201);
    const { id } = (await added.json()).garment;
    expect((await api.post(`/api/garments/${id}/tag`, { headers })).status()).toBe(200);
    const patched = await api.patch(`/api/garments/${id}`, { headers, data: { ...base, ...details, confirm: true } });
    expect(patched.status(), await patched.text()).toBe(200);
  }
}

const localDay = (page: Page) => page.evaluate(() => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
});

test("a day's outfit can be swapped, worn, saved and turned down, by its owner only", async ({ browser, page: first }) => {
  const page = await signIn(browser, first);
  const offSite = watchOffSite(page);
  await expect(page.getByRole("link", { name: "Add photos" }).first()).toBeVisible();
  await addClothes(page);

  const day = await localDay(page);
  const headers = { origin: new URL(page.url()).origin };
  const plan = async (from = page): Promise<TodayPlan> =>
    (await from.request.post("/api/today", { headers, data: { day, hour: 9 } })).json();
  const listed = async (view: string, from = page): Promise<Outfit[]> =>
    (await (await from.request.get(`/api/outfits?view=${view}`)).json()).outfits;

  // Without a city there is an outfit, and nothing is claimed about the weather.
  await page.reload();
  const wear = page.getByRole("button", { name: "Wear this", exact: true });
  await expect(wear).toBeVisible();
  await shoot(page, "7-today-no-city");
  await page.getByRole("button", { name: /Set your city/ }).click();
  await page.getByLabel("Find your city").fill("Lond");
  await page.getByRole("button", { name: /London/ }).first().click();
  await expect(page.getByText(/London, .+ to /)).toBeVisible();
  await expect(page.getByRole("link", { name: /Open-Meteo/ })).toBeVisible();

  // The same outfits after a reload.
  const before = await plan();
  expect(before.weather).not.toBeNull();
  await page.reload();
  await expect(wear).toBeVisible();
  expect((await plan()).outfits.map(({ id }) => id)).toEqual(before.outfits.map(({ id }) => id));
  if (REAL_AI) {
    await expect.poll(async () => (await plan()).outfits[0].explanation_ai, { timeout: 40_000 }).toBe(true);
    console.log((await plan()).outfits[0].explanation);
  }
  await shoot(page, "8-today");

  // Swap the trousers for the other pair, whichever is on show.
  const bottom = before.outfits[0].items.find(({ slot }) => slot === "bottom")!.garment.name!;
  const other = bottom === "Navy chinos" ? "Black jeans" : "Navy chinos";
  const rows = page.getByRole("main").getByRole("listitem");
  await rows.getByRole("button", { name: new RegExp(`${bottom}.*Swap`) }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: new RegExp(other) })).toBeVisible();
  await shoot(page, "9-swap");
  await sheet.getByRole("button", { name: new RegExp(other) }).click();
  await expect(rows.getByRole("button", { name: new RegExp(`${other}.*Swap`) })).toBeVisible();

  // Nothing counts as worn until it is said.
  expect(await listed("worn")).toEqual([]);
  await wear.click();
  await expect(page.getByText("Wearing this today")).toBeVisible();
  await page.getByRole("button", { name: "Save this outfit" }).click();
  await expect.poll(async () => (await listed("saved")).length).toBe(1);
  const [worn] = await listed("worn");
  expect(worn.worn_days).toEqual([day]);
  expect(worn.items.map(({ garment }) => garment.name)).toContain(other);
  await page.reload();
  await expect(page.getByText("Wearing this today")).toBeVisible();
  await shoot(page, "10-worn");

  // The library shows it, and it opens.
  await page.goto("/outfits");
  await page.getByRole("main").getByRole("link", { name: /Casual/ }).click();
  await expect(page).toHaveURL(new RegExp(`/outfits/${worn.id}$`));
  await expect(page.getByText("Wearing this today")).toBeVisible();
  await shoot(page, "11-outfit");

  // Someone else can neither see nor touch it.
  const stranger = await signIn(browser, first);
  expect(await listed("saved", stranger)).toEqual([]);
  expect((await plan(stranger)).outfits).toEqual([]);
  const api = stranger.request;
  expect((await api.put(`/api/outfits/${worn.id}/saved`, { headers, data: {} })).status()).toBe(404);
  expect((await api.put(`/api/outfits/${worn.id}/worn`, { headers, data: { day } })).status()).toBe(404);
  expect((await api.post(`/api/outfits/${worn.id}/feedback`, { headers, data: { type: "like", day } })).status()).toBe(404);
  expect((await api.get(`/api/outfits/${worn.id}/swaps?slot=bottom&day=${day}`)).status()).toBe(404);

  // Take it off again, turn it down with a reason, and take the reason back.
  await page.goto("/");
  await page.getByRole("button", { name: /I am not wearing this/ }).click();
  await expect(wear).toBeVisible();
  expect(await listed("worn")).toEqual([]);
  await page.getByRole("button", { name: "Not today" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Too casual" }).click();
  await expect(page.getByText(/^Noted/)).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Your feedback was taken back")).toBeVisible();

  // No shoes left means no outfit, and the screen says why.
  const { garments } = await (await page.request.get("/api/garments")).json();
  const shoes = garments.find(({ category }: { category: string }) => category === "footwear");
  await page.request.patch(`/api/garments/${shoes.id}`, { headers, data: { availability: "laundry" } });
  await page.reload();
  await expect(page.getByRole("heading", { name: /No shoes ready to wear/ })).toBeVisible();

  // Forecasts and AI wording go through our server, never straight from the browser.
  expect(offSite).toEqual([]);
});

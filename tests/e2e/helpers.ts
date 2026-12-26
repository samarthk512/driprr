import path from "node:path";
import { expect, type Browser, type Page } from "@playwright/test";
import { cleanUp, invite, newEmail, stack, trackByEmail } from "../db/helpers";

export const photo = (name: string) => path.join(__dirname, "photos", name);
const shots = process.env.E2E_SHOTS;
export const shoot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
};

const emails: string[] = [];

export async function removeEveryone() {
  for (const email of emails) await trackByEmail(email);
  await cleanUp();
}

export async function requestLink(page: Page, email: string) {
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
export async function signIn(browser: Browser, page: Page): Promise<Page> {
  const email = newEmail();
  emails.push(email);
  await invite(email);
  await requestLink(page, email);
  const other = await (await browser.newContext()).newPage();
  await other.goto(await linkFor(email));
  await expect(other).toHaveURL(/3000\/$/);
  return other;
}

/** Collects every request a page makes to a host other than ours. */
export function watchOffSite(page: Page): string[] {
  const offSite: string[] = [];
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith("http") && hostname !== "127.0.0.1") offSite.push(request.url());
  });
  return offSite;
}

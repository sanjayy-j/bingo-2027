import { type Browser, expect, type Page } from "@playwright/test";
import { sampleList } from "../support/sample-goals.mjs";

export async function signIn(browser: Browser, name: string, path = "/"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: `Play as ${name}` }).click();
  return page;
}

export const shot = async (page: Page, name: string) => {
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `docs/screenshots/${name}.png` });
};

/** Creates a group and returns its address. */
export async function createGroup(page: Page, name: string): Promise<string> {
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return page.url();
}

/** Fills and locks the sample card, starting from the group's page. */
export async function lockSampleCard(page: Page) {
  await page.getByRole("link", { name: "Start your card" }).click();
  await page.getByRole("button", { name: "Paste a list" }).click();
  await page.getByLabel("Your goals").fill(sampleList);
  await page.getByRole("button", { name: "Add 25 goals" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await page.getByRole("button", { name: "Lock card" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lock card" }).click();
  await expect(page.getByRole("heading", { name: "Your card", exact: true })).toBeVisible();
}

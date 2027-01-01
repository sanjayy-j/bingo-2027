import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const groups = { name: "Your groups" };

test("Google returns to this site, and both ways of signing in reach the same account", async ({ browser }) => {
  const direct = await signIn(browser, "Asha");
  await expect(direct.getByRole("heading", groups)).toBeVisible();
  await direct.goto("/settings");
  await direct.getByLabel("Name").fill("Asha the First");
  await direct.getByRole("button", { name: "Save name" }).click();

  // A preview address is not known to Google, so it goes through Supabase instead.
  const preview = await (await browser.newContext({ baseURL: "http://127.0.0.1:3100" })).newPage();
  await preview.goto("/");
  await preview.getByRole("button", { name: "Continue with Google" }).click();
  await expect(preview).toHaveURL(/\/auth\/v1\/authorize/);
  await preview.getByRole("link", { name: "Play as Asha" }).click();
  await expect(preview.getByRole("heading", groups)).toBeVisible();
  await preview.goto("/settings");
  await expect(preview.getByLabel("Name")).toHaveValue("Asha the First");
  await preview.getByLabel("Name").fill("Asha");
  await preview.getByRole("button", { name: "Save name" }).click();
});

test("cancelling, or using someone else's sign-in link, does not sign anyone in", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const problem = page.getByText("Google sign-in did not finish.");
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const link = (await page.getByRole("link", { name: "Play as Asha" }).getAttribute("href"))!;
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(problem).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.getByText("Google sign-in did not finish.")).toBeVisible();
  await other.goto("/groups");
  await expect(other.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

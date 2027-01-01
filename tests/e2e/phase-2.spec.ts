import { expect, type Page, test } from "@playwright/test";
import { createGroup, lockSampleCard, shot, signIn } from "./helpers";

async function complete(page: Page, goal: string, note = "") {
  await page.getByRole("button", { name: goal }).click();
  const sheet = page.getByRole("dialog");
  if (note) await sheet.getByLabel("Note for your friends").fill(note);
  await sheet.getByRole("button", { name: "Mark as done" }).click();
  // The panel closes by itself when the goal finishes a line.
  await expect(sheet.getByText(/^Done on/).or(page.getByText(/^Bingo!/)).first()).toBeVisible();
  if (await sheet.isVisible()) await sheet.getByRole("button", { name: "Close" }).click();
}

const TOP_ROW = ["Swim 1 km", "Finish a half marathon", "Learn 100 words", "Bake a loaf", "Visit a museum"];

test("a player finishes a line and undoes a goal", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await createGroup(asha, "Line makers");
  await lockSampleCard(asha);

  for (const goal of TOP_ROW.slice(0, 4)) await complete(asha, goal);
  await expect(asha.getByRole("status")).toHaveText("0 lines, 4 of 25 goals done. 1 line needs one more goal.");
  // The bar names the goal that finishes the line, and opens it.
  await expect(asha.getByText("One more for row 1:")).toContainText("Visit a museum");
  await asha.getByRole("button", { name: "Open goal" }).click();
  await expect(asha.getByRole("dialog")).toContainText("Visit a museum");
  await asha.getByRole("button", { name: "Close" }).click();
  await complete(asha, TOP_ROW[4], "Went on a rainy Sunday");
  await expect(asha.getByRole("status")).toHaveText("1 line, 5 of 25 goals done");
  await complete(asha, "Send a postcard");
  await expect(asha.getByRole("button", { name: /Done, in a finished line/ })).toHaveCount(5);
  expect(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(asha, "finished-line");

  // The note is kept, and undoing the goal breaks the line.
  await asha.reload();
  await asha.getByRole("button", { name: "Visit a museum" }).click();
  const sheet = asha.getByRole("dialog");
  await expect(sheet.getByRole("paragraph").filter({ hasText: "Went on a rainy Sunday" })).toBeVisible();
  await sheet.getByText("Not done after all?").click();
  await sheet.getByRole("button", { name: "Undo this goal" }).click();
  await expect(sheet.getByRole("button", { name: "Mark as done" })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(asha.getByRole("status")).toHaveText("0 lines, 5 of 25 goals done. 1 line needs one more goal.");
});

test("friends see the leaderboard and each other's cards", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const groupUrl = await createGroup(asha, "Rivals");
  await asha.evaluate(() => Object.defineProperty(navigator, "share", {
    value: async (data: { url: string }) => { document.title = data.url; },
  }));
  await asha.getByRole("button", { name: "Share invite link" }).click();
  await expect(asha).toHaveTitle(/\/join\//);
  const invite = new URL(await asha.title()).pathname;
  await lockSampleCard(asha);
  for (const goal of TOP_ROW) await complete(asha, goal, goal === "Visit a museum" ? "Went on a rainy Sunday" : "");

  const ben = await signIn(browser, "Ben", invite);
  await ben.getByRole("button", { name: "Join group" }).click();
  await lockSampleCard(ben);
  for (const goal of ["Meditate daily", "Grow a plant", "Send a postcard", "Volunteer five"]) await complete(ben, goal);
  const chen = await signIn(browser, "Chen", invite);
  await chen.getByRole("button", { name: "Join group" }).click();

  await ben.goto(groupUrl);
  const rows = ben.locator(".ticket li").filter({ hasText: /Asha|Ben|Chen/ });
  await expect(rows.nth(0)).toBeVisible();
  await expect(rows.nth(0)).toContainText(/Place 1\s*Asha.*5 goals done, 13 points.*1\s*line/);
  await expect(rows.nth(1)).toContainText(/Place 2\s*Ben \(you\).*1 line one goal away.*0\s*lines/);
  await expect(rows.nth(2)).toContainText("Card not started");
  expect(await ben.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(ben, "leaderboard");

  // Ben can read Asha's card but gets no buttons that change it.
  await rows.nth(0).getByRole("link").click();
  await expect(ben.getByRole("heading", { name: "Asha’s card" })).toBeVisible();
  await ben.getByRole("button", { name: "Visit a museum" }).click();
  await expect(ben.getByRole("dialog").getByText("Went on a rainy Sunday")).toBeVisible();
  await expect(ben.getByRole("dialog").getByRole("button")).toHaveCount(1);
});

import { expect, type Page, test } from "@playwright/test";
import { createGroup, joinAs, lockSampleCard, shot, signIn } from "./helpers";

async function complete(page: Page, goal: string) {
  await page.getByRole("button", { name: goal }).click();
  await page.getByRole("button", { name: "Mark as done" }).click();
}
const TOP_ROW = ["Swim 1 km", "Finish a half marathon", "Learn 100 words", "Bake a loaf", "Visit a museum"];

async function finishTopRow(page: Page) {
  for (const goal of TOP_ROW.slice(0, 4)) {
    await complete(page, goal);
    await expect(page.getByText(/^Done on/)).toBeVisible();
    await expect(page.getByText(/^Bingo!/)).toHaveCount(0);
    await page.getByRole("button", { name: "Close" }).click();
  }
  await complete(page, TOP_ROW[4]);
}

test("finishing a line is celebrated once, then the card settles", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await createGroup(asha, "Party");
  await lockSampleCard(asha);
  await finishTopRow(asha);
  await expect(asha.getByText("Bingo! You finished row 1.")).toBeVisible();
  await expect(asha.getByRole("dialog")).toHaveCount(0);
  await expect(asha.locator(".falling-balls")).toBeVisible();
  await expect(asha.locator(".falling-balls .ball").first()).toHaveCSS("background-color", "rgb(143, 214, 184)");
  await expect(asha.locator(".square-wave")).toHaveCount(5);
  // Balls falling past the edge must not make the page scroll sideways.
  expect(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(asha.locator(".falling-balls")).toHaveCount(0, { timeout: 6000 });
  await expect(asha.getByText(/^Bingo!/)).toHaveCount(0);
  await asha.reload();
  await expect(asha.getByRole("status")).toHaveText("1 line, 5 of 25 goals done");
  await expect(asha.getByText(/^Bingo!/)).toHaveCount(0);
});

test("people who prefer less motion get the message without the movement", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await asha.emulateMedia({ reducedMotion: "reduce" });
  await createGroup(asha, "Calm");
  await lockSampleCard(asha);
  await finishTopRow(asha);
  await expect(asha.getByText("Bingo! You finished row 1.")).toBeVisible();
  await expect(asha.locator(".falling-balls")).toBeHidden();
});

// Last in this file, because it ends every demo game.
test("the results page opens when the game ends, and cards become read-only", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const groupUrl = await createGroup(asha, "Finale");
  const ben = await joinAs(browser, "Ben", asha);
  await lockSampleCard(asha);
  await finishTopRow(asha);
  await expect(asha.getByText(/^Bingo!/)).toBeVisible();
  await lockSampleCard(ben);
  await complete(ben, "Send a postcard");
  await expect(ben.getByText(/^Done on/)).toBeVisible();

  // The page does not exist for players before the end.
  await ben.goto(`${groupUrl}/results`);
  await expect(ben.getByRole("link", { name: "See your card" })).toBeVisible();
  await expect(ben.getByRole("link", { name: "See the final results" })).toHaveCount(0);

  await ben.request.post("http://localhost:54329/demo/end-games");
  // An open page notices by itself.
  await ben.getByRole("link", { name: "See the final results" }).click({ timeout: 20_000 });
  await expect(ben.getByRole("heading", { name: "Asha wins!" })).toBeVisible();
  await expect(ben.getByText("With 1 line and 13 points.")).toBeVisible();
  await expect(ben.getByText(/^Asha finished row 1/)).toBeVisible();
  expect(await ben.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(ben, "results");

  await ben.goto(`${groupUrl}/card`);
  await expect(ben.getByText("The game has ended, so this card is final.")).toBeVisible();
  await ben.getByRole("button", { name: "Send a postcard" }).click();
  await expect(ben.getByRole("dialog").getByRole("button")).toHaveCount(1);
  await ben.goto(groupUrl);
  await expect(ben.getByText(/^The game ended on/)).toBeVisible();
  await expect(ben.getByRole("button", { name: "Share invite link" })).toHaveCount(0);
});

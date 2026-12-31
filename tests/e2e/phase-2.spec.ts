import { expect, type Page, test } from "@playwright/test";
import { createGroup, lockSampleCard, shot, signIn } from "./helpers";

async function complete(page: Page, goal: string, note = "") {
  await page.getByRole("button", { name: goal }).click();
  const sheet = page.getByRole("dialog");
  if (note) await sheet.getByLabel("Note for your friends").fill(note);
  await sheet.getByRole("button", { name: "Mark as done" }).click();
  await expect(sheet.getByText(/^Done on/)).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
}

const TOP_ROW = ["Swim 1 km", "Finish a half marathon", "Learn 100 words", "Bake a loaf", "Visit a museum"];

test("a player finishes a line and undoes a goal", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await createGroup(asha, "Line makers");
  await lockSampleCard(asha);

  for (const goal of TOP_ROW.slice(0, 4)) await complete(asha, goal);
  await expect(asha.getByRole("status")).toHaveText("0 lines, 4 of 25 goals done. 1 line needs one more goal.");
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
  await expect(sheet.getByText("Went on a rainy Sunday")).toBeVisible();
  await sheet.getByText("Not done after all?").click();
  await sheet.getByRole("button", { name: "Undo this goal" }).click();
  await expect(sheet.getByRole("button", { name: "Mark as done" })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(asha.getByRole("status")).toHaveText("0 lines, 5 of 25 goals done. 1 line needs one more goal.");
});

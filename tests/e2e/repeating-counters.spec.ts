import { expect, test } from "@playwright/test";
import { createGroup, joinAs, lockSampleCard, signIn } from "./helpers";

test("a player counts a goal every month, and friends see how it is going", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const groupUrl = await createGroup(asha, "Regulars");
  const ben = await joinAs(browser, "Ben", asha);
  await lockSampleCard(asha);

  await asha.getByRole("button", { name: "Meditate daily" }).click();
  const sheet = asha.getByRole("dialog");
  await sheet.getByText("Count your progress").click();
  await sheet.getByLabel("What do you want to count?").selectOption({ label: "A number of times every month" });
  await sheet.getByLabel("Times a month").fill("2");
  await sheet.getByLabel("Number of months").fill("6");
  await sheet.getByRole("button", { name: "Add counter" }).click();
  await expect(sheet.getByText("2 times a month for 6 months")).toBeVisible();
  await sheet.getByRole("button", { name: "Add 1" }).click();
  await expect(sheet.getByText("This month: 1 of 2")).toBeVisible();
  await expect(sheet.getByText("0 of 6 months reached")).toBeVisible();
  await sheet.getByRole("button", { name: "Add 1" }).click();
  await expect(sheet.getByText("1 of 6 months reached")).toBeVisible();

  await ben.goto(groupUrl);
  await ben.getByRole("link", { name: /^Place \d+\s*Asha/ }).click();
  await ben.getByRole("button", { name: /Meditate daily.*Progress: 1\/6 months/ }).click();
  await expect(ben.getByRole("dialog").getByText("This month: 2 of 2")).toBeVisible();
  await expect(ben.getByRole("button", { name: "Add 1" })).toHaveCount(0);

  // Changing the counter is an edit like any other.
  await sheet.getByText("Ask to change this goal").click();
  await sheet.getByLabel("Counter (optional)").selectOption("week");
  await sheet.getByLabel("Times a week").fill("4");
  await sheet.getByLabel("Number of weeks").fill("13");
  await sheet.getByRole("button", { name: "Send for approval" }).click();
  await expect(asha.getByText("(4 times a week for 13 weeks)")).toBeVisible();
});

test("a draft goal can already have a repeating counter", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await createGroup(asha, "Planners");
  await asha.getByRole("link", { name: "Start your card" }).click();
  await asha.getByRole("button", { name: /^Row 1, column 1/ }).click();
  const sheet = asha.getByRole("dialog");
  await sheet.getByLabel("Goal", { exact: true }).fill("Go swimming");
  await sheet.getByLabel("Counter (optional)").selectOption("week");
  await sheet.getByLabel("Times a week").fill("2");
  await sheet.getByLabel("Number of weeks").fill("20");
  await sheet.getByRole("button", { name: "Add goal" }).click();
  await expect(asha.getByText("Draft saved")).toBeVisible();
  await asha.reload();
  await asha.getByRole("button", { name: /Go swimming/ }).click();
  await expect(sheet.getByLabel("Times a week")).toHaveValue("2");
  await expect(sheet.getByLabel("Number of weeks")).toHaveValue("20");
});

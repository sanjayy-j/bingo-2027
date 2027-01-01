import { expect, test } from "@playwright/test";
import { createGroup, joinAs, lockSampleCard, signIn } from "./helpers";

test("a locked goal can be hidden from one group and shown again", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const family = await createGroup(asha, "Family");
  const ben = await joinAs(browser, "Ben", asha);
  await lockSampleCard(asha);
  await asha.goto("/groups");
  const college = await createGroup(asha, "College");
  const chen = await joinAs(browser, "Chen", asha);
  await asha.getByRole("link", { name: "Use a card you already have" }).click();
  await asha.locator("li.ticket").filter({ has: asha.getByText("Family", { exact: true }) }).getByRole("button", { name: "Use this card" }).click();
  await expect(asha.getByRole("heading", { name: "Your card", exact: true })).toBeVisible();

  const hide = async (goal: string) => {
    await asha.getByRole("button", { name: goal }).click();
    await asha.getByText("Choose who can read this goal").click();
  };
  const sheet = asha.getByRole("dialog");
  await hide("Perform a song");
  await sheet.getByLabel("Hide from College").check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Hidden from College.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  const open = async (page: typeof ben, group: string) => {
    await page.goto(group);
    await page.getByRole("link", { name: /^Place \d+\s*Asha/ }).click();
    await expect(page.getByRole("heading", { name: "Asha’s card" })).toBeVisible();
  };
  await open(chen, college);
  await expect(chen.getByText("Perform a song")).toHaveCount(0);
  await expect(chen.getByRole("button", { name: "Private" })).toHaveCount(1);
  expect(await chen.content()).not.toContain("Perform a song");
  await open(ben, family);
  await expect(ben.getByRole("button", { name: "Perform a song" })).toBeVisible();

  // Two is the limit for each group, and the third choice is closed.
  await hide("Visit a museum");
  await sheet.getByLabel("Hide from College").check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Hidden from College.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await hide("Read 6 novels");
  await expect(sheet.getByLabel("Hide from College")).toBeDisabled();
  await expect(sheet.getByLabel("Hide from Family")).toBeEnabled();
  await sheet.getByRole("button", { name: "Close" }).click();

  await hide("Perform a song");
  await sheet.getByLabel("Hide from College").uncheck();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Hidden from College.")).toHaveCount(0);
  await open(chen, college);
  await expect(chen.getByRole("button", { name: "Perform a song" })).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { createGroup, lockSampleCard, signIn } from "./helpers";

test("a goal can be marked as done with only a keyboard", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await createGroup(asha, "Keys only");
  await lockSampleCard(asha);
  const square = asha.getByRole("button", { name: "Swim 1 km" });
  for (let i = 0; i < 12 && !(await square.evaluate((el) => el === document.activeElement)); i++) await asha.keyboard.press("Tab");
  await expect(square).toBeFocused();
  await asha.keyboard.press("Enter");
  const sheet = asha.getByRole("dialog");
  const done = sheet.getByRole("button", { name: "Mark as done" });
  for (let i = 0; i < 6 && !(await done.evaluate((el) => el === document.activeElement)); i++) await asha.keyboard.press("Tab");
  await expect(done).toBeFocused();
  await asha.keyboard.press("Enter");
  await expect(sheet.getByText(/^Done on/)).toBeVisible();
  await asha.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(square).toBeFocused();
});

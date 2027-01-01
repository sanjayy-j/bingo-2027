import { expect, test } from "@playwright/test";
import { createGroup, joinAs, lockSampleCard, signIn } from "./helpers";

// Named to run before phase-4.spec.ts, which ends every demo game.
test("one card works in two groups, and a goal is marked only once", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const homeUrl = await createGroup(asha, "Home");
  const ben = await joinAs(browser, "Ben", asha);
  await lockSampleCard(asha);

  // Chen starts another group, and Asha brings her card along.
  const chen = await signIn(browser, "Chen");
  const workUrl = await createGroup(chen, "Work");
  await chen.evaluate(() => Object.defineProperty(navigator, "share", {
    configurable: true, value: async (data: { url: string }) => { document.title = data.url; },
  }));
  await chen.getByRole("button", { name: "Share invite link" }).click();
  await expect(chen).toHaveTitle(/\/join\//);
  await asha.goto(new URL(await chen.title()).pathname);
  await asha.getByRole("button", { name: "Join group" }).click();
  await asha.getByRole("link", { name: "Use a card you already have" }).click();
  const choice = asha.locator("li.ticket").filter({ has: asha.getByText("Home", { exact: true }) });
  await expect(choice).toContainText("0 lines, 0 of 25 goals done");
  await choice.getByRole("button", { name: "Use this card" }).click();
  await expect(asha.getByText(/^Shared by (Home and Work|Work and Home)\. What you mark here counts in all of them\.$/)).toBeVisible();

  // Marked once, from the list of cards, and both groups see it.
  await asha.goto("/groups");
  await asha.getByRole("link", { name: /(Home and Work|Work and Home)/ }).click();
  await asha.getByRole("button", { name: "Send a postcard" }).click();
  await asha.getByLabel("Photo as proof").setInputFiles("docs/screenshots/card-builder.png");
  await expect(asha.getByAltText("The photo you chose")).toBeVisible();
  await asha.getByRole("button", { name: "Mark as done" }).click();
  await expect(asha.getByText(/^Done on/)).toBeVisible();
  for (const [page, url] of [[ben, homeUrl], [chen, workUrl]] as const) {
    await page.goto(url);
    await page.getByRole("link", { name: /^Place \d+\s*Asha.*1 goal done, 1 point/ }).click();
    await page.getByRole("button", { name: "Send a postcard" }).click();
    const photo = page.getByAltText("Proof photo for “Send a postcard”");
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByText(/^Shared by/)).toHaveCount(0);
  }

  await asha.goto("/groups");
  await expect(asha.getByText("0 lines, 1 of 25 goals done").first()).toBeVisible();
  expect(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a shared draft can be split into two", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await createGroup(asha, "First draft");
  await asha.getByRole("link", { name: "Start your card" }).click();
  await asha.getByRole("button", { name: "Paste a list" }).click();
  await asha.getByLabel("Your goals").fill("Visit a castle (1)");
  await asha.getByRole("button", { name: "Add 1 goal" }).click();
  await expect(asha.getByText("Draft saved")).toBeVisible();
  await asha.goto("/groups");
  await createGroup(asha, "Second draft");
  await asha.getByRole("link", { name: "Use a card you already have" }).click();
  await asha.locator("li.ticket").filter({ hasText: "First draft" }).getByRole("button", { name: "Use this card" }).click();
  await expect(asha.getByText(/^This draft is shared by First draft and Second draft|^This draft is shared by Second draft and First draft/)).toBeVisible();
  await expect(asha.getByRole("button", { name: /Visit a castle/ })).toBeVisible();
  await asha.getByRole("button", { name: "Make a separate copy for Second draft" }).click();
  await expect(asha.getByText(/^This draft is shared by/)).toHaveCount(0);
  await expect(asha.getByRole("button", { name: /Visit a castle/ })).toBeVisible();
});

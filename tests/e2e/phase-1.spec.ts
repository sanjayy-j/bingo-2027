import { type Browser, expect, type Page, test } from "@playwright/test";
import { sampleList } from "../support/sample-goals.mjs";

async function signIn(browser: Browser, name: string, path = "/"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: `Play as ${name}` }).click();
  return page;
}

const shot = async (page: Page, name: string) => {
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `docs/screenshots/${name}.png` });
};

test("two players make a group, lock a card and approve an edit", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  await asha.getByLabel("Group name").fill("Weekend crew");
  await asha.getByRole("button", { name: "Create group" }).click();
  await expect(asha.getByRole("heading", { name: "Weekend crew" })).toBeVisible();
  const groupUrl = asha.url();

  await asha.getByRole("link", { name: "Start your card" }).click();
  await expect(asha.getByRole("button", { name: "Lock card" })).toBeDisabled();

  // Paste 24 goals, then add the last one by hand.
  await asha.getByRole("button", { name: "Paste a list" }).click();
  await asha.getByLabel("Your goals").fill(sampleList.split("\n").slice(0, 24).join("\n"));
  await asha.getByRole("button", { name: "Add 24 goals" }).click();
  await expect(asha.getByText("Add 1 more goal of difficulty 3")).toBeVisible();
  await asha.getByRole("button", { name: "Row 5, column 5: empty, difficulty 3" }).click();
  await asha.getByLabel("Goal", { exact: true }).fill("Learn to cook a full family meal");
  await asha.getByRole("button", { name: "Add goal" }).click();

  // Swap by tapping, then by dragging. Squares of another difficulty refuse.
  await asha.getByRole("button", { name: "Arrange" }).click();
  await asha.getByRole("button", { name: /^Row 1, column 1/ }).click();
  await asha.getByRole("button", { name: /^Row 5, column 5/ }).click();
  await expect(asha.getByRole("button", { name: /^Row 1, column 1: Learn to cook a full/ })).toBeVisible();
  await asha.getByRole("button", { name: /^Row 1, column 1/ }).click();
  await asha.getByRole("button", { name: /^Row 1, column 2/ }).click();
  await expect(asha.getByRole("button", { name: /^Row 1, column 2: Finish a half marathon/ })).toBeVisible();
  await asha.getByRole("button", { name: /^Row 1, column 2/ }).click();
  const from = (await asha.getByRole("button", { name: /^Row 1, column 2/ }).boundingBox())!;
  const to = (await asha.getByRole("button", { name: /^Row 2, column 5/ }).boundingBox())!;
  await asha.mouse.move(from.x + 30, from.y + 30);
  await asha.mouse.down();
  await asha.mouse.move(to.x + 30, to.y + 30, { steps: 8 });
  await asha.mouse.up();
  await expect(asha.getByRole("button", { name: /^Row 2, column 5: Finish a half marathon/ })).toBeVisible();
  await asha.getByRole("button", { name: "Done arranging" }).click();

  // The draft survives a reload, and the grid fits a narrow phone.
  await expect(asha.getByText("Draft saved")).toBeVisible();
  await asha.reload();
  await expect(asha.getByRole("button", { name: /^Row 2, column 5: Finish a half marathon/ })).toBeVisible();
  expect(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(asha, "card-builder");

  // Clearing empties the card, and pasting fills it again.
  await asha.getByRole("button", { name: "Clear card" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Clear card" }).click();
  await expect(asha.getByRole("button", { name: /empty/ })).toHaveCount(25);
  await asha.getByRole("button", { name: "Paste a list" }).click();
  await asha.getByLabel("Your goals").fill(sampleList);
  await asha.getByRole("button", { name: "Add 25 goals" }).click();
  await expect(asha.getByText("Draft saved")).toBeVisible();

  await asha.getByRole("button", { name: "Lock card" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Lock card" }).click();
  await expect(asha.getByRole("heading", { name: "Your card", exact: true })).toBeVisible();

  await shot(asha, "locked-card");

  // Ben joins with the invite link, which survives signing in.
  await asha.goto(groupUrl);
  await asha.evaluate(() => Object.defineProperty(navigator, "share", {
    value: async (data: { url: string }) => { document.title = data.url; },
  }));
  await asha.getByRole("button", { name: "Share invite link" }).click();
  await expect(asha).toHaveTitle(/\/join\//);
  const ben = await signIn(browser, "Ben", new URL(await asha.title()).pathname);
  await expect(ben.getByRole("heading", { name: "Join Weekend crew?" })).toBeVisible();
  await ben.getByRole("button", { name: "Join group" }).click();
  await expect(ben.getByText("Locked in")).toBeVisible();
  await shot(ben, "group");

  // Asha asks for an edit, and it changes only after Ben approves.
  await asha.goto(`${groupUrl}/card`);
  await asha.getByRole("button", { name: /Visit a museum/ }).click();
  await asha.getByText("Ask to change this goal").click();
  await asha.getByLabel("New goal").fill("Visit two museums");
  await asha.getByRole("button", { name: "Send for approval" }).click();
  await expect(asha.getByText("0 of 1 approved")).toBeVisible();
  await ben.reload();
  await ben.getByRole("link", { name: "1 edit needs your answer" }).click();
  await expect(ben.getByRole("heading", { name: "Edits to locked cards" })).toBeVisible();
  await shot(ben, "approve-edit");
  await ben.getByRole("button", { name: "Approve" }).click();
  await expect(ben.getByText("Approved by everyone")).toBeVisible();
  await asha.goto(`${groupUrl}/card`);
  await expect(asha.getByRole("button", { name: /Visit two museums/ })).toBeVisible();

  // Chen is not in the group, so the address shows nothing.
  const chen = await signIn(browser, "Chen");
  await expect(chen.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await chen.goto(groupUrl);
  await expect(chen.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
});

test("settings change the name and colours, and signing out works", async ({ browser }) => {
  const page = await signIn(browser, "Chen");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Name your friends see").fill("Chen L");
  await page.getByRole("button", { name: "Save name" }).click();
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByLabel("Name your friends see")).toHaveValue("Chen L");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await page.goto("/groups");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

test("anyone can read the privacy page from the home page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy", level: 1 })).toBeVisible();
});

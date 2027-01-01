import { expect, test } from "@playwright/test";
import { createGroup, joinAs, lockSampleCard, shot, signIn } from "./helpers";

const PHOTO = "docs/screenshots/card-builder.png";

test("a player counts progress and adds a photo that only the group can open", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const groupUrl = await createGroup(asha, "Proof club");
  const ben = await joinAs(browser, "Ben", asha);
  await lockSampleCard(asha);

  // Count up to the target. The goal still has to be marked as done by hand.
  await asha.getByRole("button", { name: "Read 6 novels" }).click();
  const sheet = asha.getByRole("dialog");
  await sheet.getByText("Count your progress").click();
  await sheet.getByLabel("What number are you counting to?").fill("6");
  await sheet.getByRole("button", { name: "Add counter" }).click();
  await sheet.getByLabel("So far").fill("5");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("5 of 6")).toBeVisible();
  await sheet.getByRole("button", { name: "Add 1" }).click();
  await expect(sheet.getByText("You have reached your target.")).toBeVisible();
  await expect(asha.getByRole("button", { name: /Read 6 novels\s*Progress: 6\/6/, includeHidden: true })).toBeVisible();

  // The photo is redrawn as a JPEG before it is sent.
  await sheet.getByLabel("Photo as proof").setInputFiles(PHOTO);
  await expect(sheet.getByAltText("The photo you chose")).toBeVisible();
  await sheet.getByRole("button", { name: "Mark as done" }).click();
  const photo = sheet.getByAltText("Proof photo for “Read 6 novels”");
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const address = (await photo.getAttribute("src"))!;

  // Ben can open it. Chen is not in the group, and visitors are not signed in.
  await ben.goto(groupUrl);
  await ben.getByRole("link", { name: /^Place \d+\s*Asha/ }).click();
  await ben.getByRole("button", { name: "Read 6 novels" }).click();
  await expect(ben.getByAltText("Proof photo for “Read 6 novels”")).toBeVisible();
  const opened = await ben.request.get(address);
  expect([opened.status(), (await opened.body()).subarray(0, 3).toString("hex")]).toEqual([200, "ffd8ff"]);
  const chen = await signIn(browser, "Chen");
  await expect(chen.getByRole("heading", { name: "Your groups" })).toBeVisible();
  expect((await chen.request.get(address)).status()).toBe(404);
  const visitor = await (await browser.newContext()).newPage();
  expect((await visitor.request.get(address)).status()).toBe(404);

  // A file that is not a photo is refused, and undoing deletes the real one.
  await sheet.getByText("Change the note or photo").click();
  await sheet.getByLabel("Replace the photo").setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not a photo") });
  await expect(sheet.getByText("This photo could not be opened.")).toBeVisible();
  await sheet.getByText("Not done after all?").click();
  await sheet.getByRole("button", { name: "Undo this goal" }).click();
  await expect(sheet.getByRole("button", { name: "Mark as done" })).toBeVisible();
  expect((await asha.request.get(address)).status()).toBe(404);
});

test("friends challenge a goal and the group decides", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const groupUrl = await createGroup(asha, "Fair play");
  const ben = await joinAs(browser, "Ben", asha);
  const chen = await joinAs(browser, "Chen", asha);
  await lockSampleCard(asha);
  for (const goal of ["Visit a museum", "Send a postcard"]) {
    await asha.getByRole("button", { name: goal }).click();
    await asha.getByRole("button", { name: "Mark as done" }).click();
    await expect(asha.getByText(/^Done on/)).toBeVisible();
    await asha.getByRole("button", { name: "Close" }).click();
  }

  async function challenge(goal: string, reason: string) {
    await ben.goto(groupUrl);
    await ben.getByRole("link", { name: /^Place \d+\s*Asha/ }).click();
    await ben.getByRole("button", { name: goal }).click();
    await ben.getByText("Challenge this goal").click();
    await ben.getByLabel("What do you want to ask?").fill(reason);
    await ben.getByRole("button", { name: "Send challenge" }).click();
    await expect(ben.getByText("1 to reject, 0 to accept. It stops counting at 2 to reject.")).toBeVisible();
  }

  // Chen accepts the first one, so it keeps counting.
  await challenge("Visit a museum", "Which museum was it?");
  await asha.goto(groupUrl);
  await expect(asha.getByRole("link", { name: "One of your goals has been challenged" })).toBeVisible();
  await chen.goto(groupUrl);
  await chen.getByRole("link", { name: "1 challenge needs your vote" }).click();
  await chen.getByRole("button", { name: "Accept goal" }).click();
  await expect(chen.getByText("Accepted", { exact: true })).toBeVisible();

  // Both reject the second one, so it stops counting.
  await challenge("Send a postcard", "Who was it for?");
  await chen.reload();
  await chen.getByRole("button", { name: "Reject goal" }).click();
  await expect(chen.getByText("Rejected", { exact: true })).toBeVisible();
  await asha.goto(`${groupUrl}/card`);
  await expect(asha.getByRole("status")).toHaveText("0 lines, 1 of 25 goals done");
});

test("a friend's open page updates by itself, and reactions show up", async ({ browser }) => {
  const asha = await signIn(browser, "Asha");
  const groupUrl = await createGroup(asha, "Live wires");
  const ben = await joinAs(browser, "Ben", asha);
  await lockSampleCard(asha);
  await expect(ben.getByText("locked a card")).toBeVisible({ timeout: 45_000 });

  await asha.getByRole("button", { name: "Send a postcard" }).click();
  await asha.getByLabel("Note for your friends").fill("Posted from the hills");
  await asha.getByRole("button", { name: "Mark as done" }).click();
  await expect(ben.getByText("finished “Send a postcard”")).toBeVisible({ timeout: 45_000 });
  await expect(ben.getByText("1 goal done, 1 point")).toBeVisible();

  await ben.getByRole("link", { name: "See all activity" }).click();
  await expect(ben.getByText("Posted from the hills")).toBeVisible();
  const fire = ben.getByRole("button", { name: "Fire" });
  await fire.click();
  await expect(fire).toHaveAttribute("aria-pressed", "true");
  await shot(ben, "activity");
  await asha.goto(`${groupUrl}/activity`);
  await expect(asha.getByRole("button", { name: "Fire, 1" })).toHaveAttribute("aria-pressed", "false");
  expect(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

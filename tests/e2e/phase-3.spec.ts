import { expect, test } from "@playwright/test";
import { createGroup, joinAs, lockSampleCard, signIn } from "./helpers";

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
  await ben.getByRole("link", { name: /Asha/ }).click();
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

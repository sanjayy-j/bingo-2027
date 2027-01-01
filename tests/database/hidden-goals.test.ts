import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const DEV = "00000000-0000-4000-8000-000000000004";
const EVE = "00000000-0000-4000-8000-000000000005";
const SECRET = "Visit a museum";

let db: Awaited<ReturnType<typeof createDatabase>>;
/** Home has Asha and Ben, and Work has Asha and Dev. Eve is in both. */
let home: string;
let work: string;

const makeGroup = async (owner: string, name: string, others: string[]) => {
  const id: string = await db.call(owner, "create_group", { p_name: name });
  await db.raw.query("update public.groups set lock_deadline = now() + interval '7 days', ends_at = now() + interval '1 year' where id = $1", [id]);
  const { inviteCode } = await db.call(owner, "group_overview", { p_group: id });
  for (const user of others) await db.call(user, "join_group", { p_code: inviteCode });
  return id;
};
const save = (group: string, goals: object[] = sampleGoals) => db.call(ASHA, "save_card", { p_group: group, p_goals: JSON.stringify(goals) });
const see = async (viewer: string, group: string, position = 4) =>
  (await db.call(viewer, "player_card", { p_group: group, p_player: ASHA })).goals[position];
const hide = async (groups: string[], everyone = false, position = 4, user = ASHA) =>
  db.call(user, "hide_goal", { p_goal: (await see(ASHA, home, position)).id, p_everyone: everyone, p_groups: JSON.stringify(groups) });
const complete = async (extra = {}) => db.call(ASHA, "complete_goal", { p_goal: (await see(ASHA, home)).id, p_note: "Secret note", ...extra });
const draft = (changes: Record<number, object>) => sampleGoals.map((g, i) => ({ ...g, ...changes[i] }));

beforeEach(async () => {
  db = await createDatabase();
  for (const [id, name] of [[ASHA, "Asha"], [BEN, "Ben"], [DEV, "Dev"], [EVE, "Eve"]]) await db.addUser(id, name);
  home = await makeGroup(ASHA, "Home", [BEN, EVE]);
  work = await makeGroup(DEV, "Work", [ASHA, EVE]);
});

describe("a goal hidden from one group", () => {
  beforeEach(async () => {
    await save(home);
    await db.call(ASHA, "use_card", { p_group: work, p_card: (await db.call(ASHA, "my_cards"))[0].id });
    await db.call(ASHA, "lock_card", { p_group: home });
  });

  it("is never readable there, on any page, and stays readable elsewhere", async () => {
    await hide([work]);
    const p_goal = (await see(ASHA, home)).id;
    const photo = `${home}/${p_goal}/${randomUUID()}.jpg`;
    await db.as(ASHA, "insert into storage.objects (bucket_id, name) values ('proofs', $1)", [photo]);
    await complete({ p_photo: photo });
    await db.call(DEV, "challenge_goal", { p_goal, p_reason: "What was it?", p_group: work });
    await db.call(ASHA, "request_goal_edit", { p_goal: (await see(ASHA, home, 9)).id, p_text: "Something else", p_target: null });

    const everything = async (viewer: string, p_group: string) => JSON.stringify([
      await db.call(viewer, "player_card", { p_group, p_player: ASHA }),
      ...await Promise.all(["group_activity", "group_challenges", "group_requests", "leaderboard", "group_overview"].map((f) => db.call(viewer, f, { p_group }))),
      await db.as(viewer, "select name from storage.objects"),
      await db.as(viewer, "select * from public.goals"),
    ]);
    const dev = await everything(DEV, work);
    for (const secret of [SECRET, "Secret note", photo]) expect(dev).not.toContain(secret);
    const ben = await everything(BEN, home);
    for (const shown of [SECRET, "Secret note", photo]) expect(ben).toContain(shown);
    // It still counts, and the other group is not mentioned.
    expect(await see(DEV, work)).toMatchObject({ isPrivate: true, difficulty: 1, completedAt: expect.any(String), hiddenFrom: [] });
    expect(await see(BEN, home)).toMatchObject({ isPrivate: false, hiddenFrom: [] });
    expect(await see(ASHA, home)).toMatchObject({ isPrivate: false, hiddenFrom: [work], text: SECRET });

    for (const id of [home, work]) await db.raw.query("update public.groups set lock_deadline = now() - interval '1 day', ends_at = now() - interval '1 second' where id = $1", [id]);
    expect(JSON.stringify(await db.call(DEV, "group_results", { p_group: work }))).not.toContain(SECRET);
    expect(JSON.stringify(await db.call(BEN, "group_results", { p_group: home }))).toContain(SECRET);
  });

  it("follows the group, for someone who is in both", async () => {
    await hide([work]);
    expect((await see(EVE, work)).text).toBeNull();
    expect((await see(EVE, home)).text).toBe(SECRET);
  });

  it("can be hidden from everyone and shown again", async () => {
    await hide([], true);
    expect([(await see(BEN, home)).text, (await see(DEV, work)).text]).toEqual([null, null]);
    await hide([home]);
    expect([(await see(BEN, home)).text, (await see(DEV, work)).text]).toEqual([null, SECRET]);
    await hide([]);
    expect([(await see(BEN, home)).text, (await see(DEV, work)).text]).toEqual([SECRET, SECRET]);
  });

  it("is limited to two in each group, counting the ones hidden from everyone", async () => {
    await hide([work], false, 0);
    await hide([], true, 1);
    await expect(hide([work], false, 2)).rejects.toThrow("up to 2 goals from Work");
    expect((await see(DEV, work, 2)).text).not.toBeNull();
    await hide([home], false, 2);
    await expect(hide([], true, 3)).rejects.toThrow("up to 2 goals");
  });

  it("cannot be hidden while a group is deciding about it", async () => {
    await complete();
    await db.call(BEN, "challenge_goal", { p_goal: (await see(ASHA, home)).id, p_reason: "Really?", p_group: home });
    await expect(hide([home])).rejects.toThrow("still deciding");
    await db.call(ASHA, "request_goal_edit", { p_goal: (await see(ASHA, home, 9)).id, p_text: "Something else", p_target: null });
    await expect(hide([home], false, 9)).rejects.toThrow("still deciding");
  });

  it("is only for the owner, their own groups and a running game", async () => {
    await expect(hide([work], false, 4, BEN)).rejects.toThrow("your own card");
    await expect(hide([await makeGroup(ASHA, "Other", [])])).rejects.toThrow("groups that use this card");
    await expect(db.as(DEV, "select * from public.hidden_goals")).rejects.toThrow("permission denied");
    await db.raw.query("update public.groups set lock_deadline = now() - interval '1 day', ends_at = now() - interval '1 second' where id = $1", [work]);
    await expect(hide([work])).rejects.toThrow("game has ended");
  });

  it("updates friends' open pages", async () => {
    const version = (user: string, p_group: string) => db.call(user, "group_version", { p_group });
    const before = [await version(DEV, work), await version(BEN, home)];
    await hide([work]);
    expect(await version(DEV, work)).not.toBe(before[0]);
    expect(await version(BEN, home)).toBe(before[1]);
  });
});

describe("hiding on a draft", () => {
  it("is saved with the draft, and follows it into a separate copy", async () => {
    await save(home);
    await db.call(ASHA, "use_card", { p_group: work, p_card: (await db.call(ASHA, "my_cards"))[0].id });
    await save(home, draft({ 4: { hiddenFrom: [work] }, 5: { isPrivate: true, hiddenFrom: [work] } }));
    const mine = async (p_group: string) => (await db.call(ASHA, "my_card", { p_group })).goals;
    expect((await mine(home))[4].hiddenFrom).toEqual([work]);
    expect((await mine(home))[5]).toMatchObject({ isPrivate: true, hiddenFrom: [] });
    expect((await db.call(ASHA, "my_cards"))[0].hiddenFromSome).toBe(1);
    await expect(save(home, draft({ 1: { hiddenFrom: [work] }, 2: { hiddenFrom: [work] }, 3: { hiddenFrom: [work] } }))).rejects.toThrow("up to 2 goals from Work");
    await db.call(ASHA, "separate_card", { p_group: work });
    expect((await mine(work))[4].hiddenFrom).toEqual([work]);
    expect((await mine(home))[4].hiddenFrom).toEqual([]);
  });

  it("ignores groups that do not use the card", async () => {
    await save(home, draft({ 4: { hiddenFrom: [work, "nonsense"] } }));
    expect((await db.call(ASHA, "my_card", { p_group: home })).goals[4].hiddenFrom).toEqual([]);
  });
});

it("keeps private goals private when an older database is upgraded", async () => {
  db = await createDatabase({ before: "20270101001200" });
  for (const [id, name] of [[ASHA, "Asha"], [BEN, "Ben"]]) await db.addUser(id, name);
  home = await makeGroup(ASHA, "Home", [BEN]);
  await save(home, draft({ 4: { isPrivate: true } }));
  await db.call(ASHA, "lock_card", { p_group: home });
  await db.upgrade();
  expect(await see(BEN, home)).toMatchObject({ text: null, isPrivate: true });
  expect((await see(BEN, home, 3)).text).toBe("Bake a loaf of bread");
  await hide([]);
  expect((await see(BEN, home)).text).toBe(SECRET);
});

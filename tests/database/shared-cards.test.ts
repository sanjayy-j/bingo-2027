import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const CHEN = "00000000-0000-4000-8000-000000000003";
const DEV = "00000000-0000-4000-8000-000000000004";

let db: Awaited<ReturnType<typeof createDatabase>>;
/** Home has Asha, Ben and Chen. Work has Asha and Dev. */
let home: string;
let work: string;

const makeGroup = async (owner: string, name: string, others: string[]) => {
  const id: string = await db.call(owner, "create_group", { p_name: name });
  await db.raw.query(
    "update public.groups set lock_deadline = now() + interval '7 days', ends_at = now() + interval '1 year' where id = $1", [id],
  );
  const { inviteCode } = await db.call(owner, "group_overview", { p_group: id });
  for (const user of others) await db.call(user, "join_group", { p_code: inviteCode });
  return id;
};
const save = (user: string, group: string, goals: object[] = sampleGoals) =>
  db.call(user, "save_card", { p_group: group, p_goals: JSON.stringify(goals) });
const lock = (user: string, group: string) => db.call(user, "lock_card", { p_group: group });
const mine = (user = ASHA) => db.call(user, "my_cards");
const share = async (to: string, user = ASHA, card?: string) =>
  db.call(user, "use_card", { p_group: to, p_card: card ?? (await mine(user))[0].id });
const see = (viewer: string, group: string, player = ASHA) =>
  db.call(viewer, "player_card", { p_group: group, p_player: player });
const goal = async (position: number): Promise<string> => (await see(ASHA, home)).goals[position].id;
const complete = async (position: number) => db.call(ASHA, "complete_goal", { p_goal: await goal(position) });
const scoreOf = async (viewer: string, group: string) =>
  (await db.call(viewer, "leaderboard", { p_group: group })).find((p: { id: string }) => p.id === ASHA);

beforeEach(async () => {
  db = await createDatabase();
  for (const [id, name] of [[ASHA, "Asha"], [BEN, "Ben"], [CHEN, "Chen"], [DEV, "Dev"]]) await db.addUser(id, name);
  home = await makeGroup(ASHA, "Home", [BEN, CHEN]);
  work = await makeGroup(DEV, "Work", [ASHA]);
});

describe("a card shared by two groups", () => {
  beforeEach(async () => {
    await save(ASHA, home);
    await lock(ASHA, home);
    await share(work);
  });

  it("is one card, and a goal finished once counts in both", async () => {
    expect(await mine()).toMatchObject([{ status: "locked", isOver: false }]);
    expect((await mine())[0].groups.map((g: { name: string }) => g.name).sort()).toEqual(["Home", "Work"]);
    for (const position of [0, 1, 2, 3, 4]) await complete(position);
    for (const [viewer, group] of [[BEN, home], [DEV, work]]) {
      expect(await scoreOf(viewer, group)).toMatchObject({ place: 1, lines: 1, goalsDone: 5 });
      expect((await db.call(viewer, "group_activity", { p_group: group }))[0]).toMatchObject({ kind: "line", playerName: "Asha" });
    }
    expect((await mine())[0]).toMatchObject({ lines: 1, goalsDone: 5 });
    await db.call(ASHA, "undo_goal", { p_goal: await goal(0) });
    expect(await scoreOf(DEV, work)).toMatchObject({ lines: 0, goalsDone: 4 });
  });

  it("does not open one group to the other", async () => {
    await expect(see(DEV, home)).rejects.toThrow("not in it");
    await expect(see(BEN, work)).rejects.toThrow("not in it");
    expect((await see(DEV, work)).groups).toEqual([]);
    expect((await see(ASHA, work)).groups).toHaveLength(2);
    expect(await db.as(DEV, "select user_id from public.cards")).toEqual([{ user_id: ASHA }]);
  });

  it("needs every player in both groups to approve an edit", async () => {
    await db.call(ASHA, "request_goal_edit", { p_goal: await goal(4), p_text: "Visit two museums", p_target: null });
    for (const [voter, group] of [[BEN, home], [CHEN, home], [DEV, work]]) {
      const [request] = await db.call(voter, "group_requests", { p_group: group });
      expect(request).toMatchObject({ status: "pending", needed: 3 });
      await db.call(voter, "vote_on_edit", { p_request: request.id, p_approve: true });
    }
    expect((await see(DEV, work)).goals[4].text).toBe("Visit two museums");
  });

  it("is challenged by one group at a time, and a rejection counts everywhere", async () => {
    await complete(4);
    const raise = async (user: string, p_group: string) =>
      db.call(user, "challenge_goal", { p_goal: await goal(4), p_reason: "Really?", p_group });
    const list = (user: string, p_group: string) => db.call(user, "group_challenges", { p_group });
    await raise(BEN, home);
    // Work neither sees nor votes on it, but the owner does see it from there.
    expect(await list(DEV, work)).toEqual([]);
    expect((await see(DEV, work)).goals[4].challenge).toBeNull();
    expect((await see(ASHA, work)).goals[4]).toMatchObject({ challenge: "open", challengeGroupId: home });
    const [{ id, voters }] = await list(CHEN, home);
    expect(voters).toBe(2);
    await expect(db.call(DEV, "vote_on_challenge", { p_challenge: id, p_accept: true })).rejects.toThrow("not in its group");
    await db.call(CHEN, "vote_on_challenge", { p_challenge: id, p_accept: false });
    expect(await scoreOf(DEV, work)).toMatchObject({ goalsDone: 0 });
  });

  it("can be accepted by one group and still challenged by another", async () => {
    await complete(4);
    const p_goal = await goal(4);
    await db.call(BEN, "challenge_goal", { p_goal, p_reason: "Really?", p_group: home });
    const [{ id }] = await db.call(CHEN, "group_challenges", { p_group: home });
    await db.call(CHEN, "vote_on_challenge", { p_challenge: id, p_accept: true });
    await expect(db.call(CHEN, "challenge_goal", { p_goal, p_reason: "Again", p_group: home })).rejects.toThrow("already accepted");
    await expect(db.call(DEV, "challenge_goal", { p_goal, p_reason: "Sneaky", p_group: home })).rejects.toThrow("not in its group");
    // Dev is the only other player in Work, so one vote is a majority there.
    await db.call(DEV, "challenge_goal", { p_goal, p_reason: "Not for me", p_group: work });
    expect(await scoreOf(BEN, home)).toMatchObject({ goalsDone: 0 });
  });

  it("shows a photo in both groups, whichever one it was added from", async () => {
    const p_goal = await goal(4);
    const photo = `${work}/${p_goal}/${randomUUID()}.jpg`;
    await db.as(ASHA, "insert into storage.objects (bucket_id, name) values ('proofs', $1)", [photo]);
    await db.call(ASHA, "complete_goal", { p_goal, p_photo: photo });
    for (const viewer of [BEN, DEV])
      expect(await db.as(viewer, "select name from storage.objects")).toEqual([{ name: photo }]);
    expect((await db.call(ASHA, "proof_folders", { p_goal })).sort()).toEqual([`${home}/${p_goal}`, `${work}/${p_goal}`].sort());
    expect(await db.call(BEN, "proof_folders", { p_goal })).toEqual([]);
  });

  it("counts reactions separately in each group", async () => {
    await complete(4);
    const [{ cardId }] = await db.call(BEN, "group_activity", { p_group: home });
    await db.call(BEN, "react", { p_card: cardId, p_kind: "goal", p_slot: 4, p_emoji: "🎉" });
    expect((await db.call(CHEN, "group_activity", { p_group: home }))[0].reactions).toHaveLength(1);
    expect((await db.call(DEV, "group_activity", { p_group: work }))[0].reactions).toEqual([]);
  });

  it("cannot be swapped out or split once locked", async () => {
    await expect(db.call(ASHA, "separate_card", { p_group: work })).rejects.toThrow("is locked");
    const third = await makeGroup(ASHA, "Third", []);
    await save(ASHA, third);
    const draft = (await mine()).find((c: { status: string }) => c.status === "draft").id;
    await expect(share(work, ASHA, draft)).rejects.toThrow("cannot be replaced");
  });

  it("stops changing when either game ends", async () => {
    await complete(4);
    await db.raw.query("update public.groups set lock_deadline = now() - interval '1 day', ends_at = now() - interval '1 second' where id = $1", [work]);
    await expect(complete(0)).rejects.toThrow("game has ended");
    expect((await see(ASHA, home)).isOver).toBe(true);
    expect((await mine())[0].isOver).toBe(true);
    const next = await makeGroup(ASHA, "Next year", []);
    await expect(share(next)).rejects.toThrow("game has ended");
  });
});

describe("choosing a card for a group", () => {
  it("replaces an unlocked draft, and keeps drafts in step", async () => {
    await save(ASHA, home);
    await save(ASHA, work, sampleGoals.slice(0, 3));
    const homeCard = (await mine()).find((c: { goals: number }) => c.goals === 25).id;
    await share(work, ASHA, homeCard);
    expect(await mine()).toHaveLength(1);
    expect((await db.raw.query("select count(*)::int as n from public.cards")).rows).toEqual([{ n: 1 }]);
    await save(ASHA, work, sampleGoals.slice(0, 10));
    expect((await db.call(ASHA, "my_card", { p_group: home })).goals).toHaveLength(10);
  });

  it("can split a shared draft into two copies", async () => {
    await save(ASHA, home);
    await share(work);
    await db.call(ASHA, "separate_card", { p_group: work });
    await save(ASHA, work, []);
    expect((await db.call(ASHA, "my_card", { p_group: home })).goals).toHaveLength(25);
    await expect(db.call(ASHA, "separate_card", { p_group: work })).rejects.toThrow("not shared");
  });

  it("locks a shared draft everywhere, unless one group's deadline has passed", async () => {
    await save(ASHA, home);
    await share(work);
    await db.raw.query("update public.groups set lock_deadline = now() - interval '1 minute' where id = $1", [work]);
    await expect(lock(ASHA, home)).rejects.toThrow("deadline has passed in Work");
    await db.raw.query("update public.groups set lock_deadline = now() + interval '1 day' where id = $1", [work]);
    await lock(ASHA, home);
    expect(await scoreOf(DEV, work)).toMatchObject({ cardStatus: "locked" });
  });

  it("accepts a locked card after the deadline only if it was locked in time", async () => {
    await save(ASHA, home);
    await lock(ASHA, home);
    await db.raw.query("update public.groups set lock_deadline = now() - interval '1 minute' where id = $1", [work]);
    await expect(share(work)).rejects.toThrow("locked after this group's deadline");
    await db.raw.query("update public.cards set locked_at = now() - interval '1 hour'");
    await share(work);
    expect(await scoreOf(DEV, work)).toMatchObject({ cardStatus: "locked" });
  });

  it("refuses someone else's card, and groups you are not in", async () => {
    await save(BEN, home);
    const [{ id }] = await mine(BEN);
    await expect(share(work, ASHA, id)).rejects.toThrow("your own card");
    await expect(share(work, BEN, id)).rejects.toThrow("not in it");
    await expect(db.as(ASHA, "update public.group_members set card_id = null")).rejects.toThrow("permission denied");
  });
});

it("keeps every card, goal, vote and challenge when an older database is upgraded", async () => {
  db = await createDatabase({ before: "20270101001100" });
  for (const [id, name] of [[ASHA, "Asha"], [BEN, "Ben"], [CHEN, "Chen"]]) await db.addUser(id, name);
  home = await makeGroup(ASHA, "Home", [BEN, CHEN]);
  await save(ASHA, home);
  await lock(ASHA, home);
  await save(BEN, home, sampleGoals.slice(0, 7));
  for (const position of [0, 1, 2, 3, 4]) await complete(position);
  await db.call(BEN, "challenge_goal", { p_goal: await goal(4), p_reason: "Really?" });
  await db.call(ASHA, "request_goal_edit", { p_goal: await goal(9), p_text: "New words", p_target: null });
  const snapshot = async () => {
    const all: Record<string, unknown> = {};
    for (const user of [ASHA, BEN, CHEN])
      for (const fn of ["leaderboard", "group_requests", "group_challenges", "group_activity", "group_overview"])
        all[`${user} ${fn}`] = await db.call(user, fn, { p_group: home });
    all.goals = (await see(CHEN, home)).goals.map(({ id, text, completedAt, challenge }: Record<string, unknown>) => ({ id, text, completedAt, challenge }));
    all.draft = (await db.call(BEN, "my_card", { p_group: home })).goals;
    all.chen = (await db.call(CHEN, "my_card", { p_group: home })).status;
    return all;
  };
  const before = await snapshot();
  await db.upgrade();
  // Later versions may add details, but nothing that was there may change.
  expect(await snapshot()).toMatchObject(before);
  // The game carries on, and the live site's older call still works.
  await db.call(CHEN, "vote_on_challenge", { p_challenge: (await db.call(CHEN, "group_challenges", { p_group: home }))[0].id, p_accept: true });
  await db.call(BEN, "challenge_goal", { p_goal: await goal(0), p_reason: "And this?" });
  expect(await db.call(ASHA, "group_challenges", { p_group: home })).toHaveLength(2);
});

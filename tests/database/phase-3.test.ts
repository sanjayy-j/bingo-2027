import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const CHEN = "00000000-0000-4000-8000-000000000003";
const OUTSIDER = "00000000-0000-4000-8000-000000000009";

let db: Awaited<ReturnType<typeof createDatabase>>;
let group: string;

const cardOf = (viewer: string, player: string = viewer) =>
  db.call(viewer, "player_card", { p_group: group, p_player: player });
const goalAt = async (player: string, position: number) => (await cardOf(player)).goals[position];
const idAt = async (player: string, position: number): Promise<string> => (await goalAt(player, position)).id;
const complete = async (player: string, position: number, p_note: string | null = null, p_photo: string | null = null) =>
  db.call(player, "complete_goal", { p_goal: await idAt(player, position), p_note, p_photo });
const undo = async (player: string, position: number) =>
  db.call(player, "undo_goal", { p_goal: await idAt(player, position) });
const endGame = () =>
  db.raw.query("update public.groups set lock_deadline = now() - interval '2 days', ends_at = now() - interval '1 second'");

async function saveAndLock(player: string) {
  await db.call(player, "save_card", { p_group: group, p_goals: JSON.stringify(sampleGoals) });
  await db.call(player, "lock_card", { p_group: group });
}

beforeEach(async () => {
  db = await createDatabase();
  for (const [id, name] of [[ASHA, "Asha"], [BEN, "Ben"], [CHEN, "Chen"], [OUTSIDER, "Outsider"]])
    await db.addUser(id, name);
  group = await db.call(ASHA, "create_group", { p_name: "Friends" });
  await db.raw.query(
    "update public.groups set lock_deadline = now() + interval '7 days', ends_at = now() + interval '1 year'",
  );
  const { inviteCode } = await db.call(ASHA, "group_overview", { p_group: group });
  await db.call(BEN, "join_group", { p_code: inviteCode });
  await db.call(CHEN, "join_group", { p_code: inviteCode });
  await saveAndLock(ASHA);
});

describe("progress", () => {
  const progress = async (player: string, position: number, p_progress: number | null) =>
    db.call(player, "set_progress", { p_goal: await idAt(ASHA, position), p_progress });
  const counter = async (player: string, position: number, p_target: number) =>
    db.call(player, "add_counter", { p_goal: await idAt(ASHA, position), p_target });

  it("counts towards a target without finishing the goal", async () => {
    await counter(ASHA, 14, 6);
    await progress(ASHA, 14, 6);
    expect(await goalAt(ASHA, 14)).toMatchObject({ target: 6, progress: 6, completedAt: null });
    expect((await cardOf(BEN, ASHA)).goals[14]).toMatchObject({ target: 6, progress: 6 });
  });

  it("needs a counter, which cannot be changed without an edit", async () => {
    await expect(progress(ASHA, 14, 1)).rejects.toThrow("Add a counter");
    await counter(ASHA, 14, 6);
    await expect(counter(ASHA, 14, 3)).rejects.toThrow("already has a counter");
  });

  it("refuses numbers that make no sense", async () => {
    await expect(counter(ASHA, 14, 0)).rejects.toThrow("between 1 and");
    await counter(ASHA, 14, 6);
    for (const bad of [-1, 1_000_001, null]) await expect(progress(ASHA, 14, bad)).rejects.toThrow("between 0 and");
  });

  it("is only for the owner, and stops once the goal is done or the game ends", async () => {
    await expect(counter(BEN, 14, 6)).rejects.toThrow("your own card");
    await counter(ASHA, 14, 6);
    await expect(progress(BEN, 14, 1)).rejects.toThrow("your own card");
    await complete(ASHA, 14);
    await expect(progress(ASHA, 14, 1)).rejects.toThrow("already done");
    await undo(ASHA, 14);
    await endGame();
    await expect(progress(ASHA, 14, 1)).rejects.toThrow("game has ended");
  });

  it("stays hidden on a private goal", async () => {
    await counter(ASHA, 14, 6);
    await progress(ASHA, 14, 4);
    await db.raw.query("update public.goals set is_private = true where position = 14");
    expect((await cardOf(BEN, ASHA)).goals[14]).toMatchObject({ target: null, progress: 0 });
  });
});

describe("proof photos", () => {
  const pathFor = async (position: number, owner = ASHA) => `${group}/${await idAt(owner, position)}/${randomUUID()}.jpg`;
  const upload = (player: string | null, name: string) =>
    db.as(player as string, "insert into storage.objects (bucket_id, name) values ('proofs', $1)", [name]);
  const sees = async (player: string, name: string) =>
    (await db.as(player, "select 1 from storage.objects where name = $1", [name])).length === 1;
  const remove = async (player: string, name: string) =>
    (await db.as(player, "delete from storage.objects where name = $1 returning 1", [name])).length === 1;

  it("are kept in private storage that accepts small JPEGs only", async () => {
    const { rows } = await db.raw.query("select public, file_size_limit::int as size, allowed_mime_types as types from storage.buckets");
    expect(rows).toEqual([{ public: false, size: 4194304, types: ["image/jpeg"] }]);
  });

  it("can be seen by the group once the goal is done, but not by outsiders", async () => {
    const photo = await pathFor(4);
    await upload(ASHA, photo);
    expect(await sees(ASHA, photo)).toBe(true);
    expect(await sees(BEN, photo)).toBe(false);
    await complete(ASHA, 4, null, photo);
    expect((await cardOf(BEN, ASHA)).goals[4].photo).toBe(photo);
    expect(await sees(BEN, photo)).toBe(true);
    expect(await sees(OUTSIDER, photo)).toBe(false);
  });

  it("of a private goal stay hidden from friends", async () => {
    const photo = await pathFor(4);
    await upload(ASHA, photo);
    await complete(ASHA, 4, null, photo);
    await db.raw.query("update public.goals set is_private = true where position = 4");
    expect((await cardOf(BEN, ASHA)).goals[4].photo).toBeNull();
    expect(await sees(BEN, photo)).toBe(false);
    expect(await sees(ASHA, photo)).toBe(true);
  });

  it("can only be added to your own goals, at a proper address", async () => {
    const photo = await pathFor(4);
    for (const player of [BEN, OUTSIDER, null]) await expect(upload(player, photo)).rejects.toThrow();
    for (const bad of [`${group}/x.jpg`, photo.replace(".jpg", ".svg"), `${randomUUID()}/${photo.slice(37)}`, `../${photo}`])
      await expect(upload(ASHA, bad)).rejects.toThrow("row-level security");
    await endGame();
    await expect(upload(ASHA, photo)).rejects.toThrow("row-level security");
  });

  it("must exist and belong to the goal they prove", async () => {
    const other = await pathFor(5);
    await upload(ASHA, other);
    await expect(complete(ASHA, 4, null, other)).rejects.toThrow("did not upload");
    await expect(complete(ASHA, 4, null, await pathFor(4))).rejects.toThrow("did not upload");
    expect((await goalAt(ASHA, 4)).completedAt).toBeNull();
  });

  it("can be replaced, and only unused ones can be deleted", async () => {
    const [first, second] = [await pathFor(4), await pathFor(4)];
    await upload(ASHA, first);
    await complete(ASHA, 4, "Old note", first);
    expect(await remove(ASHA, first)).toBe(false);
    await upload(ASHA, second);
    const done = (await goalAt(ASHA, 4)).completedAt;
    await db.call(ASHA, "update_proof", { p_goal: await idAt(ASHA, 4), p_note: "New note", p_photo: second });
    expect(await goalAt(ASHA, 4)).toMatchObject({ note: "New note", photo: second, completedAt: done });
    expect(await remove(BEN, first)).toBe(false);
    expect(await remove(ASHA, first)).toBe(true);
    // Changing only the note keeps the photo, and undoing lets go of it.
    await db.call(ASHA, "update_proof", { p_goal: await idAt(ASHA, 4), p_note: "", p_photo: null });
    expect(await goalAt(ASHA, 4)).toMatchObject({ note: null, photo: second });
    await undo(ASHA, 4);
    expect((await goalAt(ASHA, 4)).photo).toBeNull();
    expect(await remove(ASHA, second)).toBe(true);
  });

  it("cannot be changed by a friend or before the goal is done", async () => {
    const p_goal = await idAt(ASHA, 4);
    await expect(db.call(ASHA, "update_proof", { p_goal, p_note: "Hi" })).rejects.toThrow("as done first");
    await complete(ASHA, 4);
    await expect(db.call(BEN, "update_proof", { p_goal, p_note: "Hi" })).rejects.toThrow("your own card");
  });
});

describe("challenges", () => {
  const challenge = async (player: string, position = 4, p_reason = "Where is the photo?") =>
    db.call(player, "challenge_goal", { p_goal: await idAt(ASHA, position), p_reason });
  const list = (player: string) => db.call(player, "group_challenges", { p_group: group });
  const vote = async (player: string, p_accept: boolean) =>
    db.call(player, "vote_on_challenge", { p_challenge: (await list(player))[0].id, p_accept });
  const isDone = async () => (await goalAt(ASHA, 4)).completedAt !== null;

  beforeEach(async () => {
    await complete(ASHA, 4, "Went on Sunday");
  });

  it("leave the goal counting until more than half of the others reject it", async () => {
    await challenge(BEN);
    expect(await list(ASHA)).toMatchObject([{ status: "open", rejects: 1, accepts: 0, voters: 2, isMyGoal: true, challengerName: "Ben" }]);
    expect(await isDone()).toBe(true);
    await vote(CHEN, false);
    expect(await isDone()).toBe(false);
    expect(await list(BEN)).toMatchObject([{ status: "rejected", rejects: 2, note: null }]);
  });

  it("end when a majority is no longer possible, and cannot be repeated", async () => {
    await challenge(BEN);
    await vote(CHEN, true);
    expect(await list(ASHA)).toMatchObject([{ status: "accepted", note: "Went on Sunday" }]);
    expect(await goalAt(ASHA, 4)).toMatchObject({ challenge: "accepted", note: "Went on Sunday" });
    await expect(challenge(CHEN)).rejects.toThrow("already accepted");
    await expect(vote(CHEN, false)).rejects.toThrow("already been settled");
  });

  it("need two of three others to reject in a group of four", async () => {
    const { inviteCode } = await db.call(ASHA, "group_overview", { p_group: group });
    await db.call(OUTSIDER, "join_group", { p_code: inviteCode });
    await challenge(BEN);
    await vote(CHEN, true);
    expect((await list(ASHA))[0].status).toBe("open");
    await vote(OUTSIDER, false);
    expect(await isDone()).toBe(false);
  });

  it("let a voter change their mind, and the challenger withdraw", async () => {
    await challenge(BEN);
    const [{ id }] = await list(BEN);
    await expect(db.call(CHEN, "withdraw_challenge", { p_challenge: id })).rejects.toThrow("Only the person");
    await db.call(BEN, "withdraw_challenge", { p_challenge: id });
    expect(await list(BEN)).toEqual([]);
    await challenge(BEN);
    await vote(BEN, true);
    expect((await list(BEN))[0].status).toBe("accepted");
  });

  it("go away when the owner undoes the goal, and a later completion starts fresh", async () => {
    await challenge(BEN);
    await undo(ASHA, 4);
    expect(await list(BEN)).toEqual([]);
    await complete(ASHA, 4);
    expect((await goalAt(ASHA, 4)).challenge).toBeNull();
    await challenge(BEN);
    await vote(CHEN, false);
    await complete(ASHA, 4, "Here is proof");
    expect(await list(BEN)).toMatchObject([{ status: "rejected", note: null }]);
    await challenge(CHEN);
  });

  it("refuse the owner, outsiders, unfinished goals, empty reasons and repeats", async () => {
    await expect(challenge(ASHA)).rejects.toThrow("your own goal");
    await expect(challenge(OUTSIDER)).rejects.toThrow("not in its group");
    await expect(challenge(BEN, 5)).rejects.toThrow("not marked as done");
    await expect(challenge(BEN, 4, " \n ")).rejects.toThrow("Write a reason");
    await challenge(BEN);
    await expect(challenge(CHEN)).rejects.toThrow("already been challenged");
    await expect(vote(ASHA, true)).rejects.toThrow("your own goal");
    const [{ id }] = await list(BEN);
    await expect(db.call(OUTSIDER, "vote_on_challenge", { p_challenge: id, p_accept: false })).rejects.toThrow("not in its group");
    await expect(list(OUTSIDER)).rejects.toThrow("not in it");
    await expect(db.as(BEN, "select * from public.challenges")).rejects.toThrow("permission denied");
    await endGame();
    await expect(vote(CHEN, false)).rejects.toThrow("game has ended");
  });

  it("do not show the words of a private goal", async () => {
    await db.raw.query("update public.goals set is_private = true where position = 4");
    await challenge(BEN);
    expect(await list(BEN)).toMatchObject([{ isPrivate: true, text: null, note: null, photo: null }]);
    expect(await list(ASHA)).toMatchObject([{ text: "Visit a museum", note: "Went on Sunday" }]);
  });
});

describe("activity", () => {
  const feed = (viewer = BEN, p_limit = 50) => db.call(viewer, "group_activity", { p_group: group, p_limit });
  const react = async (player: string, kind: string, slot: number, emoji = "🎉") => {
    const { cardId } = (await feed(ASHA))[0];
    return db.call(player, "react", { p_card: cardId, p_kind: kind, p_slot: slot, p_emoji: emoji });
  };
  const kinds = async () => (await feed()).map((e: { kind: string; slot: number }) => `${e.kind} ${e.slot}`);

  it("lists goals, lines and locked cards, newest first", async () => {
    for (const position of [0, 1, 2, 3, 4]) await complete(ASHA, position);
    expect(await kinds()).toEqual(["line 0", "goal 4", "goal 3", "goal 2", "goal 1", "goal 0", "card 0"]);
    expect(await feed(BEN, 2)).toHaveLength(2);
    await undo(ASHA, 2);
    expect(await kinds()).toEqual(["goal 4", "goal 3", "goal 1", "goal 0", "card 0"]);
  });

  it("hides the words of private goals from friends", async () => {
    await db.raw.query("update public.goals set is_private = true where position = 4");
    await complete(ASHA, 4, "A secret");
    expect((await feed(BEN))[0]).toMatchObject({ kind: "goal", isPrivate: true, text: null, note: null, photo: null });
    expect((await feed(ASHA))[0]).toMatchObject({ text: "Visit a museum", note: "A secret" });
  });

  it("adds a reaction and takes it back", async () => {
    await complete(ASHA, 4);
    await react(BEN, "goal", 4);
    await react(CHEN, "goal", 4);
    await react(CHEN, "goal", 4, "🔥");
    expect((await feed(BEN))[0].reactions).toEqual(
      expect.arrayContaining([{ emoji: "🎉", count: 2, mine: true }, { emoji: "🔥", count: 1, mine: false }]),
    );
    await react(BEN, "goal", 4);
    expect((await feed(BEN))[0].reactions).toContainEqual({ emoji: "🎉", count: 1, mine: false });
  });

  it("forgets reactions when the goal is undone", async () => {
    for (const position of [0, 1, 2, 3, 4]) await complete(ASHA, position);
    await react(BEN, "line", 0);
    await react(BEN, "goal", 4);
    await react(BEN, "goal", 0);
    await undo(ASHA, 4);
    await complete(ASHA, 4);
    const events = await feed();
    expect(events.slice(0, 2).map((e: { reactions: object[] }) => e.reactions)).toEqual([[], []]);
    expect(events.at(-2).reactions).toHaveLength(1);
  });

  it("refuses other emoji, missing events and outsiders", async () => {
    await complete(ASHA, 4);
    await expect(react(BEN, "goal", 4, "💩")).rejects.toThrow("five reactions");
    await expect(react(BEN, "goal", 5)).rejects.toThrow("no longer counts");
    await expect(react(BEN, "card", 0)).rejects.toThrow("no longer counts");
    await expect(react(OUTSIDER, "goal", 4)).rejects.toThrow("not in its group");
    for (const fn of ["group_activity", "group_version"])
      await expect(db.call(OUTSIDER, fn, { p_group: group })).rejects.toThrow("not in it");
    await expect(db.as(BEN, "select * from public.reactions")).rejects.toThrow("permission denied");
  });

  it("changes the version for everything friends can see, and for nothing else", async () => {
    let last = await db.call(BEN, "group_version", { p_group: group });
    const changed = async () => {
      const now = await db.call(BEN, "group_version", { p_group: group });
      const different = now !== last;
      last = now;
      return different;
    };
    expect(await changed()).toBe(false);
    await complete(ASHA, 4);
    expect(await changed()).toBe(true);
    await react(CHEN, "goal", 4);
    expect(await changed()).toBe(true);
    await db.call(BEN, "challenge_goal", { p_goal: await idAt(ASHA, 4), p_reason: "Really?" });
    expect(await changed()).toBe(true);
    await db.call(ASHA, "add_counter", { p_goal: await idAt(ASHA, 14), p_target: 6 });
    expect(await changed()).toBe(true);
    await db.call(ASHA, "request_goal_edit", { p_goal: await idAt(ASHA, 5), p_text: "New words", p_target: null });
    expect(await changed()).toBe(true);
    await db.call(CHEN, "set_display_name", { p_name: "Chen L" });
    expect(await changed()).toBe(true);
    // A private goal's progress is not a friend's business.
    await db.raw.query("update public.goals set is_private = true where position = 14");
    await changed();
    await db.call(ASHA, "set_progress", { p_goal: await idAt(ASHA, 14), p_progress: 2 });
    expect(await changed()).toBe(false);
  });
});

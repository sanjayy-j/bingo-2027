import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const CHEN = "00000000-0000-4000-8000-000000000003";
const OUTSIDER = "00000000-0000-4000-8000-000000000009";

type Goal = { id: string; position: number; text: string | null; note: string | null; completedAt: string | null };
type Line = { squares: number[]; done: number };

let db: Awaited<ReturnType<typeof createDatabase>>;
let group: string;

const cardOf = (viewer: string, player: string = viewer) =>
  db.call(viewer, "player_card", { p_group: group, p_player: player });
const goalAt = async (player: string, position: number): Promise<Goal> =>
  (await cardOf(player)).goals[position];
const complete = async (player: string, position: number, p_note: string | null = null) =>
  db.call(player, "complete_goal", { p_goal: (await goalAt(player, position)).id, p_note });
const undo = async (player: string, position: number) =>
  db.call(player, "undo_goal", { p_goal: (await goalAt(player, position)).id });
const finishedLines = async (player: string) =>
  (await cardOf(player)).lines.filter((l: Line) => l.done === 5).map((l: Line) => l.squares);

async function saveAndLock(player: string, goals: object[] = sampleGoals) {
  await db.call(player, "save_card", { p_group: group, p_goals: JSON.stringify(goals) });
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

describe("lines", () => {
  const LINES = [
    [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13, 14], [15, 16, 17, 18, 19], [20, 21, 22, 23, 24],
    [0, 5, 10, 15, 20], [1, 6, 11, 16, 21], [2, 7, 12, 17, 22], [3, 8, 13, 18, 23], [4, 9, 14, 19, 24],
    [0, 6, 12, 18, 24], [4, 8, 12, 16, 20],
  ];

  it.each(LINES.map((squares) => ({ squares })))("finishes $squares and nothing else", async ({ squares }) => {
    for (const position of squares.slice(0, 4)) await complete(ASHA, position);
    expect(await finishedLines(ASHA)).toEqual([]);
    await complete(ASHA, squares[4]);
    expect(await finishedLines(ASHA)).toEqual([squares]);
  });

  it("finishes 12 lines on a full card", async () => {
    await db.raw.query("update public.goals set completed_at = now()");
    expect(await finishedLines(ASHA)).toEqual(LINES);
  });

  it("counts one goal in every line it belongs to, and undoing it breaks them all", async () => {
    const plus = [10, 11, 13, 14, 2, 7, 17, 22];
    for (const position of plus) await complete(ASHA, position);
    expect(await finishedLines(ASHA)).toEqual([]);
    await complete(ASHA, 12);
    expect(await finishedLines(ASHA)).toEqual([[10, 11, 12, 13, 14], [2, 7, 12, 17, 22]]);
    await undo(ASHA, 12);
    expect(await finishedLines(ASHA)).toEqual([]);
  });
});

describe("completing a goal", () => {
  it("stores a trimmed note, and undoing removes it", async () => {
    await complete(ASHA, 4, "  Went with family \n");
    expect(await goalAt(ASHA, 4)).toMatchObject({ note: "Went with family", completedAt: expect.any(String) });
    await expect(complete(ASHA, 4)).rejects.toThrow("already done");
    await undo(ASHA, 4);
    expect(await goalAt(ASHA, 4)).toMatchObject({ note: null, completedAt: null });
    await expect(undo(ASHA, 4)).rejects.toThrow("not marked as done");
  });

  it("refuses a long note and treats an empty one as none", async () => {
    await expect(complete(ASHA, 0, "x".repeat(301))).rejects.toThrow("300 characters");
    await complete(ASHA, 0, " \n\n ");
    expect((await goalAt(ASHA, 0)).note).toBeNull();
  });

  it("needs a locked card", async () => {
    await db.call(BEN, "save_card", { p_group: group, p_goals: JSON.stringify(sampleGoals) });
    const { goals } = await db.call(BEN, "my_card", { p_group: group });
    await expect(db.call(BEN, "complete_goal", { p_goal: goals[0].id })).rejects.toThrow("Lock your card");
  });

  it("is only for the owner of the card", async () => {
    const { id } = await goalAt(ASHA, 0);
    for (const user of [BEN, OUTSIDER]) {
      await expect(db.call(user, "complete_goal", { p_goal: id })).rejects.toThrow("your own card");
      await expect(db.call(user, "undo_goal", { p_goal: id })).rejects.toThrow("your own card");
    }
    await expect(db.call(null as never, "complete_goal", { p_goal: id })).rejects.toThrow("permission denied");
    await expect(db.as(ASHA, "update public.goals set completed_at = now()")).rejects.toThrow("permission denied");
    await expect(db.as(ASHA, "select * from private.card_lines(gen_random_uuid())")).rejects.toThrow("permission denied");
  });

  it("stops when the game ends, for undoing too", async () => {
    await complete(ASHA, 0);
    await db.raw.query("update public.groups set lock_deadline = now() - interval '2 days', ends_at = now() - interval '1 second'");
    await expect(complete(ASHA, 1)).rejects.toThrow("game has ended");
    await expect(undo(ASHA, 0)).rejects.toThrow("game has ended");
    expect((await cardOf(ASHA)).isOver).toBe(true);
  });

  it("cannot be combined with changing the goal", async () => {
    const { id } = await goalAt(ASHA, 4);
    const edit = { p_goal: id, p_text: "Something easier", p_target: null };
    await db.call(ASHA, "request_goal_edit", edit);
    await expect(complete(ASHA, 4)).rejects.toThrow("waiting for approval");
    const [{ id: p_request }] = await db.call(ASHA, "group_requests", { p_group: group });
    await db.call(ASHA, "cancel_edit", { p_request });
    await complete(ASHA, 4);
    await expect(db.call(ASHA, "request_goal_edit", edit)).rejects.toThrow("already done");
  });
});

describe("a friend's card", () => {
  it("shows goals and notes, but not the words of a private goal", async () => {
    await db.raw.query("update public.goals set is_private = true, target = 3 where position = 1");
    await complete(ASHA, 0, "Took 40 minutes");
    await complete(ASHA, 1, "A secret");
    const card = await cardOf(BEN, ASHA);
    expect(card).toMatchObject({ playerName: "Asha", isMine: false, status: "locked" });
    expect(card.goals[0]).toMatchObject({ text: "Swim 1 km without stopping", note: "Took 40 minutes" });
    expect(card.goals[1]).toMatchObject({ isPrivate: true, difficulty: 4, text: null, note: null, target: null, completedAt: expect.any(String) });
    expect((await cardOf(ASHA)).goals[1]).toMatchObject({ note: "A secret", target: 3 });
  });

  it("stays hidden while it is a draft", async () => {
    await db.call(BEN, "save_card", { p_group: group, p_goals: JSON.stringify(sampleGoals) });
    expect(await cardOf(ASHA, BEN)).toMatchObject({ status: "draft", goals: [], lines: [] });
    expect(await cardOf(ASHA, CHEN)).toMatchObject({ status: "none", goals: [], lines: [] });
  });

  it("is only for people in the group", async () => {
    await expect(cardOf(OUTSIDER, ASHA)).rejects.toThrow("not in it");
    await expect(cardOf(ASHA, OUTSIDER)).rejects.toThrow("not in your group");
  });
});

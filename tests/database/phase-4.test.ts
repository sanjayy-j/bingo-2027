import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const OUTSIDER = "00000000-0000-4000-8000-000000000009";

let db: Awaited<ReturnType<typeof createDatabase>>;
let group: string;

const results = (viewer = BEN) => db.call(viewer, "group_results", { p_group: group });
const card = (player: string) => db.call(player, "player_card", { p_group: group });
const complete = async (player: string, position: number) =>
  db.call(player, "complete_goal", { p_goal: (await card(player)).goals[position].id });
const endGame = () =>
  db.raw.query("update public.groups set lock_deadline = now() - interval '2 days', ends_at = now() - interval '1 second'");

beforeEach(async () => {
  db = await createDatabase();
  for (const [id, name] of [[ASHA, "Asha"], [BEN, "Ben"], [OUTSIDER, "Outsider"]]) await db.addUser(id, name);
  group = await db.call(ASHA, "create_group", { p_name: "Friends" });
  await db.raw.query(
    "update public.groups set lock_deadline = now() + interval '7 days', ends_at = now() + interval '1 year'",
  );
  const { inviteCode } = await db.call(ASHA, "group_overview", { p_group: group });
  await db.call(BEN, "join_group", { p_code: inviteCode });
  for (const player of [ASHA, BEN]) {
    await db.call(player, "save_card", { p_group: group, p_goals: JSON.stringify(sampleGoals) });
    await db.call(player, "lock_card", { p_group: group });
  }
});

describe("final results", () => {
  it("stay hidden until the game ends, and from outsiders always", async () => {
    await expect(results()).rejects.toThrow("has not ended");
    await endGame();
    await expect(results(OUTSIDER)).rejects.toThrow("not in it");
    await expect(results(null as never)).rejects.toThrow("permission denied");
    expect((await results()).name).toBe("Friends");
  });

  it("match the leaderboard and pick out the moments of the year", async () => {
    await complete(BEN, 7);
    for (const position of [0, 1, 2, 3, 4]) await complete(ASHA, position);
    const cardId = (await db.call(BEN, "group_activity", { p_group: group }))[0].cardId;
    for (const [player, emoji] of [[BEN, "🎉"], [BEN, "🔥"], [ASHA, "👏"]])
      await db.call(player, "react", { p_card: cardId, p_kind: "goal", p_slot: 1, p_emoji: emoji });
    await endGame();
    const final = await results();
    expect(final.standings).toEqual(await db.call(BEN, "leaderboard", { p_group: group }));
    expect(final.standings[0]).toMatchObject({ displayName: "Asha", place: 1, lines: 1 });
    expect(final.moments).toMatchObject([
      { moment: "first-goal", playerName: "Ben", isMe: true, text: "Send a postcard" },
      { moment: "first-line", playerName: "Asha", kind: "line", slot: 0 },
      { moment: "favourite", playerName: "Asha", text: "Finish a half marathon", reactions: 3 },
    ]);
  });

  it("leave out moments that never happened and the words of private goals", async () => {
    await db.raw.query("update public.goals set is_private = true where position = 4");
    await complete(ASHA, 4);
    await endGame();
    expect((await results(BEN)).moments).toMatchObject([{ moment: "first-goal", text: null }]);
    expect((await results(ASHA)).moments).toMatchObject([{ text: "Visit a museum" }]);
  });

  it("cannot change: every way of changing a card is closed", async () => {
    await complete(ASHA, 4);
    await db.call(ASHA, "add_counter", { p_goal: (await card(ASHA)).goals[14].id, p_target: 6 });
    await db.call(ASHA, "request_goal_edit", { p_goal: (await card(ASHA)).goals[5].id, p_text: "Easier", p_target: null });
    const [{ id: request }] = await db.call(BEN, "group_requests", { p_group: group });
    const { goals } = await card(ASHA);
    await endGame();
    const before = await results();
    const attempts: [string, string, object][] = [
      [ASHA, "complete_goal", { p_goal: goals[0].id }],
      [ASHA, "undo_goal", { p_goal: goals[4].id }],
      [ASHA, "update_proof", { p_goal: goals[4].id, p_note: "Late note" }],
      [ASHA, "set_progress", { p_goal: goals[14].id, p_progress: 6 }],
      [ASHA, "add_counter", { p_goal: goals[0].id, p_target: 2 }],
      [ASHA, "request_goal_edit", { p_goal: goals[0].id, p_text: "Easier", p_target: null }],
      [BEN, "vote_on_edit", { p_request: request, p_approve: true }],
      [BEN, "challenge_goal", { p_goal: goals[4].id, p_reason: "Too late" }],
      [BEN, "save_card", { p_group: group, p_goals: "[]" }],
    ];
    for (const [player, name, args] of attempts)
      await expect(db.call(player, name, args), name).rejects.toThrow("game has ended");
    expect(await results()).toEqual(before);
  });
});

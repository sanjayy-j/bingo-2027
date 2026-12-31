import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { LAYOUT } from "@/lib/game/card";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const CHEN = "00000000-0000-4000-8000-000000000003";
const OUTSIDER = "00000000-0000-4000-8000-000000000009";

let db: Awaited<ReturnType<typeof createDatabase>>;
let group: string;

beforeEach(async () => {
  db = await createDatabase();
  await db.addUser(ASHA, "Asha");
  await db.addUser(BEN, "Ben");
  await db.addUser(CHEN, "Chen");
  await db.addUser(OUTSIDER, "Outsider");
  group = await db.call(ASHA, "create_group", { p_name: "Friends" });
  await db.raw.query(
    "update public.groups set lock_deadline = now() + interval '7 days', ends_at = now() + interval '1 year'",
  );
  const { inviteCode } = await db.call(ASHA, "group_overview", { p_group: group });
  await db.call(BEN, "join_group", { p_code: inviteCode });
  await db.call(CHEN, "join_group", { p_code: inviteCode });
});

const save = (user: string, goals: object[] = sampleGoals) =>
  db.call(user, "save_card", { p_group: group, p_goals: JSON.stringify(goals) });
const lock = (user: string) => db.call(user, "lock_card", { p_group: group });
const card = (user: string) => db.call(user, "my_card", { p_group: group });
const requests = (user: string) => db.call(user, "group_requests", { p_group: group });

describe("groups", () => {
  it("sets the game to end on 31 December 2027 in India", async () => {
    await db.call(ASHA, "create_group", { p_name: "Defaults" });
    const { rows } = await db.raw.query<{ ends: string; deadline: string }>(
      `select to_char(ends_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as ends,
              to_char(lock_deadline at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as deadline
       from public.groups where name = 'Defaults'`,
    );
    expect(rows[0]).toEqual({ ends: "2027-12-31 23:59", deadline: "2027-01-07 23:59" });
  });

  it("stops at 10 players and lets a member reopen the link", async () => {
    const { inviteCode } = await db.call(ASHA, "group_overview", { p_group: group });
    for (let i = 10; i < 17; i++) {
      const id = `00000000-0000-4000-8000-0000000000${i}`;
      await db.addUser(id, `Player ${i}`);
      await db.call(id, "join_group", { p_code: inviteCode });
    }
    await expect(db.call(OUTSIDER, "join_group", { p_code: inviteCode })).rejects.toThrow("full");
    expect(await db.call(BEN, "join_group", { p_code: inviteCode })).toBe(group);
  });

  it("lets only the owner move the deadline", async () => {
    const p_deadline = new Date(Date.now() + 9e8).toISOString();
    await expect(db.call(BEN, "set_lock_deadline", { p_group: group, p_deadline })).rejects.toThrow("Only the person");
    await db.call(ASHA, "set_lock_deadline", { p_group: group, p_deadline });
  });
});

describe("someone outside the group", () => {
  it("cannot read or change anything", async () => {
    await save(ASHA);
    for (const fn of ["group_overview", "my_card", "group_requests", "lock_card"])
      await expect(db.call(OUTSIDER, fn, { p_group: group })).rejects.toThrow("not in it");
    await expect(save(OUTSIDER)).rejects.toThrow("not in it");
    for (const table of ["groups", "group_members", "cards", "goals"])
      expect(await db.as(OUTSIDER, `select * from public.${table}`)).toEqual([]);
    expect(await db.as(OUTSIDER, "select id from public.profiles")).toEqual([{ id: OUTSIDER }]);
  });

  it("cannot use the database without signing in", async () => {
    await expect(db.call(null as never, "my_groups")).rejects.toThrow("permission denied");
    await expect(db.as(null as never, "select * from public.groups")).rejects.toThrow("permission denied");
    expect(await db.call(null as never, "ping")).toBe(1);
  });
});

describe("cards", () => {
  it("cannot be written to directly, even by the owner", async () => {
    await save(ASHA);
    await lock(ASHA);
    for (const sql of [
      "update public.goals set text = 'Easier'",
      "update public.cards set status = 'draft', locked_at = null",
      "delete from public.goals",
    ]) await expect(db.as(ASHA, sql)).rejects.toThrow("permission denied");
    await expect(
      db.as(ASHA, "select private.settle_edit(gen_random_uuid())"),
    ).rejects.toThrow("permission denied");
  });

  it("saves an incomplete draft but does not lock it", async () => {
    await save(ASHA, sampleGoals.slice(0, 24));
    expect((await card(ASHA)).goals).toHaveLength(24);
    await expect(lock(ASHA)).rejects.toThrow("Fill all 25 squares");
  });

  it("uses the same layout as the website", async () => {
    const { rows } = await db.raw.query<{ d: number }>(
      "select private.square_difficulty(p) as d from generate_series(0, 24) p order by p",
    );
    expect(rows.map((r) => r.d)).toEqual(LAYOUT);
  });

  it("refuses a goal on a square of another difficulty", async () => {
    const swapped = sampleGoals.map((g) =>
      g.position === 0 ? { ...g, position: 1 } : g.position === 1 ? { ...g, position: 0 } : g);
    await expect(save(ASHA, swapped)).rejects.toThrow("fixed difficulty");
  });

  it("does not lock an older draft that uses another layout", async () => {
    await save(ASHA);
    await db.raw.query("update public.goals set difficulty = 1 where position = 12");
    await expect(lock(ASHA)).rejects.toThrow("right difficulty");
  });

  it("refuses bad squares and more than 2 private goals", async () => {
    await expect(save(ASHA, [{ ...sampleGoals[0], position: 25 }])).rejects.toThrow();
    await expect(save(ASHA, [sampleGoals[0], { ...sampleGoals[2], position: 0 }])).rejects.toThrow();
    await expect(save(ASHA, [{ ...sampleGoals[0], text: "  " }])).rejects.toThrow();
    await expect(
      save(ASHA, sampleGoals.map((g, i) => ({ ...g, isPrivate: i < 3 }))),
    ).rejects.toThrow("2 goals private");
  });

  it("refuses changes once locked", async () => {
    await save(ASHA);
    await lock(ASHA);
    await expect(save(ASHA, [])).rejects.toThrow("locked");
    expect((await card(ASHA)).goals).toHaveLength(25);
  });

  it("refuses locking after the deadline and saving after the game ends", async () => {
    await save(ASHA);
    await db.raw.query("update public.groups set lock_deadline = now() - interval '1 minute'");
    await expect(lock(ASHA)).rejects.toThrow("deadline has passed");
    await db.raw.query("update public.groups set ends_at = now() - interval '1 second'");
    await expect(save(ASHA)).rejects.toThrow("game has ended");
  });

  it("keeps goals hidden from friends when read directly", async () => {
    await save(ASHA);
    expect(await db.as(BEN, "select * from public.goals")).toEqual([]);
    expect(await db.as(BEN, "select status from public.cards")).toEqual([{ status: "draft" }]);
  });
});

describe("edits to a locked card", () => {
  let goal: string;
  const ask = (user = ASHA, text = "Visit two museums") =>
    db.call(user, "request_goal_edit", { p_goal: goal, p_text: text, p_target: 2 });
  const vote = async (user: string, p_approve: boolean) =>
    db.call(user, "vote_on_edit", { p_request: (await requests(user))[0].id, p_approve });
  const goalText = async () =>
    (await card(ASHA)).goals.find((g: { id: string }) => g.id === goal).text;

  beforeEach(async () => {
    await save(ASHA);
    await lock(ASHA);
    goal = (await card(ASHA)).goals[4].id;
  });

  it("need approval from every other player", async () => {
    await ask();
    await vote(BEN, true);
    expect(await goalText()).toBe("Visit a museum");
    await vote(CHEN, true);
    expect(await goalText()).toBe("Visit two museums");
    expect((await requests(ASHA))[0].status).toBe("approved");
  });

  it("stop at the first rejection", async () => {
    await ask();
    await vote(BEN, false);
    await expect(vote(CHEN, true)).rejects.toThrow("already been settled");
    expect(await goalText()).toBe("Visit a museum");
  });

  it("cannot be approved by the owner or an outsider", async () => {
    await ask();
    const [{ id }] = await requests(ASHA);
    await expect(db.call(ASHA, "vote_on_edit", { p_request: id, p_approve: true })).rejects.toThrow("your own edit");
    await expect(db.call(OUTSIDER, "vote_on_edit", { p_request: id, p_approve: true })).rejects.toThrow("not in its group");
  });

  it("cannot be requested for a friend's goal, or twice at once", async () => {
    await expect(ask(BEN)).rejects.toThrow("your own card");
    await ask();
    await expect(ask(ASHA, "Something else")).rejects.toThrow("already has an edit");
    await db.call(ASHA, "cancel_edit", { p_request: (await requests(ASHA))[0].id });
    await ask(ASHA, "Something else");
  });

  it("hide the text of a private goal from friends", async () => {
    await db.raw.query("update public.goals set is_private = true where id = $1", [goal]);
    await ask();
    expect(await requests(BEN)).toMatchObject([{ isPrivate: true, oldText: null, newText: null, newTarget: null }]);
    expect(await requests(ASHA)).toMatchObject([{ newText: "Visit two museums" }]);
  });
});

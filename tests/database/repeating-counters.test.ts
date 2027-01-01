import { beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../support/database.mjs";
import { sampleGoals } from "../support/sample-goals.mjs";

const ASHA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";

let db: Awaited<ReturnType<typeof createDatabase>>;
let group: string;

async function start(options = {}) {
  db = await createDatabase(options);
  await db.addUser(ASHA, "Asha");
  await db.addUser(BEN, "Ben");
  group = await db.call(ASHA, "create_group", { p_name: "Friends" });
  await db.raw.query(
    "update public.groups set created_at = now() - interval '90 days', lock_deadline = now() + interval '7 days', ends_at = now() + interval '1 year'",
  );
  await db.call(BEN, "join_group", { p_code: (await db.call(ASHA, "group_overview", { p_group: group })).inviteCode });
}
const save = (goals: object[] = sampleGoals) => db.call(ASHA, "save_card", { p_group: group, p_goals: JSON.stringify(goals) });
const lock = () => db.call(ASHA, "lock_card", { p_group: group });
const goal = async (viewer = ASHA, position = 5) =>
  (await db.call(viewer, "player_card", { p_group: group, p_player: ASHA })).goals[position];
const add = async (p_times: number | null, p_per: string | null, p_target: number) =>
  db.call(ASHA, "add_counter", { p_goal: (await goal()).id, p_target, p_times, p_per });
const log = async (p_count: number, which = 0, user = ASHA) => {
  const { id, periods } = await goal();
  return db.call(user, "log_period", { p_goal: id, p_starts_on: periods[which].startsOn, p_count });
};
const edit = async (p_text: string, p_target: number | null, p_times: number | null, p_per: string | null) => {
  await db.call(ASHA, "request_goal_edit", { p_goal: (await goal()).id, p_text, p_target, p_times, p_per });
  const [request] = await db.call(BEN, "group_requests", { p_group: group });
  await db.call(BEN, "vote_on_edit", { p_request: request.id, p_approve: true });
  return request;
};

beforeEach(async () => {
  await start();
  await save();
  await lock();
});

describe("a counter that repeats", () => {
  it("counts a week only once it reaches the number of times", async () => {
    await add(4, "week", 13);
    expect(await goal()).toMatchObject({ target: 13, times: 4, per: "week", progress: 0, periods: [{ count: 0 }, { count: 0 }] });
    await log(3);
    expect(await goal()).toMatchObject({ progress: 0, periods: [{ count: 3 }, { count: 0 }] });
    await log(4);
    expect((await goal()).progress).toBe(1);
    await log(6, 1);
    expect((await goal(BEN))).toMatchObject({ progress: 2, periods: [{ count: 4 }, { count: 6 }] });
    await log(2);
    expect((await goal()).progress).toBe(1);
  });

  it("starts weeks on Monday and months on the first, in India", async () => {
    const at = async (per: string, time: string) =>
      (await db.raw.query<{ d: string }>("select private.period_start($1, $2)::text as d", [per, time])).rows[0].d;
    // 3 January 2027 is a Sunday. Midnight in India is 18:30 the day before in UTC.
    expect(await at("week", "2027-01-03T18:29:00Z")).toBe("2026-12-28");
    expect(await at("week", "2027-01-03T18:30:00Z")).toBe("2027-01-04");
    expect(await at("month", "2027-01-31T18:29:00Z")).toBe("2027-01-01");
    expect(await at("month", "2027-01-31T18:30:00Z")).toBe("2027-02-01");
  });

  it("keeps older months, but closes them for changes", async () => {
    await add(2, "month", 6);
    const { id, periods } = await goal();
    await db.raw.query("insert into public.goal_periods values ($1, $2::date - interval '2 months', 2)", [id, periods[0].startsOn]);
    await log(2);
    expect((await goal()).progress).toBe(2);
    await expect(db.call(ASHA, "log_period", { p_goal: id, p_starts_on: "2020-01-01", p_count: 2 })).rejects.toThrow("this month and the one before");
  });

  it("does not offer a week from before the game", async () => {
    await db.raw.query("update public.groups set created_at = now()");
    await add(1, "week", 2);
    expect((await goal()).periods).toHaveLength(1);
  });

  it("refuses counts that make no sense, and other players", async () => {
    await expect(add(4, "week", 54)).rejects.toThrow("53 weeks or 12 months");
    await expect(add(4, "month", 13)).rejects.toThrow("53 weeks or 12 months");
    await expect(add(0, "week", 4)).rejects.toThrow("between 1 and 1,000 times");
    await expect(add(4, "day", 4)).rejects.toThrow("a week or month");
    await expect(add(4, null, 4)).rejects.toThrow("a week or month");
    await add(4, "week", 13);
    await expect(log(1, 0, BEN)).rejects.toThrow("your own card");
    await expect(log(-1)).rejects.toThrow("between 0 and");
    await expect(db.call(ASHA, "set_progress", { p_goal: (await goal()).id, p_progress: 13 })).rejects.toThrow("counts by week");
    await expect(db.as(ASHA, "select * from public.goal_periods")).rejects.toThrow("permission denied");
  });

  it("keeps its weeks when only the numbers are edited, and starts again when the kind changes", async () => {
    await add(4, "week", 13);
    await log(3);
    expect(await edit("Meditate more", 10, 3, "week")).toMatchObject({ oldTimes: 4, newTimes: 3, oldPer: "week", newPer: "week", oldTarget: 13, newTarget: 10 });
    expect(await goal()).toMatchObject({ target: 10, times: 3, progress: 1 });
    await edit("Meditate more", 3, 20, "month");
    expect(await goal()).toMatchObject({ target: 3, per: "month", progress: 0, periods: [{ count: 0 }, { count: 0 }] });
    await edit("Meditate 30 times", 30, null, null);
    expect(await goal()).toMatchObject({ target: 30, per: null, times: null, progress: 0, periods: null });
  });

  it("updates friends' open pages, and stops with the game", async () => {
    await add(4, "week", 13);
    const version = () => db.call(BEN, "group_version", { p_group: group });
    const before = await version();
    await log(1);
    expect(await version()).not.toBe(before);
    await db.raw.query("update public.groups set lock_deadline = now() - interval '1 day', ends_at = now() - interval '1 second'");
    await expect(log(2)).rejects.toThrow("game has ended");
  });

  it("stays out of sight on a private goal", async () => {
    await add(4, "week", 13);
    await log(2);
    await db.raw.query("update public.goals set is_private = true where position = 5");
    expect(await goal(BEN)).toMatchObject({ text: null, target: null, times: null, per: null, periods: null, progress: 0 });
  });
});

it("can be planned on a draft", async () => {
  await start();
  const planned = sampleGoals.map((g, i) => (i === 5 ? { ...g, target: 6, times: 12, per: "month" } : g));
  await save(planned);
  expect((await db.call(ASHA, "my_card", { p_group: group })).goals[5]).toMatchObject({ target: 6, times: 12, per: "month" });
  await expect(save(planned.map((g, i) => (i === 5 ? { ...g, target: null } : g)))).rejects.toThrow("53 weeks or 12 months");
  await lock();
  expect(await goal()).toMatchObject({ target: 6, times: 12, per: "month", progress: 0 });
});

it("leaves existing counters alone when an older database is upgraded", async () => {
  await start({ before: "20270101001200" });
  await save();
  await lock();
  await db.call(ASHA, "add_counter", { p_goal: (await goal()).id, p_target: 30 });
  await db.call(ASHA, "set_progress", { p_goal: (await goal()).id, p_progress: 12 });
  await db.call(ASHA, "request_goal_edit", { p_goal: (await goal()).id, p_text: "Meditate 40 times", p_target: 40 });
  await db.upgrade();
  const [{ id }] = await db.call(BEN, "group_requests", { p_group: group });
  await db.call(BEN, "vote_on_edit", { p_request: id, p_approve: true });
  expect(await goal()).toMatchObject({ target: 40, progress: 12, per: null });
});

"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { addressOf } from "@/lib/address";
import { endOfDayInIndia } from "@/lib/dates";
import type { DraftGoal } from "@/lib/game/card";
import { readCounter } from "@/lib/game/counter";
import { GOOGLE_CALLBACK, GOOGLE_COOKIE, googleClient, startGoogleSignIn } from "@/lib/google";
import { removeUnusedProof, uploadProof } from "@/lib/proof";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

export type Result = { error: string } | null;

/** Runs a database function. Only messages written for players are shown. */
async function change(name: string, args: Record<string, unknown>) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (!error) return { data: data as string | null, error: null };
  const readable = error.code === "P0001" || error.code === "42501";
  if (!readable) console.error(name, error);
  return {
    data: null,
    error: readable ? error.message : "That did not save. Check your connection and try again.",
  };
}

const fail = (error: string | null): Result => (error ? { error } : null);

export async function signIn(form: FormData) {
  const store = await cookies();
  const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600 } as const;
  store.set("after-sign-in", safePath(form.get("next")?.toString()), { ...options, path: "/" });
  const { host, origin } = addressOf(await headers());
  const client = googleClient(host);
  if (client) {
    const { url, cookie } = startGoogleSignIn(client, `${origin}${GOOGLE_CALLBACK}`);
    store.set(GOOGLE_COOKIE, cookie, { ...options, path: GOOGLE_CALLBACK });
    redirect(url);
  }
  // Without its own Google settings, the site signs in through Supabase's address.
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  redirect(error || !data.url ? "/?problem=sign-in" : data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}

export async function createGroup(_: Result, form: FormData): Promise<Result> {
  const { data, error } = await change("create_group", { p_name: String(form.get("name") ?? "") });
  if (error) return { error };
  redirect(`/g/${data}`);
}

export async function joinGroup(_: Result, form: FormData): Promise<Result> {
  const { data, error } = await change("join_group", { p_code: String(form.get("code") ?? "") });
  if (error) return { error };
  redirect(`/g/${data}`);
}

export async function setDeadline(_: Result, form: FormData): Promise<Result> {
  const group = String(form.get("group") ?? "");
  const deadline = endOfDayInIndia(String(form.get("date") ?? ""));
  if (!deadline) return { error: "Pick a date." };
  const { error } = await change("set_lock_deadline", { p_group: group, p_deadline: deadline });
  revalidatePath(`/g/${group}`);
  return fail(error);
}

export async function saveCard(group: string, slots: (DraftGoal | null)[]): Promise<Result> {
  const goals = slots.flatMap((goal, position) =>
    goal
      ? [{ text: goal.text, difficulty: goal.difficulty, target: goal.target, times: goal.times, per: goal.per, isPrivate: goal.isPrivate, hiddenFrom: goal.hiddenFrom, position }]
      : [],
  );
  return fail((await change("save_card", { p_group: group, p_goals: goals })).error);
}

/** Uses a card from another group here, in place of any draft. */
export async function shareCard(_: Result, form: FormData): Promise<Result> {
  const group = String(form.get("group") ?? "");
  const { error } = await change("use_card", { p_group: group, p_card: String(form.get("card") ?? "") });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect(`/g/${group}/card`);
}

/** Gives this group its own copy of a shared draft. */
export async function separateCard(_: Result, form: FormData): Promise<Result> {
  const { error } = await change("separate_card", { p_group: String(form.get("group") ?? "") });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function lockCard(group: string): Promise<Result> {
  const { error } = await change("lock_card", { p_group: group });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect(`/g/${group}/card`);
}

/** Saves the note and photo of a goal, then deletes photos it no longer uses. */
async function saveProof(name: "complete_goal" | "update_proof", form: FormData): Promise<Result> {
  const group = String(form.get("group") ?? "");
  const goal = String(form.get("goal") ?? "");
  const photo = await uploadProof(group, goal, form.get("photo"));
  if (photo.error) return { error: photo.error };
  const { error } = await change(name, {
    p_goal: goal,
    // Forms send line breaks as two characters, but the field's limit counts one.
    p_note: String(form.get("note") ?? "").replaceAll("\r\n", "\n"),
    p_photo: photo.path,
  });
  if (photo.path) await removeUnusedProof(goal);
  revalidatePath("/", "layout");
  return fail(error);
}

export async function completeGoal(_: Result, form: FormData): Promise<Result> {
  return saveProof("complete_goal", form);
}

export async function updateProof(_: Result, form: FormData): Promise<Result> {
  return saveProof("update_proof", form);
}

export async function undoGoal(_: Result, form: FormData): Promise<Result> {
  const goal = String(form.get("goal") ?? "");
  const { error } = await change("undo_goal", { p_goal: goal });
  if (!error) await removeUnusedProof(goal);
  revalidatePath("/", "layout");
  return fail(error);
}

const wholeNumber = (value: FormDataEntryValue | null) =>
  /^\d{1,7}$/.test(String(value ?? "").trim()) ? Number(value) : null;

/** The +1 button sends "next". Otherwise the typed number is used. */
export async function setProgress(_: Result, form: FormData): Promise<Result> {
  const progress = wholeNumber(form.get("next") ?? form.get("progress"));
  if (progress === null) return { error: "Use a whole number." };
  const { error } = await change("set_progress", { p_goal: String(form.get("goal") ?? ""), p_progress: progress });
  revalidatePath("/", "layout");
  return fail(error);
}

/** Changes who can read a goal on a locked card. */
export async function hideGoal(_: Result, form: FormData): Promise<Result> {
  const { error } = await change("hide_goal", {
    p_goal: String(form.get("goal") ?? ""), p_everyone: form.get("private") === "on", p_groups: form.getAll("hidden").map(String),
  });
  revalidatePath("/", "layout");
  return fail(error);
}

/** Saves this week or month, or the one before it. */
export async function logPeriod(_: Result, form: FormData): Promise<Result> {
  const count = wholeNumber(form.get("next") ?? form.get("count"));
  if (count === null) return { error: "Use a whole number." };
  const { error } = await change("log_period", {
    p_goal: String(form.get("goal") ?? ""), p_starts_on: String(form.get("starts") ?? ""), p_count: count,
  });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function addCounter(_: Result, form: FormData): Promise<Result> {
  const counter = readCounter(form);
  if ("error" in counter) return counter;
  const { error } = await change("add_counter", {
    p_goal: String(form.get("goal") ?? ""), p_target: counter.target, p_times: counter.times, p_per: counter.per,
  });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function requestEdit(_: Result, form: FormData): Promise<Result> {
  const counter = readCounter(form);
  if ("error" in counter) return counter;
  const group = String(form.get("group") ?? "");
  const { error } = await change("request_goal_edit", {
    p_goal: String(form.get("goal") ?? ""),
    p_text: String(form.get("text") ?? ""),
    p_target: counter.target, p_times: counter.times, p_per: counter.per,
  });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect(`/g/${group}/requests`);
}

export async function answerRequest(_: Result, form: FormData): Promise<Result> {
  const answer = form.get("answer");
  const p_request = String(form.get("request") ?? "");
  const { error } =
    answer === "cancel"
      ? await change("cancel_edit", { p_request })
      : await change("vote_on_edit", { p_request, p_approve: answer === "approve" });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function challengeGoal(_: Result, form: FormData): Promise<Result> {
  const group = String(form.get("group") ?? "");
  const { error } = await change("challenge_goal", {
    p_goal: String(form.get("goal") ?? ""),
    p_group: group,
    p_reason: String(form.get("reason") ?? "").replaceAll("\r\n", "\n"),
  });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect(`/g/${group}/challenges`);
}

export async function answerChallenge(_: Result, form: FormData): Promise<Result> {
  const answer = form.get("answer");
  const p_challenge = String(form.get("challenge") ?? "");
  const { error } =
    answer === "withdraw"
      ? await change("withdraw_challenge", { p_challenge })
      : await change("vote_on_challenge", { p_challenge, p_accept: answer === "accept" });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function react(_: Result, form: FormData): Promise<Result> {
  const { error } = await change("react", {
    p_card: String(form.get("card") ?? ""),
    p_kind: String(form.get("kind") ?? ""),
    p_slot: wholeNumber(form.get("slot")),
    p_emoji: String(form.get("emoji") ?? ""),
  });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function saveProfile(_: Result, form: FormData): Promise<Result> {
  const { error } = await change("set_display_name", { p_name: String(form.get("name") ?? "") });
  revalidatePath("/", "layout");
  return fail(error);
}

export async function setTheme(form: FormData) {
  const theme = String(form.get("theme"));
  const store = await cookies();
  if (theme === "light" || theme === "dark")
    store.set("theme", theme, { maxAge: 31_536_000, path: "/", sameSite: "lax" });
  else store.delete("theme");
  revalidatePath("/", "layout");
}

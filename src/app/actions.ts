"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { endOfDayInIndia } from "@/lib/dates";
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
  store.set("after-sign-in", safePath(form.get("next")?.toString()), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/",
  });
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const protocol = h.get("x-forwarded-proto") ?? "http";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${protocol}://${host}/auth/callback` },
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

// Runs the real migrations in an in-memory PostgreSQL database, with small
// stand-ins for the parts that Supabase normally provides.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migrations = new URL("../../supabase/migrations/", import.meta.url);

const supabaseStandIn = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.user_id', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Supabase opens new tables and functions to these roles by default, so
  -- copying that here proves that the migrations close them again.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

const files = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort();

/** With "before", stops ahead of that migration, so a test can add data and then upgrade. */
export async function createDatabase({ before } = {}) {
  const db = new PGlite();
  const run = async (list) => {
    for (const file of list) await db.exec(readFileSync(new URL(file, migrations), "utf8"));
  };
  await db.exec(supabaseStandIn);
  await run(files.filter((file) => !before || file < before));
  return {
    raw: db,
    /** Applies the migrations that "before" held back. */
    upgrade: () => run(files.filter((file) => file >= before)),
    addUser: (id, name) =>
      db.query("insert into auth.users values ($1, $2)", [id, { full_name: name }]),
    /** Runs SQL with the permissions of a signed-in player, or a visitor if id is null. */
    as: (id, sql, params = []) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('request.user_id', $1, true)", [id ?? ""]);
        await tx.exec(`set local role ${id ? "authenticated" : "anon"}`);
        return (await tx.query(sql, params)).rows;
      }),
    /** Calls a function the way the website does. */
    async call(id, name, args = {}) {
      if (!/^[a-z_]+$/.test(name)) throw new Error("Bad function name");
      const keys = Object.keys(args);
      if (keys.some((k) => !/^[a-z_]+$/.test(k))) throw new Error("Bad argument name");
      const list = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
      const rows = await this.as(id, `select public.${name}(${list}) as result`, Object.values(args));
      return rows[0].result;
    },
  };
}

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
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Supabase opens new tables and functions to these roles by default, so
  -- copying that here proves that the migrations close them again.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

export async function createDatabase() {
  const db = new PGlite();
  await db.exec(supabaseStandIn);
  for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  return {
    raw: db,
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

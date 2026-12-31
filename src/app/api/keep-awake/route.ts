import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";

/** Vercel calls this daily, because free Supabase projects pause when idle. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return new Response("Not allowed", { status: 401 });
  const { url, key } = supabaseEnv();
  const { error } = await createClient(url, key).rpc("ping");
  return Response.json({ ok: !error }, { status: error ? 502 : 200 });
}

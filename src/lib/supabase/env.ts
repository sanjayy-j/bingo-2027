export function supabaseEnv() {
  // Written out in full because Next.js replaces these names while building.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Set the Supabase values in .env.local. See .env.example.");
  }
  return { url, key };
}

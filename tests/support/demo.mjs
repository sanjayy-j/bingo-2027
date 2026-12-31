// Runs the site with invented players: npm run demo
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { startFakeSupabase } from "./fake-supabase.mjs";

const command = process.argv[2] === "start" ? "start" : "dev";
const port = process.env.PORT ?? "3000";
await startFakeSupabase(54329);

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const site = spawn(process.execPath, [next, command, "-p", port], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54329",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "demo-only",
  },
});
site.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => site.kill(signal));

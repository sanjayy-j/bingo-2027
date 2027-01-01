import type { Metadata } from "next";
import { cookies } from "next/headers";
import { saveProfile, setTheme, signOut } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Shell } from "@/components/shell";
import { getProfile } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireUser();
  const profile = await getProfile();
  const theme = (await cookies()).get("theme")?.value ?? "system";
  return (
    <Shell back={{ href: "/groups", label: "Groups" }}>
      <h1>Settings</h1>
      <ActionForm action={saveProfile} className="grid max-w-md gap-3">
        <label className="grid gap-1.5 font-medium">
          Name your friends see
          <input key={profile.displayName} className="field font-normal" name="name" required maxLength={40} defaultValue={profile.displayName} />
        </label>
        <button className="btn justify-self-start">Save name</button>
      </ActionForm>
      <form action={setTheme} className="grid gap-3 border-t-2 border-rule pt-6">
        <h2>Colours</h2>
        <div className="grid max-w-md grid-cols-3 gap-1">
          {[["system", "Match my phone"], ["light", "Light"], ["dark", "Dark"]].map(([value, label]) => (
            <button key={value} name="theme" value={value} aria-pressed={theme === value}
              className={`btn px-2 ${theme === value ? "btn-chosen" : "btn-quiet"}`}>{label}</button>
          ))}
        </div>
      </form>
      <form action={signOut} className="border-t-2 border-rule pt-6"><button className="btn btn-quiet">Sign out</button></form>
    </Shell>
  );
}

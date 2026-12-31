import type { Metadata } from "next";
import Link from "next/link";
import { createGroup } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Shell } from "@/components/shell";
import { getGroups } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your groups" };

const CARD_TEXT = { none: "Card not started", draft: "Card in draft", locked: "Card locked" };

export default async function GroupsPage() {
  await requireUser();
  const groups = await getGroups();
  return (
    <Shell>
      <h1>Your groups</h1>
      {groups.length > 0 ? (
        <ul className="grid gap-3">
          {groups.map((group) => (
            <li key={group.id}>
              <Link href={`/g/${group.id}`} className="ticket block">
                <span className="block font-display text-xl font-bold">{group.name}</span>
                <span className="text-soft">
                  {group.memberCount} {group.memberCount === 1 ? "player" : "players"}, {CARD_TEXT[group.cardStatus].toLowerCase()}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-soft">You are not in a group yet. Create one below, or open an invite link from a friend.</p>
      )}
      <section className="grid gap-3">
        <h2>Create a group</h2>
        <ActionForm action={createGroup}>
          <label className="grid gap-1.5 font-medium">
            Group name
            <input className="field font-normal" name="name" required maxLength={50} autoComplete="off" />
          </label>
          <button className="btn justify-self-start">Create group</button>
        </ActionForm>
      </section>
    </Shell>
  );
}

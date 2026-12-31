import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { joinGroup } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { SignInButton } from "@/components/sign-in-button";
import { getInvite } from "@/lib/data";
import { getUserId } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Join a group", robots: { index: false } };

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const signedIn = await getUserId();
  const invite = signedIn ? await getInvite(code) : null;
  if (invite?.isMember) redirect(`/g/${invite.groupId}`);

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-4">
      <div className="ticket grid gap-4 px-6 py-8">
        {!signedIn ? (
          <>
            <h1>You have been invited to 2027 Bingo</h1>
            <p className="text-soft">Sign in to see the group and join it.</p>
            <SignInButton next={`/join/${code}`} />
          </>
        ) : invite ? (
          <>
            <h1>Join {invite.name}?</h1>
            <p className="text-soft">
              {invite.memberCount} {invite.memberCount === 1 ? "player is" : "players are"} in this group. They will see your name and your locked card.
            </p>
            <ActionForm action={joinGroup}>
              <input type="hidden" name="code" value={code} />
              <button className="btn justify-self-start">Join group</button>
            </ActionForm>
          </>
        ) : (
          <>
            <h1>This invite link does not work</h1>
            <p className="text-soft">Ask your friend to send it again.</p>
            <Link href="/groups" className="btn justify-self-start">Go to your groups</Link>
          </>
        )}
      </div>
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/supabase/server";
import { MiniBoard } from "@/components/mini-board";
import { SignInButton } from "@/components/sign-in-button";

// A sample card for decoration: one finished row and a column on its way.
const FINISHED = new Set([2, 5, 6, 7, 8, 9, 12, 13, 16, 17, 20]);

export default async function Home({ searchParams }: PageProps<"/">) {
  if (await getUserId()) redirect("/groups");
  const { problem } = await searchParams;
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl content-center gap-10 px-5 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:items-center md:gap-16 md:px-10">
      <div className="grid gap-5">
        <p className="font-display text-xl font-extrabold">2027 Bingo</p>
        <h1 className="text-[clamp(3rem,7vw,5.25rem)] leading-[0.95] font-black">Your 2027, on one bingo card.</h1>
        <p className="max-w-[34rem] text-xl leading-snug text-soft">
          Pick 25 goals, share a link with your friends, and see who completes the most lines by 31 December.
        </p>
        {problem && (
          <p role="alert" className="text-bad">Google sign-in did not finish. Please try again.</p>
        )}
        <SignInButton />
        <Link href="/privacy" className="link justify-self-start py-2.5 text-soft">Privacy</Link>
      </div>
      <div className="home-board" aria-hidden><MiniBoard filled={FINISHED} /></div>
    </main>
  );
}

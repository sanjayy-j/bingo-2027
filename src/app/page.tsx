import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/supabase/server";
import { type Difficulty, LAYOUT } from "@/lib/game/card";
import { COLOURS } from "@/components/ball";
import { SignInButton } from "@/components/sign-in-button";

// A sample card for decoration, in the colours of the real layout. These squares are marked off.
const MARKED = new Set([2, 5, 6, 7, 8, 9, 13, 16, 20]);
const OUTLINES: Record<Difficulty, string> = {
  1: "border-ball-1", 2: "border-ball-2", 3: "border-ball-3", 4: "border-ball-4", 5: "border-ball-5",
};

export default async function Home({ searchParams }: PageProps<"/">) {
  if (await getUserId()) redirect("/groups");
  const { problem } = await searchParams;
  return (
    <main className="mx-auto grid min-h-dvh max-w-4xl content-center gap-8 px-5 py-10 md:grid-cols-2 md:items-center">
      <div className="grid gap-5">
        <h1 className="text-5xl sm:text-6xl">Your 2027, on one bingo card.</h1>
        <p className="max-w-prose text-lg text-soft">
          Pick 25 goals, share a link with your friends, and see who completes the most lines by 31 December.
        </p>
        {problem && (
          <p role="alert" className="text-bad">Google sign-in did not finish. Please try again.</p>
        )}
        <SignInButton />
        <Link href="/privacy" className="justify-self-start py-2 text-soft underline">Privacy</Link>
      </div>
      <div className="ticket mx-auto w-full max-w-sm -rotate-2 px-5" aria-hidden>
        <div className="grid grid-cols-5 gap-1.5">
          {LAYOUT.map((difficulty, i) => (
            <div key={i} className="grid aspect-square place-items-center rounded border-[1.5px] border-rule">
              <span className={`size-4/5 rounded-full ${MARKED.has(i) ? COLOURS[difficulty] : `border-2 opacity-60 ${OUTLINES[difficulty]}`}`} />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

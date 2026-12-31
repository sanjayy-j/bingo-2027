import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/supabase/server";
import { SignInButton } from "@/components/sign-in-button";

// A sample card for decoration: which squares have been marked off.
const MARKED = new Set([2, 5, 6, 7, 8, 9, 13, 16, 20]);
const BALLS = ["bg-ball-1", "bg-ball-2", "bg-ball-3", "bg-ball-4", "bg-ball-5"];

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
          {Array.from({ length: 25 }, (_, i) => (
            <div key={i} className="grid aspect-square place-items-center rounded border-[1.5px] border-rule">
              {MARKED.has(i) && <span className={`size-4/5 rounded-full ${BALLS[(i * 3) % 5]}`} />}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

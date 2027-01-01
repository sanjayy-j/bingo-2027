import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Leaderboard } from "@/components/leaderboard";
import { MiniBoard } from "@/components/mini-board";
import { Shell } from "@/components/shell";
import { getBoards, getGroup, getResults, type Moment } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { lineName } from "@/lib/game/lines";
import { verdict } from "@/lib/game/results";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Final results" };

const MOMENTS = { "first-goal": "First goal", "first-line": "First line", favourite: "Most reactions" };

function describe(m: Moment) {
  const who = m.isMe ? "You" : m.playerName;
  if (m.kind === "line") return `${who} finished ${lineName(m.slot)}`;
  const goal = m.text ? `“${m.text}”` : "a private goal";
  return m.reactions ? `${who} finished ${goal} and got ${m.reactions} ${m.reactions === 1 ? "reaction" : "reactions"}` : `${who} finished ${goal}`;
}

export default async function ResultsPage({ params }: PageProps<"/g/[id]/results">) {
  await requireUser();
  const { id } = await params;
  if (!(await getGroup(id)).isOver) redirect(`/g/${id}`);
  const results = await getResults(id);
  const { title, reason } = verdict(results.standings);
  const boards = await getBoards(id, results.standings);
  const winners = results.standings.filter((p) => p.place === 1).slice(0, 3);
  return (
    <Shell wide back={{ href: `/g/${id}`, label: results.name }} live={id} nav={{ groupId: id }}>
      <section className="grid items-center gap-5 bg-bar p-5 text-on-bar sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8 sm:p-8">
        <div className="grid gap-2">
          <p>Final result, {formatDate(results.endsAt)}</p>
          <h1 className="text-5xl [overflow-wrap:anywhere] lg:text-7xl">{title}</h1>
          <p className="text-lg text-balance">{reason}</p>
        </div>
        <div className="flex gap-3">
          {winners.map((p) => <MiniBoard key={p.id} filled={boards.get(p.id)} className={winners.length === 1 ? "board-on-bar w-56" : "board-on-bar w-24 sm:w-32"} />)}
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="ticket grid gap-2 px-0 pb-0">
          <h2 className="px-4">Final standings</h2>
          <Leaderboard groupId={id} standings={results.standings} boards={boards} />
        </section>

        <div className="grid gap-4">
          {results.moments.length > 0 && (
            <section className="grid gap-4">
              <h2>Moments of the year</h2>
              <dl className="grid gap-4">
                {results.moments.map((m) => (
                  <div key={m.moment}>
                    <dt className="font-display text-lg font-bold">{MOMENTS[m.moment]}</dt>
                    <dd className="leading-snug [overflow-wrap:anywhere]">
                      {describe(m)} <span className="text-soft">on {formatDate(m.at)}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <Link href={`/g/${id}/activity`} className="link justify-self-start py-2.5">See everything that happened</Link>
        </div>
      </div>
    </Shell>
  );
}

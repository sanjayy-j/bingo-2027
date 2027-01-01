import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Leaderboard } from "@/components/leaderboard";
import { Shell } from "@/components/shell";
import { getGroup, getResults, type Moment } from "@/lib/data";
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
  return (
    <Shell back={{ href: `/g/${id}`, label: results.name }} live={id}>
      <section className="ticket grid gap-2 text-center">
        <p className="text-soft">Final result, {formatDate(results.endsAt)}</p>
        <h1 className="text-balance [overflow-wrap:anywhere]">{title}</h1>
        <p className="text-balance">{reason}</p>
      </section>

      <section className="ticket grid gap-3">
        <h2>Final standings</h2>
        <Leaderboard groupId={id} standings={results.standings} />
      </section>

      {results.moments.length > 0 && (
        <section className="ticket grid gap-3">
          <h2>Moments of the year</h2>
          <dl className="grid gap-4">
            {results.moments.map((m) => (
              <div key={m.moment}>
                <dt className="text-sm text-soft">{MOMENTS[m.moment]}</dt>
                <dd className="[overflow-wrap:anywhere]">
                  {describe(m)} <span className="text-soft">on {formatDate(m.at)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <Link href={`/g/${id}/activity`} className="justify-self-start py-2 font-semibold text-accent">See everything that happened</Link>
    </Shell>
  );
}

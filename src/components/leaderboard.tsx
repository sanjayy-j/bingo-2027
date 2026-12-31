import Link from "next/link";
import type { Standing } from "@/lib/data";

const NOT_PLAYING = { none: "Card not started", draft: "Card still a draft", locked: "" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Leaderboard({ groupId, standings }: { groupId: string; standings: Standing[] }) {
  return (
    <ul className="divide-y divide-rule">
      {standings.map((player) => {
        const name = (
          <span className="block truncate font-semibold">
            {player.displayName}{player.isMe && <span className="font-normal text-soft"> (you)</span>}
          </span>
        );
        if (player.place === null)
          return (
            <li key={player.id} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2 py-3">
              <span />
              <span>{name}<span className="text-soft">{NOT_PLAYING[player.cardStatus]}</span></span>
            </li>
          );
        return (
          <li key={player.id}>
            <Link
              href={player.isMe ? `/g/${groupId}/card` : `/g/${groupId}/player/${player.id}`}
              className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 py-3"
            >
              <span className="font-display text-2xl font-extrabold"><span className="sr-only">Place </span>{player.place}</span>
              <span className="min-w-0">
                {name}
                <span className="block text-soft">
                  {plural(player.goalsDone, "goal")} done, {plural(player.difficulty, "point")}
                </span>
                {player.oneAway > 0 && (
                  <span className="block font-medium text-good">{plural(player.oneAway, "line")} one goal away</span>
                )}
              </span>
              <span className="text-right">
                <span className="block font-display text-2xl leading-none font-extrabold">{player.lines}</span>
                <span className="text-sm text-soft">{player.lines === 1 ? "line" : "lines"}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

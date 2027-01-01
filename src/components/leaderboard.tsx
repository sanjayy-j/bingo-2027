import Link from "next/link";
import type { Standing } from "@/lib/data";
import { MiniBoard } from "./mini-board";

const NOT_PLAYING = { none: "Card not started", draft: "Card still a draft", locked: "" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ROW = "grid grid-cols-[1.5rem_5.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 sm:grid-cols-[2rem_7rem_minmax(0,1fr)_auto] sm:gap-x-5";

type Props = { groupId: string; standings: Standing[]; /** The finished squares of each player. */ boards: Map<string, Set<number>> };

/** Everyone in order, each with a picture of their card. */
export function Leaderboard({ groupId, standings, boards }: Props) {
  return (
    <ul className="divide-y-2 divide-page">
      {standings.map((player) => {
        const name = (
          <span className="block truncate font-display text-lg leading-tight font-bold">
            {player.displayName}{player.isMe && <span className="font-medium text-soft"> (you)</span>}
          </span>
        );
        if (player.place === null)
          return (
            <li key={player.id} className={ROW}>
              <span />
              <MiniBoard className="mini-empty" />
              <span className="min-w-0">{name}<span className="text-soft">{NOT_PLAYING[player.cardStatus]}</span></span>
            </li>
          );
        return (
          <li key={player.id}>
            <Link href={player.isMe ? `/g/${groupId}/card` : `/g/${groupId}/player/${player.id}`} className={`row-link ${ROW}`}>
              <span className="font-display text-2xl leading-none font-black"><span className="sr-only">Place </span>{player.place}</span>
              <MiniBoard filled={boards.get(player.id)} />
              <span className="min-w-0 leading-snug">
                {name}
                <span className="block text-soft">
                  {plural(player.goalsDone, "goal")} done, {plural(player.difficulty, "point")}
                </span>
                {player.oneAway > 0 && (
                  <span className="block font-semibold text-good">{plural(player.oneAway, "line")} one goal away</span>
                )}
              </span>
              <span className="text-center">
                <span className="block font-display text-5xl leading-[0.85] font-black tabular-nums">{player.lines}</span>
                <span className="text-sm text-soft">{player.lines === 1 ? "line" : "lines"}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

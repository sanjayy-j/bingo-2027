import type { OwnCard } from "@/lib/data";
import { list } from "@/lib/text";
import { MiniBoard } from "./mini-board";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

type Props = { card: OwnCard; /** Finished squares, or the ones filled in so far on a draft. */ squares: Set<number>; large?: boolean };

/** One of your cards: a picture, where it is used and how it is going. */
export function CardSummary({ card, squares, large }: Props) {
  return (
    <span className={`flex gap-4 ${large ? "items-end" : "items-center"}`}>
      <MiniBoard filled={squares} plain={card.status === "draft"} className={large ? "w-[min(12rem,50%)]" : "w-24"} />
      <span className="grid min-w-0 gap-0.5 leading-snug">
        <span className="font-display text-xl leading-tight font-bold [overflow-wrap:anywhere]">{list(card.groups.map((g) => g.name))}</span>
        <span className="text-soft">
          {card.status === "draft"
            ? `Draft, ${card.goals} of 25 goals added`
            : `${plural(card.lines, "line")}, ${card.goalsDone} of 25 goals done`}
        </span>
      </span>
    </span>
  );
}

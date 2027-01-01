import type { OwnCard } from "@/lib/data";
import { list } from "@/lib/text";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** One of your cards: where it is used and how it is going. */
export function CardSummary({ card }: { card: OwnCard }) {
  return (
    <span className="grid gap-0.5">
      <span className="font-display text-xl font-bold [overflow-wrap:anywhere]">{list(card.groups.map((g) => g.name))}</span>
      <span className="text-soft">
        {card.status === "draft"
          ? `Draft, ${card.goals} of 25 goals added`
          : `${plural(card.lines, "line")}, ${card.goalsDone} of 25 goals done`}
      </span>
    </span>
  );
}

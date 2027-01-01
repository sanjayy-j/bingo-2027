import type { CSSProperties } from "react";
import { type Difficulty, LAYOUT } from "@/lib/game/card";
import { COLOURS } from "./ball";
import { Pattern } from "./pattern";

type Props = {
  /** The squares to fill in. */
  filled?: ReadonlySet<number>;
  /** Plain colours suit very small boards. */
  plain?: boolean;
  className?: string;
};

/** A whole card as a small picture. Every card has the same layout, so only the filled squares differ. */
export function MiniBoard({ filled, plain, className = "" }: Props) {
  return (
    <span aria-hidden className={`mini ${className}`}>
      {LAYOUT.map((difficulty: Difficulty, i) => (
        <span key={i} className={filled?.has(i) ? COLOURS[difficulty] : "mini-open"} style={{ "--i": i } as CSSProperties}>
          {filled?.has(i) && !plain && <Pattern difficulty={difficulty} />}
        </span>
      ))}
    </span>
  );
}

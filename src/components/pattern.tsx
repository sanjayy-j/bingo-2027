import type { Difficulty } from "@/lib/game/card";

/** The navy and white shapes of each difficulty, so a tile never depends on its colour alone. */
const SHAPES: Record<Difficulty, [navy: string, white?: string]> = {
  1: ["M0 52A70 52 0 0 1 70 0V52Z"],
  2: ["M0 0H35V52A35 52 0 0 1 0 0Z", "M35 52A35 52 0 0 1 70 0V52Z"],
  3: ["M0 0H70V11H0ZM0 41H70V52H0Z", "M0 20H70V32H0Z"],
  4: [
    "M0 0A35 26 0 0 1 35 26A35 26 0 0 1 0 0ZM70 52A35 26 0 0 1 35 26A35 26 0 0 1 70 52Z",
    "M70 0A35 26 0 0 0 35 26A35 26 0 0 0 70 0ZM0 52A35 26 0 0 0 35 26A35 26 0 0 0 0 52Z",
  ],
  5: ["M35 0L42 17L62 8L52 26L62 44L42 35L35 52L28 35L8 44L18 26L8 8L28 17Z", "M35 17A9 9 0 1 1 34.9 17Z"],
};

export function Pattern({ difficulty, className = "" }: { difficulty: Difficulty; className?: string }) {
  const [navy, white] = SHAPES[difficulty];
  return (
    <svg aria-hidden viewBox="0 0 70 52" preserveAspectRatio="none" className={`pattern ${className}`}>
      <path d={navy} fill="var(--tile-ink)" />
      {white && <path d={white} fill="#fff" />}
    </svg>
  );
}

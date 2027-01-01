import type { CSSProperties } from "react";
import { DIFFICULTIES } from "@/lib/game/card";
import { COLOURS } from "./ball";
import { Pattern } from "./pattern";

const BALLS = Array.from({ length: 24 }, (_, i) => ({
  // Spread out by multiplying with numbers that share no factors, so it looks random.
  left: (i * 37 + 11) % 100,
  delay: ((i * 53) % 60) / 100,
  drift: ((i * 29) % 13) - 6,
  number: DIFFICULTIES[i % 5],
}));

/** Finished tiles falling over the page. It ignores taps and hides for people who prefer less motion. */
export function FallingBalls() {
  return (
    <div aria-hidden className="falling-balls">
      {BALLS.map((ball, i) => (
        <span
          key={i} className={`ball ${COLOURS[ball.number]}`}
          style={{
            "--drift": `${ball.drift}rem`,
            left: `${ball.left}%`,
            animationDelay: `${ball.delay}s`,
          } as CSSProperties}
        >
          <Pattern difficulty={ball.number} />
        </span>
      ))}
    </div>
  );
}

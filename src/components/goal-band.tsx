import type { ReactNode } from "react";
import type { Difficulty } from "@/lib/game/card";
import { COLOURS } from "./ball";
import { Pattern } from "./pattern";

/** A goal written large beside its pattern, for panels and lists about one goal. */
export function GoalBand({ difficulty, children, detail, className = "" }: {
  difficulty: Difficulty; children: ReactNode; detail?: ReactNode; className?: string;
}) {
  return (
    <div className={`flex min-h-24 items-stretch text-tile-ink ${COLOURS[difficulty]} ${className}`}>
      {/* A frame in the tile's own colour, so the navy shapes stand out on a dark panel. */}
      <div className="w-24 shrink-0 p-2"><Pattern difficulty={difficulty} className="h-full" /></div>
      <div className="grid min-w-0 content-center gap-1 px-4 py-3">
        <p className="font-display text-xl leading-tight font-bold [overflow-wrap:anywhere]">{children}</p>
        {detail && <p>{detail}</p>}
      </div>
    </div>
  );
}

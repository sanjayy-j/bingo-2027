type Player = { displayName: string; place: number | null; lines: number; difficulty: number; goalsDone: number };

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Who won and why. Standings must be in order, as the database returns them. */
export function verdict(standings: readonly Player[]): { title: string; reason: string } {
  const ranked = standings.filter((p) => p.place !== null);
  const winners = ranked.filter((p) => p.place === 1);
  const best = winners[0];
  if (!best) return { title: "No winner this time", reason: "No one locked a card." };
  if (best.goalsDone === 0) return { title: "No winner this time", reason: "No one finished a goal." };

  const score = `${plural(best.lines, "line")} and ${plural(best.difficulty, "point")}`;
  if (winners.length > 1)
    return { title: `${list(winners.map((p) => p.displayName))} share first place`, reason: `They ${winners.length === 2 ? "both" : "all"} ended with ${score}.` };

  const title = `${best.displayName} wins!`;
  const second = ranked[1];
  if (!second || best.lines > second.lines) return { title, reason: `With ${score}.` };
  if (best.difficulty > second.difficulty)
    return { title, reason: `${second.displayName} also had ${plural(best.lines, "line")}, so points decided it: ${best.difficulty} to ${second.difficulty}.` };
  return { title, reason: `${second.displayName} also had ${score}, but ${best.displayName} got there first.` };
}

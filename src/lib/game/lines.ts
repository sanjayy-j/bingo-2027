/** What to call a line. The database numbers them: 5 rows, 5 columns, then 2 diagonals. */
export function lineName(line: number): string {
  if (line < 5) return `row ${line + 1}`;
  return line < 10 ? `column ${line - 4}` : "a diagonal";
}

/** The heading shown when one goal finishes these lines. */
export function celebration(newLines: number[], finishedInTotal: number): string {
  if (finishedInTotal === 12) return "Full card! All 12 lines are done.";
  if (newLines.length > 1) return `${newLines.length} lines at once!`;
  const name = lineName(newLines[0]);
  return `Bingo! You finished ${name}.`;
}

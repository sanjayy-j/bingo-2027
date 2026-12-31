// Keeps AI tools and bots out of this project's list of contributors.
//   node scripts/check-credits.mjs --message <file>    checks one commit message
//   node scripts/check-credits.mjs --range <from..to>  checks commits and their authors
// In a pull request, PR_TITLE and PR_BODY are checked too.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const TOOLS = /claude|anthropic|chatgpt|openai|codex|copilot|gemini|cursor|windsurf|devin|aider|\bbot\b|\[bot\]/i;

export function badLines(text) {
  return text.split(/\r?\n/).filter(
    (line) =>
      (/^\s*(co-authored-by|assisted-by|signed-off-by)\s*:/i.test(line) && TOOLS.test(line)) ||
      /^\W*generated (with|by)\b/i.test(line),
  );
}

export const isTool = (identity) => TOOLS.test(identity);

function main([mode, value]) {
  const problems = [];
  if (mode === "--message") {
    problems.push(...badLines(readFileSync(value, "utf8")));
  } else if (mode === "--range") {
    const log = execFileSync("git", ["log", "--format=%h%x00%an <%ae>%x00%cn <%ce>%x00%B%x01", value], { encoding: "utf8" });
    for (const entry of log.split("\x01").map((e) => e.trim()).filter(Boolean)) {
      const [hash, author, committer, message] = entry.split("\x00");
      for (const who of [author, committer]) if (isTool(who)) problems.push(`${hash}: ${who}`);
      problems.push(...badLines(message).map((line) => `${hash}: ${line}`));
    }
    problems.push(...badLines(`${process.env.PR_TITLE ?? ""}\n${process.env.PR_BODY ?? ""}`));
  } else {
    console.error("Use --message <file> or --range <from..to>");
    return 2;
  }
  if (problems.length === 0) return 0;
  console.error("AI tools and bots must not be credited in this repository:");
  for (const problem of problems) console.error(`  ${problem}`);
  return 1;
}

if (process.argv[1]?.endsWith("check-credits.mjs")) process.exitCode = main(process.argv.slice(2));

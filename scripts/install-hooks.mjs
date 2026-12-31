// Runs after "npm install" and turns on the commit message check.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".git") && !process.env.CI) {
  try {
    execFileSync("git", ["config", "core.hooksPath", ".githooks"]);
  } catch {
    console.warn("Could not turn on the Git hooks. Is Git installed?");
  }
}

// The "Tour line" check: a pull request that changes a screen of the app must say, on its "Tour:" line, whether
// the guided tour needs updating (Peter's rule, 7 December 2026; .claude/agents/tour.md answers it).
// Reads the pull request's body from PR_BODY and the changed files from `git diff` between BASE and HEAD.
import { execFileSync } from "node:child_process";

const SCREENS = [
  /^web\/src\/app\/(?!.*\.d\.ts$).+\.js$/, // the screens and their rules, tours.js included
  /^web\/src\/.+\.css$/,
  /^web\/index\.html$/,
];

export function changedScreens(files) {
  return files.filter((f) => SCREENS.some((r) => r.test(f)));
}
/** the answer on the Tour: line, with the template's guidance taken out; '' when there is none */
export function tourLine(body) {
  const text = String(body || "").replace(/<!--[\s\S]*?-->/g, "");
  const m = text.match(/^[ \t>*_-]*Tour:\**[ \t]*(.*)$/im);
  return m ? m[1].replace(/[*_`]/g, "").trim() : "";
}
/** a real answer says something: at least three words */
export const answered = (line) =>
  line.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length >= 3;

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].split("/").pop())
) {
  const base = process.env.BASE_SHA,
    head = process.env.HEAD_SHA || "HEAD";
  const files = execFileSync(
    "git",
    ["diff", "--name-only", `${base}...${head}`],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
  const screens = changedScreens(files);
  if (!screens.length) {
    console.log("No screen of the app changed, so no Tour: line is needed.");
    process.exit(0);
  }
  const line = tourLine(process.env.PR_BODY);
  console.log(
    `Screens changed (${screens.length}):\n  ${screens.slice(0, 20).join("\n  ")}`,
  );
  if (answered(line)) {
    console.log(`\nTour: ${line}`);
    process.exit(0);
  }
  console.log(
    '\n::error title=Tour line::This pull request changes a screen, so its description needs a "Tour:" line saying ' +
      "whether the guided tour needs updating. Ask the tour agent (.claude/agents/tour.md), then edit the description: " +
      "the check runs again by itself.",
  );
  process.exit(1);
}

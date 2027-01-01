/**
 * Holds the docs checks themselves to account: each debt list must refuse
 * growth and report a stale entry, `page-coverage-debt.mjs` and
 * `deprecated-use-debt.mjs` must hold no name they did not hold before the push, every `check-*.mjs` script must be reached
 * by `npm run build` (or be declared in RUNS_ELSEWHERE and run by a pages.yml
 * step), and CI must run that build on every push.
 *
 * Tracked assistant instruction files and tool config are refused too.
 *
 * Before grading the repo it grades planted faults with the same functions and
 * fails as BLIND unless every one is found, because a ratchet that cannot see a
 * violation reports a clean tree.
 *
 *   node scripts/check-ratchets.mjs
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { againstDebt, grownCoverage, linkDebtFaults } from "./debt-ratchet.mjs";
import { LIVE_USES_OF_DEPRECATED } from "./deprecated-use-debt.mjs";
import { MISSING_SYMBOL_DEBT, STALE_PAGE_DEBT } from "./doc-symbols-debt.mjs";
import * as COVERAGE_DEBT from "./page-coverage-debt.mjs";
import { UNRESOLVED_LINK_DEBT } from "./symbol-link-debt.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The package scripts `command` runs, directly or through `npm run`, as one text. */
export function expandScripts(command, scripts, seen = new Set()) {
  let text = command;
  for (const [, name] of command.matchAll(/npm run ([\w:.-]+)/g)) {
    if (seen.has(name) || scripts[name] === undefined) continue;
    seen.add(name);
    text += `\n${expandScripts(scripts[name], scripts, seen)}`;
  }
  return text;
}

/** The names a list holds now and did not hold before. */
export function grownList(before, now) {
  return now.filter((name) => !before.includes(name));
}

/** Check scripts nothing in the build reaches. `wired` is the build's text plus the aggregator's source. */
export function unwiredChecks(files, wired) {
  return files.filter((file) => !wired.includes(file));
}

/**
 * Checks that cannot run in the build and run in a job of their own instead.
 * A check here is a promise, and `elsewhereFaults` holds pages.yml to it.
 */
export const RUNS_ELSEWHERE = [];

/** Files declared as run elsewhere that the workflow does not actually run as a step. */
export function elsewhereFaults(declared, yml) {
  return declared.filter((file) => !new RegExp(`^\\s+- run: node scripts/${file.replace(/\./g, "\\.")}\\s*$`, "m").test(yml));
}

/** Why a workflow would not run the build on every push, as a list of faults. */
export function workflowFaults(yml) {
  const faults = [];
  const on = /^on:\s*\n((?:[ \t]+.*\n|\s*\n)*)/m.exec(yml)?.[1] ?? "";
  if (!/^[ \t]+push:/m.test(on)) faults.push("does not trigger on push");
  if (/^[ \t]+push:\s*\n(?:[ \t]{4,}\S.*\n)*?[ \t]{4,}(branches|branches-ignore|paths|paths-ignore|tags):/m.test(on)) {
    faults.push("filters its push trigger by branch, path or tag");
  }
  if (!/^\s+- run: npm run build\s*$/m.test(yml) && !/^\s+- run: npm run build\n\s+env:/m.test(yml)) {
    faults.push("has no `npm run build` step");
  }
  if (/continue-on-error:\s*true/.test(yml)) faults.push("lets a step fail without failing the run");
  const build = /^ {2}build:\n([\s\S]*?)(?=^ {2}\S|$(?![\s\S]))/m.exec(yml)?.[1] ?? "";
  if (/^ {4}if:/m.test(build)) faults.push("gates the build job behind an `if`");
  return faults;
}

/** Tracked paths that are an author's private working notes or tool config, never published. */
const NOTES = ["CLAUDE", "AGENTS", "GEMINI"].map((name) => `${name}\\.md`).join("|");
const PRIVATE_NOTE_PATH = new RegExp(`(^|/)(${NOTES}|\\.mcp\\.json)$|(^|/)\\.claude/`);

/** The tracked paths that must not be tracked. */
export function privateNoteFaults(tracked) {
  return tracked.filter((file) => PRIVATE_NOTE_PATH.test(file));
}

const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });

/**
 * The commit this push started from: `DEBT_BASE`, which pages.yml sets to the
 * branch's tip before it. A new branch has none, and a local run sets none, so
 * both compare with `main`. Null in a CI run that no push started, which has
 * added nothing to compare.
 */
function debtBase() {
  const pushed = process.env.DEBT_BASE;
  if (pushed && !/^0+$/.test(pushed)) return pushed;
  if (!pushed && process.env.CI === "true") return null;
  const branchedAt = git("merge-base", "HEAD", "origin/main");
  if (branchedAt.status === 0) return branchedAt.stdout.trim();
  const fetched = git("fetch", "--no-tags", "--depth=1", "origin", "main");
  if (fetched.status !== 0) throw new Error(`cannot fetch main to compare the debt lists with: ${fetched.stderr.trim()}`);
  return git("rev-parse", "FETCH_HEAD").stdout.trim();
}

/** The debt list module `path` as `commit` holds it, or null when it has none. A commit that cannot be read is an error, never a pass. */
async function debtAt(commit, path) {
  const missing = () => git("cat-file", "-e", `${commit}^{commit}`).status !== 0;
  // CI clones one commit, so the one before the push is fetched by name.
  if (missing()) git("fetch", "--no-tags", "--depth=1", "origin", commit);
  if (missing()) throw new Error(`cannot read ${commit}, the commit to compare the debt lists with`);
  const shown = git("show", `${commit}:${path}`);
  if (shown.status !== 0) return null;
  return import(`data:text/javascript,${encodeURIComponent(shown.stdout)}`);
}

const PLANT_WORKFLOW = `name: x
on:
  push:
    branches: [main]
jobs:
  build:
    if: github.ref == 'refs/heads/main'
    steps:
      - run: npm run build
        continue-on-error: true
`;
const GOOD_WORKFLOW = `name: x
on:
  push:
  workflow_dispatch:
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - run: npm run build
        env:
          A: b
  deploy:
    if: github.ref == 'refs/heads/main'
    steps:
      - run: echo
`;

/** Every planted fault must be found and every planted clean case must stay clean. */
function blind() {
  const lost = [];
  if (againstDebt({ "a.md": 2 }, { "a.md": 1 }).over.length !== 1) lost.push("a debt count that grew");
  if (againstDebt({ "new.md": 1 }, {}).over.length !== 1) lost.push("a file with debt not on the list");
  if (againstDebt({ "a.md": 0 }, { "a.md": 1 }).stale.length !== 1) lost.push("a debt entry already fixed");
  const same = againstDebt({ "a.md": 1 }, { "a.md": 1 });
  if (same.over.length + same.stale.length !== 0) lost.push("(clean) a debt list equal to the scan was reported");
  if (linkDebtFaults(["New"], ["Old"]).unresolved.join() !== "New") lost.push("a new unresolved symbol link");
  if (linkDebtFaults(["New"], ["New", "Old"]).stale.join() !== "Old") lost.push("a symbol link entry that now resolves");
  const clean = linkDebtFaults(["A"], ["A"]);
  if (clean.unresolved.length + clean.stale.length !== 0) lost.push("(clean) a symbol link list equal to the scan was reported");
  const held = { NOT_FOR_AUTHORS: { "p/app": "" }, UNPAGED_EXPORTS: [{ specifier: "p", names: ["Old"] }], UNPAGED_WIDGETS: [] };
  const grown = { NOT_FOR_AUTHORS: { "p/app": "", "p/more": "" }, UNPAGED_EXPORTS: [{ specifier: "p", names: ["Old", "New"] }], UNPAGED_WIDGETS: [{ widget: "w" }] };
  if (grownCoverage(held, grown).join() !== "p/more (whole entry point),p New,the w widget") lost.push("a page coverage list that grew");
  if (grownCoverage(grown, held).length !== 0) lost.push("(clean) a page coverage list that shrank was reported");
  if (grownList(["A"], ["A", "B"]).join() !== "B") lost.push("a list of live uses of deprecated types that grew");
  if (grownList(["A", "B"], ["A"]).length !== 0) lost.push("(clean) a list of live uses that shrank was reported");
  const scripts = { build: "npm run a && npm run b", a: "node scripts/check-x.mjs", b: "node y.mjs" };
  const wired = expandScripts(scripts.build, scripts);
  if (unwiredChecks(["check-x.mjs", "check-lost.mjs"], wired).join() !== "check-lost.mjs") lost.push("a check script outside the build");
  const withJob = "jobs:\n  current:\n    steps:\n      - run: node scripts/check-x.mjs\n";
  if (elsewhereFaults(["check-x.mjs"], "jobs:\n  current:\n    steps:\n      - run: echo\n").join() !== "check-x.mjs") lost.push("a check declared as run elsewhere that no workflow step runs");
  if (elsewhereFaults(["check-x.mjs"], withJob).length !== 0) lost.push("(clean) a check declared as run elsewhere that a step runs was faulted");
  if (privateNoteFaults(["docs/a.md", `${"CLAUDE"}.md`, `x/.${"claude"}/settings.json`, ".mcp.json"]).length !== 3) lost.push("a tracked private notes or tool config file");
  if (privateNoteFaults(["docs/a.md", "README.md"]).length !== 0) lost.push("(clean) ordinary tracked files were faulted as private notes");
  if (workflowFaults(PLANT_WORKFLOW).length !== 3) lost.push("a workflow that filters, gates and tolerates failure");
  if (workflowFaults(GOOD_WORKFLOW).length !== 0) lost.push("(clean) a workflow that runs the build on every push was faulted");
  return lost;
}

export async function checkRatchets() {
  const lost = blind();
  if (lost.length > 0) {
    console.log(`BLIND: the planted violations went unseen, so a clean result would mean nothing.\n  ${lost.join("\n  ")}`);
    return ["ratchets (blind)"];
  }
  const failures = [];
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  const wired = `${expandScripts(pkg.scripts.build, pkg.scripts)}\n${readFileSync(resolve(ROOT, "scripts/check-snippets.mjs"), "utf8")}`;
  const checks = readdirSync(resolve(ROOT, "scripts")).filter((f) => /^check-.*\.mjs$/.test(f) && f !== "check-snippets.mjs");
  if (checks.length < 8) {
    console.log(`BLIND: only ${checks.length} check scripts found under scripts/.`);
    return ["ratchets (blind)"];
  }
  const pagesYml = readFileSync(resolve(ROOT, ".github/workflows/pages.yml"), "utf8");
  const missingJob = elsewhereFaults(RUNS_ELSEWHERE, pagesYml);
  if (missingJob.length > 0) {
    console.log(`Declared as run by a pages.yml job, and no step runs it:\n  ${missingJob.join("\n  ")}`);
    failures.push("ratchets (elsewhere check not run)");
  }
  const unwired = unwiredChecks(
    checks.filter((file) => !RUNS_ELSEWHERE.includes(file)),
    wired,
  );
  if (unwired.length > 0) {
    console.log(`A check that \`npm run build\` never runs enforces nothing:\n  ${unwired.join("\n  ")}`);
    failures.push("ratchets (unwired check)");
  }
  const workflow = workflowFaults(readFileSync(resolve(ROOT, ".github/workflows/pages.yml"), "utf8"));
  if (workflow.length > 0) {
    console.log(`pages.yml must run \`npm run build\` on every push, and it ${workflow.join("; and it ")}.`);
    failures.push("ratchets (workflow)");
  }
  const base = debtBase();
  const before = base === null ? null : await debtAt(base, "scripts/page-coverage-debt.mjs");
  const added = before === null ? [] : grownCoverage(before, COVERAGE_DEBT);
  if (added.length > 0) {
    console.log(`scripts/page-coverage-debt.mjs only shrinks, and it gained these since ${base}. Write their page instead:\n  ${added.join("\n  ")}`);
    failures.push("ratchets (page coverage debt grew)");
  }
  const usesBefore = base === null ? null : await debtAt(base, "scripts/deprecated-use-debt.mjs");
  const newUses = usesBefore === null ? [] : grownList(usesBefore.LIVE_USES_OF_DEPRECATED, LIVE_USES_OF_DEPRECATED);
  if (newUses.length > 0) {
    console.log(`scripts/deprecated-use-debt.mjs only shrinks, and it gained these since ${base}. Change the declaration in gonogo instead:\n  ${newUses.join("\n  ")}`);
    failures.push("ratchets (deprecated use debt grew)");
  }
  const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
  const privateNotes = privateNoteFaults(tracked);
  if (privateNotes.length > 0) {
    console.log(`Private working notes and tool config must stay untracked:\n  ${privateNotes.join("\n  ")}`);
    failures.push("ratchets (tracked private notes)");
  }
  if (failures.length === 0) {
    const listed =
      Object.keys(STALE_PAGE_DEBT).length + Object.keys(MISSING_SYMBOL_DEBT).length + UNRESOLVED_LINK_DEBT.length + LIVE_USES_OF_DEPRECATED.length + grownCoverage({}, COVERAGE_DEBT).length;
    console.log(`Ratchets: ${checks.length} check scripts wired into the build, pages.yml builds on every push, ${listed} debt entries (planted faults found: 15).`);
  }
  return failures;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if ((await checkRatchets()).length > 0) process.exit(1);
}

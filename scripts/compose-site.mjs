/**
 * Puts the one Pages artifact together from a run's two channels, so that a
 * channel whose build failed does not hold the other back.
 *
 * A channel this run built is taken from this run. One it did not build keeps
 * what the newest earlier run on `main` built for it, so publishing one channel
 * never deletes the other. The nightly still fails: the run has a failed job.
 *
 *   node scripts/compose-site.mjs <dir>    writes <dir>/site-<channel> for each
 *
 * Needs `gh`, GH_TOKEN with `actions: read`, GITHUB_REPOSITORY and GITHUB_RUN_ID.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CHANNELS = ["latest", "rc"];

/** The run whose build of a channel is deployed: this one, else the newest usable one on `main`. */
export function sourceRun(runId, ownNames, name, artifacts) {
  if (ownNames.includes(name)) return { run: runId, carried: false };
  const earlier = artifacts
    .filter((a) => a.name === name && !a.expired && a.workflow_run?.head_branch === "main")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return earlier.length > 0 ? { run: String(earlier[0].workflow_run.id), carried: true } : undefined;
}

function gh(...args) {
  const run = spawnSync("gh", args, { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`gh ${args.join(" ")} failed: ${run.stderr.trim()}`);
  return run.stdout;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const into = process.argv[2];
  const { GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: runId } = process.env;
  if (!into || !repo || !runId) throw new Error("usage: compose-site.mjs <dir>, inside a workflow run");

  const own = JSON.parse(gh("api", `repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`)).artifacts.map((a) => a.name);
  for (const channel of CHANNELS) {
    const name = `site-${channel}`;
    const { artifacts } = JSON.parse(gh("api", `repos/${repo}/actions/artifacts?name=${name}&per_page=100`));
    const source = sourceRun(runId, own, name, artifacts);
    if (!source) {
      console.log(`::warning::no build of the ${channel} channel exists, so the site is deployed without it`);
      continue;
    }
    const dir = join(into, name);
    gh("run", "download", source.run, "--repo", repo, "--name", name, "--dir", dir);
    if (!existsSync(join(dir, "index.html"))) throw new Error(`${name} from run ${source.run} holds no index.html`);
    if (source.carried) console.log(`::warning::the ${channel} channel did not build, so it stays as run ${source.run} built it`);
  }
  if (!existsSync(join(into, "site-latest"))) throw new Error("no build of the root exists, so there is nothing to deploy");
}

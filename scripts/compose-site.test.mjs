import assert from "node:assert/strict";
import test from "node:test";
import { sourceRun } from "./compose-site.mjs";

const artifact = (run, created_at, extra = {}) => ({
  name: "site-rc",
  created_at,
  expired: false,
  workflow_run: { id: run, head_branch: "main" },
  ...extra,
});

test("a channel this run built is taken from this run", () => {
  assert.deepEqual(sourceRun("9", ["site-rc"], "site-rc", [artifact(1, "2026-01-01")]), { run: "9", carried: false });
});

test("a channel it did not build comes from the newest usable run on main", () => {
  const artifacts = [
    artifact(1, "2026-01-01"),
    artifact(2, "2026-01-02"),
    artifact(3, "2026-01-03", { expired: true }),
    artifact(4, "2026-01-04", { workflow_run: { id: 4, head_branch: "topic" } }),
  ];
  assert.deepEqual(sourceRun("9", ["site-latest"], "site-rc", artifacts), { run: "2", carried: true });
});

test("a channel never built has no source", () => {
  assert.equal(sourceRun("9", [], "site-rc", []), undefined);
});

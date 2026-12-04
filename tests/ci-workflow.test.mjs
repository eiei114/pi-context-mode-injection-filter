import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ciWorkflow = await readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

// Reads the declared shape back out of the workflow text instead of restating the YAML.
function topLevelBlock(workflow, key) {
  const block = new RegExp(`^${key}:\\r?\\n([\\s\\S]*?)(?=^[A-Za-z][\\w-]*:)`, "m").exec(workflow)?.[1];
  assert.notEqual(block, undefined, `ci.yml must declare a top-level ${key}: block`);
  return block;
}

function entries(block, indent) {
  const pattern = new RegExp(`^ {${indent}}([\\w-]+):(.*)$`, "gm");
  return [...block.matchAll(pattern)].map((match) => [match[1], match[2].trim()]);
}

function assertTriggerShape(workflow) {
  const events = topLevelBlock(workflow, "on");
  assert.deepEqual(
    entries(events, 2),
    [["push", ""], ["pull_request", ""]],
    "CI keeps exactly the push and pull_request triggers",
  );
  assert.deepEqual(
    entries(events, 4),
    [["branches", "[main]"]],
    "a topic branch is tested by its pull request, not by every push to it",
  );
}

function assertConcurrencyShape(workflow) {
  const concurrencyAt = workflow.search(/^concurrency:$/m);
  const jobsAt = workflow.search(/^jobs:$/m);
  assert.ok(concurrencyAt !== -1 && concurrencyAt < jobsAt, "concurrency must be declared before jobs");
  assert.deepEqual(
    entries(topLevelBlock(workflow, "concurrency"), 2),
    [
      ["group", "ci-${{ github.workflow }}-${{ github.ref }}"],
      ["cancel-in-progress", "true"],
    ],
    "a newer run on the same ref cancels the superseded one",
  );
}

function assertVerificationSteps(workflow) {
  assert.match(
    workflow,
    /- uses: actions\/checkout@v7\r?\n\s+with:\r?\n\s+fetch-depth: 0\r?\n/,
    "version:check needs the base branch history",
  );
  assert.match(
    workflow,
    /- uses: actions\/setup-node@v7\r?\n\s+with:\r?\n\s+node-version: 24\r?\n\s+package-manager-cache: false\r?\n/,
    "the pinned Node runtime and cache setting stay as declared",
  );
  assert.match(workflow, /- run: npm ci\r?\n\s+- run: npm run ci\r?\n/);
  assert.match(
    workflow,
    /- name: Check version policy\r?\n\s+if: github\.event_name == 'pull_request'\r?\n\s+env:\r?\n\s+BASE_REF: origin\/\$\{\{ github\.base_ref \}\}\r?\n\s+run: npm run version:check/,
    "the version policy still runs on pull requests against its base ref",
  );
}

test("CI runs on main pushes and on every pull request", () => {
  assertTriggerShape(ciWorkflow);
});

test("CI cancels superseded runs of the same ref", () => {
  assertConcurrencyShape(ciWorkflow);
});

test("CI keeps the install, smoke and version-policy steps", () => {
  assertVerificationSteps(ciWorkflow);
});

test("the guards reject a loosened trigger, concurrency or step shape", () => {
  assert.throws(() => assertTriggerShape(ciWorkflow.replace(/^ {4}branches: \[main\]\r?\n/m, "")));
  assert.throws(() => assertTriggerShape(ciWorkflow.replace(/^ {2}pull_request:\r?$/m, "  pull_request:\n    branches: [main]")));
  assert.throws(() => assertConcurrencyShape(ciWorkflow.replace(/^concurrency:\r?\n(?: .*\r?\n)+\r?\n/m, "")));
  assert.throws(() => assertConcurrencyShape(ciWorkflow.replace("cancel-in-progress: true", "cancel-in-progress: false")));
  assert.throws(() => assertVerificationSteps(ciWorkflow.replace("fetch-depth: 0", "fetch-depth: 1")));
});

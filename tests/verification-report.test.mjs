import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { SDK_VERSIONS, VERIFICATION_CONTRACT } from "../scripts/pi-sdk-smoke-contract.mjs";

const script = resolve(import.meta.dirname, "..", "scripts", "check-verification-report.mjs");

function runGuard(t, report) {
  const directory = mkdtempSync(join(tmpdir(), "verification-report-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const reportPath = join(directory, "pi-sdk-smoke.json");
  const manifestPath = join(directory, "package.json");
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(manifestPath, `${JSON.stringify({
    devDependencies: { ...SDK_VERSIONS, typescript: "^7.0.2" },
  }, null, 2)}\n`);
  return spawnSync(process.execPath, [script, reportPath, manifestPath], { encoding: "utf8" });
}

const inSyncReport = () => ({
  schema_version: 1,
  verification_contract: VERIFICATION_CONTRACT,
  sdk_versions: { ...SDK_VERSIONS },
});

test("an in-sync verification report passes silently", (t) => {
  const result = runGuard(t, inSyncReport());
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
});

test("a drifting sdk_versions pin fails with the SDK name in the message", (t) => {
  const report = inSyncReport();
  report.sdk_versions["@earendil-works/pi-agent-core"] = "0.0.0-drift";
  const result = runGuard(t, report);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /sdk_versions\["@earendil-works\/pi-agent-core"\]/);
  assert.ok(result.stderr.includes('"0.0.0-drift"'));
  assert.ok(result.stderr.includes(`"${SDK_VERSIONS["@earendil-works/pi-agent-core"]}"`));
});

test("a mismatched verification_contract fails with the field name in the message", (t) => {
  const report = inSyncReport();
  report.verification_contract = "pi-sdk-behavior-v1";
  const result = runGuard(t, report);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /verification_contract/);
  assert.match(result.stderr, /"pi-sdk-behavior-v1"/);
  assert.match(result.stderr, new RegExp(`"${VERIFICATION_CONTRACT}"`));
});

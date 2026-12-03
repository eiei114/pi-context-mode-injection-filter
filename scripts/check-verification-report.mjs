#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SDK_VERSIONS, VERIFICATION_CONTRACT } from "./pi-sdk-smoke-contract.mjs";

const root = resolve(import.meta.dirname, "..");
const reportPath = process.argv[2] ?? resolve(root, "docs/verification/pi-sdk-smoke.json");
const manifestPath = process.argv[3] ?? resolve(root, "package.json");
const report = JSON.parse(readFileSync(reportPath, "utf8"));
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const pins = Object.fromEntries(
  Object.entries(manifest.devDependencies ?? {}).filter(([name]) => name.startsWith("@earendil-works/")),
);
const reported = report.sdk_versions ?? {};
const problems = [];

if (report.verification_contract !== VERIFICATION_CONTRACT) {
  problems.push(
    `- verification_contract (report): ${JSON.stringify(report.verification_contract)}`,
    `+ verification_contract (expected): ${JSON.stringify(VERIFICATION_CONTRACT)}`,
  );
}

const names = new Set([...Object.keys(pins), ...Object.keys(reported), ...Object.keys(SDK_VERSIONS)]);
for (const name of names) {
  if (reported[name] !== pins[name]) {
    problems.push(
      `- sdk_versions["${name}"] (report): ${JSON.stringify(reported[name])}`,
      `+ sdk_versions["${name}"] (package.json pin): ${JSON.stringify(pins[name])}`,
    );
  } else if (reported[name] !== SDK_VERSIONS[name]) {
    problems.push(
      `- sdk_versions["${name}"] (report): ${JSON.stringify(reported[name])}`,
      `+ sdk_versions["${name}"] (smoke contract): ${JSON.stringify(SDK_VERSIONS[name])}`,
    );
  }
}

const distinctReported = new Set(Object.values(reported));
if (distinctReported.size > 1) {
  problems.push(
    `sdk_versions entries disagree with each other: ${[...distinctReported].map((version) => JSON.stringify(version)).join(", ")}`,
  );
}

if (problems.length > 0) {
  console.error(`verification report drift: ${reportPath} no longer matches the pinned Pi SDK`);
  console.error(problems.join("\n"));
  console.error("Regenerate the committed report with: node scripts/pi-sdk-smoke.mjs --write-report");
  process.exit(1);
}

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const BASE = "e774d6c4988e456fab6146fb54cebdb66e14c5bb";
const VALIDATED_HEAD_PATTERN = /^[0-9a-f]{40}$/u;
const SHA256_PATTERN = /^[0-9A-F]{64}$/u;
const POST_VALIDATION_FILES = new Set([
  "docs/implementation/blueprint-bootstrap.md",
  "docs/implementation/blueprint-bootstrap-evidence.json",
]);

export function validateBlueprintBootstrapEvidence({
  evidence,
  report,
  changedSinceValidation,
  inspectRun,
}) {
  assert(evidence.issue === 294, "evidence must belong to issue #294");
  assert(evidence.feature === "blueprint-bootstrap", "evidence feature must match");
  assert(evidence.base === BASE, "evidence base must match the fixed base");
  assert(evidence.visualEvidence?.authorSigned === true, "author visual signoff must be recorded");
  assert(
    Number.isSafeInteger(evidence.visualEvidence?.candidateRunId),
    "visual candidate run id must be an integer",
  );
  assert(Array.isArray(evidence.visualEvidence?.artifacts), "visual artifacts are required");
  for (const artifact of evidence.visualEvidence.artifacts) {
    assert(typeof artifact.path === "string" && artifact.path.length > 0, "artifact path required");
    assert(
      typeof artifact.sha256 === "string" && SHA256_PATTERN.test(artifact.sha256),
      `artifact ${artifact.path} requires a SHA-256`,
    );
    assert(
      artifact.sha256 === sha256File(artifact.path),
      `artifact hash changed: ${artifact.path}`,
    );
  }

  const checks = collectChecks(evidence);
  if (evidence.status === "pending") {
    assert(evidence.validatedHead === null, "pending evidence cannot claim a validated head");
    for (const [name, check] of Object.entries(checks)) {
      assert(check.status === "pending", `${name} must remain pending before final validation`);
    }
    return { verified: false };
  }

  assert(evidence.status === "verified", "evidence status must be pending or verified");
  assert(
    typeof evidence.validatedHead === "string" &&
      VALIDATED_HEAD_PATTERN.test(evidence.validatedHead),
    "validatedHead must be a full commit SHA",
  );
  assert(
    evidence.migration?.catalogChanged === false,
    "data-only migration must not change schema",
  );
  for (const [name, check] of Object.entries(checks)) {
    assert(
      typeof check.command === "string" && check.command.length > 0,
      `${name} command required`,
    );
    assert(check.status === "passed", `${name} must pass`);
    assert(check.exitCode === 0, `${name} must record exit code 0`);
    assert(typeof check.result === "string" && check.result.length > 0, `${name} result required`);
    if (name !== "codeReview" && name !== "finalPrCi") {
      assert(
        Number.isSafeInteger(check.tests?.passed) && check.tests.passed > 0,
        `${name} must execute at least one passing test`,
      );
      assert(check.tests.failed === 0, `${name} must record zero failed tests`);
    }
  }

  const ci = evidence.checks.finalPrCi;
  assert(Number.isSafeInteger(ci.runId) && ci.runId > 0, "final CI run id required");
  assert(ci.headSha === evidence.validatedHead, "final CI head must equal validatedHead");
  const actualRun = inspectRun(ci.runId);
  assert(actualRun.headSha === ci.headSha, "recorded CI run head does not match");
  assert(actualRun.status === "completed", "recorded CI run must be complete");
  assert(actualRun.conclusion === "success", "recorded CI run must succeed");

  assert(
    changedSinceValidation.every((path) => POST_VALIDATION_FILES.has(path)),
    "code and test files must not change after validatedHead",
  );
  for (const required of [
    evidence.base,
    evidence.validatedHead,
    evidence.visualEvidence.signoff,
    ...evidence.visualEvidence.artifacts.map((artifact) => artifact.path),
    ...Object.values(checks).flatMap((check) => [check.command, check.result]),
  ]) {
    assert(report.includes(required), `implementation report is missing: ${required}`);
  }
  return { verified: true };
}

function collectChecks(evidence) {
  return {
    ...evidence.checks,
    migrations: evidence.migration?.check,
  };
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex").toUpperCase();
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

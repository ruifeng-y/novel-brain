import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const BASE = "e774d6c4988e456fab6146fb54cebdb66e14c5bb";
const VALIDATED_HEAD_PATTERN = /^[0-9a-f]{40}$/u;
const SHA256_PATTERN = /^[0-9A-F]{64}$/u;
const POST_VALIDATION_FILES = new Set([
  "docs/implementation/blueprint-bootstrap.md",
  "docs/implementation/blueprint-bootstrap-evidence.json",
]);
const VISUAL_ARTIFACT_PATHS = [
  "artifacts/ui/golden/new-project/new-project-390.png",
  "artifacts/ui/golden/new-project/new-project-900.png",
  "artifacts/ui/golden/new-project/new-project-1180.png",
  "artifacts/ui/golden/new-project/new-project-1440.png",
  "artifacts/ui/golden/work-overview/work-overview-blueprint-complete-390.png",
  "artifacts/ui/golden/work-overview/work-overview-blueprint-complete-900.png",
  "artifacts/ui/golden/work-overview/work-overview-blueprint-complete-1180.png",
  "artifacts/ui/golden/work-overview/work-overview-blueprint-complete-1440.png",
];
const REQUIRED_PRODUCTION_CI_JOBS = ["check", "playwright"];
const REQUIRED_CHECK_NAMES = [
  "queueLossRecovery",
  "workerPhaseRecovery",
  "budgetResumeWithoutDuplicateProviderCalls",
  "tenantIsolation",
  "logNotificationTraceRedaction",
  "typecheck",
  "unit",
  "integration",
  "guardrails",
  "focusedE2e",
  "checkPr",
  "codeReview",
  "finalPrCi",
];
const CHECK_KINDS = new Set(["test", "check", "review"]);

export function validateBlueprintBootstrapEvidence({
  evidence,
  report,
  signoffText,
  changedSinceValidation,
  inspectRun,
}) {
  assert(evidence.issue === 294, "evidence must belong to issue #294");
  assert(evidence.feature === "blueprint-bootstrap", "evidence feature must match");
  assert(evidence.base === BASE, "evidence base must match the fixed base");
  assert(evidence.visualEvidence?.authorSigned === true, "author visual signoff must be recorded");
  assert(
    Number.isSafeInteger(evidence.visualEvidence?.candidateRunId) &&
      evidence.visualEvidence.candidateRunId > 0,
    "visual candidate run id must be a positive integer",
  );
  assert(
    typeof evidence.visualEvidence?.candidateHeadSha === "string" &&
      VALIDATED_HEAD_PATTERN.test(evidence.visualEvidence.candidateHeadSha),
    "visual candidate head must be a full commit SHA",
  );
  assert(
    evidence.visualEvidence?.candidateWorkflow === "Production CI" &&
      evidence.visualEvidence?.candidateEvent === "workflow_dispatch",
    "visual evidence must come from the Production CI update_golden run",
  );
  assert(
    Number.isSafeInteger(evidence.visualEvidence?.candidateArtifactId) &&
      evidence.visualEvidence.candidateArtifactId > 0,
    "visual candidate artifact id must be a positive integer",
  );
  assert(Array.isArray(evidence.visualEvidence?.artifacts), "visual artifacts are required");
  assert(
    evidence.visualEvidence.artifacts.length === VISUAL_ARTIFACT_PATHS.length,
    "visual evidence must contain two pages at four viewports",
  );
  assert(
    JSON.stringify(evidence.visualEvidence.artifacts.map((artifact) => artifact.path).sort()) ===
      JSON.stringify([...VISUAL_ARTIFACT_PATHS].sort()),
    "visual artifact paths must cover the signed viewports exactly",
  );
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
  for (const required of [
    String(evidence.visualEvidence.candidateRunId),
    evidence.visualEvidence.candidateHeadSha,
    String(evidence.visualEvidence.candidateArtifactId),
  ]) {
    assert(signoffText.includes(required), `visual signoff is missing: ${required}`);
  }
  for (const artifact of evidence.visualEvidence.artifacts) {
    assert(
      signoffText.includes(artifact.sha256),
      `visual signoff is missing artifact hash: ${artifact.path}`,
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
  assert(
    typeof evidence.migration?.file === "string" && evidence.migration.file.length > 0,
    "migration file identity is required",
  );
  for (const name of REQUIRED_CHECK_NAMES) {
    assert(checks[name], `required evidence check is missing: ${name}`);
  }
  for (const [name, check] of Object.entries(checks)) {
    assert(CHECK_KINDS.has(check.kind), `${name} must declare kind test, check or review`);
    assert(
      typeof check.command === "string" && check.command.length > 0,
      `${name} command required`,
    );
    assert(check.status === "passed", `${name} must pass`);
    assert(check.exitCode === 0, `${name} must record exit code 0`);
    assert(typeof check.result === "string" && check.result.length > 0, `${name} result required`);
    if (check.kind === "test") {
      assert(
        Number.isSafeInteger(check.tests?.passed) && check.tests.passed > 0,
        `${name} must execute at least one passing test`,
      );
      assert(check.tests.failed === 0, `${name} must record zero failed tests`);
      assert(
        Number.isSafeInteger(check.tests.expected) && check.tests.passed === check.tests.expected,
        `${name} must execute exactly the expected tests`,
      );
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
    actualRun.workflowName === "Production CI" && actualRun.event === "pull_request",
    "final CI must be a normal Production CI pull request run",
  );
  const jobConclusions = new Map(actualRun.jobs.map((job) => [job.name, job.conclusion]));
  for (const name of REQUIRED_PRODUCTION_CI_JOBS) {
    assert(jobConclusions.get(name) === "success", `final CI job must pass: ${name}`);
  }
  const playwrightSteps = actualRun.jobs.find((job) => job.name === "playwright")?.steps ?? [];
  assert(
    playwrightSteps.some((step) => step.name === "Run Playwright" && step.conclusion === "success"),
    "final CI must execute the Playwright step",
  );

  const visualRun = inspectRun(evidence.visualEvidence.candidateRunId);
  assert(
    visualRun.headSha === evidence.visualEvidence.candidateHeadSha,
    "visual candidate run head does not match",
  );
  assert(
    visualRun.status === "completed" &&
      visualRun.conclusion === "success" &&
      visualRun.workflowName === evidence.visualEvidence.candidateWorkflow &&
      visualRun.event === evidence.visualEvidence.candidateEvent,
    "visual candidate Production CI run is not successful",
  );

  const review = evidence.checks.codeReview;
  assert(review.reviewedHead === evidence.validatedHead, "code review head must be validatedHead");
  assert(review.blockingFindings === 0, "code review must have zero unresolved blocking findings");
  assert(
    Array.isArray(review.findings) &&
      review.findings.every(
        (finding) =>
          typeof finding.id === "string" &&
          finding.id.length > 0 &&
          ["standards", "spec"].includes(finding.axis) &&
          finding.status === "resolved" &&
          finding.resolvedAtHead === evidence.validatedHead,
      ),
    "code review findings must be resolved at validatedHead",
  );
  assert(
    Number.isSafeInteger(review.resolvedFindings) &&
      review.resolvedFindings === review.findings.length,
    "code review must record resolved findings",
  );

  assert(
    changedSinceValidation.every((path) => POST_VALIDATION_FILES.has(path)),
    "code and test files must not change after validatedHead",
  );
  for (const required of [
    evidence.base,
    evidence.validatedHead,
    evidence.visualEvidence.signoff,
    evidence.migration.file,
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

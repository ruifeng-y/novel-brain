import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { validateBlueprintBootstrapEvidence } from "../blueprint-bootstrap-evidence.mjs";

const evidence = JSON.parse(
  readFileSync("docs/implementation/blueprint-bootstrap-evidence.json", "utf8"),
);
const signoffText = readFileSync("docs/ui/v1-prototype-signoff.md", "utf8");

describe("post-V1 blueprint bootstrap evidence", () => {
  it("binds final claims to executed tests and the successful CI head", () => {
    const changedSinceValidation =
      evidence.status === "verified"
        ? execFileSync("git", ["diff", "--name-only", `${evidence.validatedHead}..HEAD`], {
            encoding: "utf8",
          })
            .split(/\r?\n/u)
            .filter(Boolean)
        : [];

    const result = validateBlueprintBootstrapEvidence({
      evidence,
      report: readFileSync("docs/implementation/blueprint-bootstrap.md", "utf8"),
      signoffText,
      changedSinceValidation,
      inspectRun: inspectRecordedRun,
    });

    expect(result.verified).toBe(evidence.status === "verified");
  });

  it("rejects verified evidence when the final CI head is not the validated head", () => {
    const verified = finalizedEvidence();
    verified.checks.finalPrCi.headSha = "b".repeat(40);

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("final CI head must equal validatedHead");
  });

  it("rejects verified evidence when a focused check executed no tests", () => {
    const verified = finalizedEvidence();
    verified.checks.workerPhaseRecovery.tests.passed = 0;

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("must execute at least one passing test");
  });

  it("requires the implementation report to include every recorded result", () => {
    const verified = finalizedEvidence();
    const report = buildReport(verified).replace(verified.checks.unit.result, "");

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report,
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("implementation report is missing");
  });

  it("requires all eight author-signed visual artifacts", () => {
    const verified = finalizedEvidence();
    verified.visualEvidence.artifacts.pop();

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("two pages at four viewports");
  });

  it("requires every visual artifact hash in the author signoff", () => {
    const verified = finalizedEvidence();
    const missingHash = verified.visualEvidence.artifacts[0].sha256;

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText: signoffText.replace(missingHash, ""),
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("visual signoff is missing artifact hash");
  });

  it("requires the final Production CI check and playwright jobs", () => {
    const verified = finalizedEvidence();

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) =>
          runId === verified.visualEvidence.candidateRunId
            ? inspectFixtureRun(verified, runId)
            : {
                headSha: verified.validatedHead,
                status: "completed",
                conclusion: "success",
                workflowName: "Production CI",
                event: "pull_request",
                jobs: [{ name: "check", conclusion: "success" }],
              },
      }),
    ).toThrow("final CI job must pass: playwright");
  });

  it("requires code review to be bound to the validated head", () => {
    const verified = finalizedEvidence();
    verified.checks.codeReview.reviewedHead = "b".repeat(40);

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("code review head must be validatedHead");
  });

  it("rejects a closed final evidence set with a required check removed", () => {
    const verified = finalizedEvidence();
    delete verified.checks.unit;

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) => inspectFixtureRun(verified, runId),
      }),
    ).toThrow("required evidence check is missing: unit");
  });

  it("rejects an update_golden run as final pull request CI", () => {
    const verified = finalizedEvidence();

    expect(() =>
      validateBlueprintBootstrapEvidence({
        evidence: verified,
        report: buildReport(verified),
        signoffText,
        changedSinceValidation: [],
        inspectRun: (runId) =>
          runId === verified.visualEvidence.candidateRunId
            ? inspectFixtureRun(verified, runId)
            : {
                ...inspectFixtureRun(verified, runId),
                event: "workflow_dispatch",
              },
      }),
    ).toThrow("normal Production CI pull request run");
  });
});

function finalizedEvidence() {
  const verified = structuredClone(evidence);
  verified.status = "verified";
  verified.validatedHead = "a".repeat(40);
  verified.migration.catalogChanged = false;
  for (const [name, check] of Object.entries({
    ...verified.checks,
    migrations: verified.migration.check,
  })) {
    check.status = "passed";
    check.exitCode = 0;
    check.result = `${name} completed successfully`;
    if (name !== "codeReview" && name !== "finalPrCi") {
      check.tests = { passed: 1, failed: 0, expected: 1 };
    }
  }
  verified.checks.finalPrCi = {
    command: "gh pr checks",
    kind: "check",
    status: "passed",
    exitCode: 0,
    runId: 123,
    headSha: verified.validatedHead,
    result: "Production CI completed successfully",
  };
  verified.checks.codeReview.reviewedHead = verified.validatedHead;
  verified.checks.codeReview.blockingFindings = 0;
  verified.checks.codeReview.resolvedFindings = 1;
  verified.checks.codeReview.findings = [
    {
      id: "review-finding-1",
      axis: "standards",
      status: "resolved",
      resolvedAtHead: verified.validatedHead,
    },
  ];
  return verified;
}

function buildReport(value) {
  return [
    value.base,
    value.validatedHead,
    value.visualEvidence.signoff,
    value.migration.file,
    ...value.visualEvidence.artifacts.map((artifact) => artifact.path),
    ...Object.values({
      ...value.checks,
      migrations: value.migration.check,
    }).flatMap((check) => [check.command, check.result]),
  ].join("\n");
}

function inspectFixtureRun(value, runId) {
  if (runId === value.visualEvidence.candidateRunId) {
    return {
      headSha: value.visualEvidence.candidateHeadSha,
      status: "completed",
      conclusion: "success",
      workflowName: value.visualEvidence.candidateWorkflow,
      event: value.visualEvidence.candidateEvent,
      jobs: [],
    };
  }
  return {
    headSha: value.validatedHead,
    status: "completed",
    conclusion: "success",
    workflowName: "Production CI",
    event: "pull_request",
    jobs: [
      { name: "check", conclusion: "success", steps: [] },
      {
        name: "playwright",
        conclusion: "success",
        steps: [{ name: "Run Playwright", conclusion: "success" }],
      },
    ],
  };
}

function inspectRecordedRun(runId) {
  return JSON.parse(
    execFileSync(
      "gh",
      ["run", "view", String(runId), "--json", "headSha,status,conclusion,workflowName,event,jobs"],
      { encoding: "utf8" },
    ),
  );
}

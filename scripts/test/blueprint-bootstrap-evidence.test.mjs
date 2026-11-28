import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { validateBlueprintBootstrapEvidence } from "../blueprint-bootstrap-evidence.mjs";

const evidence = JSON.parse(
  readFileSync("docs/implementation/blueprint-bootstrap-evidence.json", "utf8"),
);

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
        changedSinceValidation: [],
        inspectRun: () => ({
          headSha: verified.validatedHead,
          status: "completed",
          conclusion: "success",
        }),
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
        changedSinceValidation: [],
        inspectRun: () => ({
          headSha: verified.validatedHead,
          status: "completed",
          conclusion: "success",
        }),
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
        changedSinceValidation: [],
        inspectRun: () => ({
          headSha: verified.validatedHead,
          status: "completed",
          conclusion: "success",
        }),
      }),
    ).toThrow("implementation report is missing");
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
      check.tests = { passed: 1, failed: 0 };
    }
  }
  verified.checks.finalPrCi = {
    command: "gh pr checks",
    status: "passed",
    exitCode: 0,
    runId: 123,
    headSha: verified.validatedHead,
    result: "Production CI completed successfully",
  };
  return verified;
}

function buildReport(value) {
  return [
    value.base,
    value.validatedHead,
    value.visualEvidence.signoff,
    ...value.visualEvidence.artifacts.map((artifact) => artifact.path),
    ...Object.values({
      ...value.checks,
      migrations: value.migration.check,
    }).flatMap((check) => [check.command, check.result]),
  ].join("\n");
}

function inspectRecordedRun(runId) {
  return JSON.parse(
    execFileSync("gh", ["run", "view", String(runId), "--json", "headSha,status,conclusion"], {
      encoding: "utf8",
    }),
  );
}

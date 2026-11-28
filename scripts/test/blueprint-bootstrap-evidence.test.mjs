import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const evidence = JSON.parse(
  readFileSync("docs/implementation/blueprint-bootstrap-evidence.json", "utf8"),
);
const checks = {
  ...evidence.checks,
  migrations: evidence.migration.check,
};

describe("post-V1 blueprint bootstrap evidence", () => {
  it("only calls the feature verified after every required check passed", () => {
    expect(evidence).toMatchObject({
      issue: 294,
      feature: "blueprint-bootstrap",
      status: "verified",
      base: "e774d6c4988e456fab6146fb54cebdb66e14c5bb",
      migration: { catalogChanged: false },
      visualEvidence: {
        authorSigned: true,
        candidateRunId: 46149704802,
      },
    });
    expect(evidence.validatedHead).toMatch(/^[0-9a-f]{40}$/u);
    for (const [name, check] of Object.entries(checks)) {
      expect(check.command, `${name} must name an executable check`).toMatch(
        /^pnpm |^gh |^code-review /u,
      );
      expect(check.status, `${name} must pass before verified=true`).toBe("passed");
      expect(check.result, `${name} must record concrete result evidence`).toMatch(/\S/u);
    }
    expect(evidence.checks.finalPrCi.runId).toMatch(/^[1-9]\d*$/u);
    expect(evidence.checks.finalPrCi.headSha).toMatch(/^[0-9a-f]{40}$/u);

    execFileSync("git", ["merge-base", "--is-ancestor", evidence.validatedHead, "HEAD"]);
    const changedSinceValidation = execFileSync(
      "git",
      ["diff", "--name-only", `${evidence.validatedHead}..HEAD`],
      { encoding: "utf8" },
    )
      .split(/\r?\n/u)
      .filter(Boolean);
    expect(
      changedSinceValidation.every((path) =>
        [
          "docs/implementation/blueprint-bootstrap.md",
          "docs/implementation/blueprint-bootstrap-evidence.json",
        ].includes(path),
      ),
      "code and test files must not change after validatedHead",
    ).toBe(true);
  });
});

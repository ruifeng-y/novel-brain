import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const evidence = JSON.parse(
  readFileSync("docs/implementation/blueprint-bootstrap-evidence.json", "utf8"),
);

describe("post-V1 blueprint bootstrap evidence", () => {
  it("only calls the feature verified after every required check passed", () => {
    expect(evidence).toMatchObject({
      issue: 294,
      feature: "blueprint-bootstrap",
      status: "verified",
      base: "e774d6c4988e456fab6146fb54cebdb66e14c5bb",
      migration: {
        catalogChanged: false,
        checkPassed: true,
      },
      visualEvidence: {
        authorSigned: true,
        candidateRunId: 46149704802,
      },
    });
    expect(evidence.validatedHead).toMatch(/^[0-9a-f]{40}$/u);
    for (const [check, passed] of Object.entries(evidence.checks)) {
      expect(passed, `${check} must pass before verified=true`).toBe(true);
    }
  });
});

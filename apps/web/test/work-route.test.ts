import { describe, expect, it } from "vitest";

import { isWorkId, parseWorkRoute } from "../lib/work-route";

describe("work route parsing", () => {
  it("keeps workspace account settings out of the current work context", () => {
    expect(parseWorkRoute("/workspace/settings/account")).toEqual({});
  });

  it("does not accept the reserved settings segment as a work id", () => {
    expect(parseWorkRoute("/workspace/settings/overview")).toEqual({});
    expect(isWorkId("settings")).toBe(false);
  });

  it("rejects non-v7 UUIDs", () => {
    expect(isWorkId("01a2261a-3e8e-4931-961d-a3cf9648489f")).toBe(false);
  });

  it("extracts a UUID work id and section from a featured work route", () => {
    const workId = "01a2261a-3e8e-7931-961d-a3cf9648489f";

    expect(parseWorkRoute(`/workspace/${workId}/overview`)).toEqual({
      workId,
      section: "overview",
    });
    expect(isWorkId(workId)).toBe(true);
  });
});

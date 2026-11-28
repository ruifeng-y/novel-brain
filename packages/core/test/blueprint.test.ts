import { describe, expect, it } from "vitest";

import { blueprintEstimateSchema } from "@novel-brain/contracts";

import {
  canTransitionBlueprintStatus,
  configuredModelRatePerTokenCny,
  estimateBlueprint,
} from "../src/blueprint";

describe("estimateBlueprint", () => {
  it("scales the long blueprint deterministically from chapter length", () => {
    const estimate = estimateBlueprint({
      genre: "xianxia",
      scaleTarget: "long",
      chapterLengthTarget: 4000,
      modelRatePerTokenCny: 0.000002,
    });

    expect(estimate.planned).toEqual({ volumes: 5, chapters: 60, scenes: 120 });
    expect(estimate.estimatedTokens).toBe(198000);
    expect(estimate.defaultBudget).toEqual({
      maxTokens: 238000,
      maxCostCny: 1,
    });
    expect(estimate.ruleVersion).toBe("blueprint-estimate-v1");
  });

  it.each([
    ["short", 40000, 48000, 0.5],
    ["medium", 100000, 120000, 0.5],
    ["long", 180000, 216000, 1],
    ["epic", 300000, 360000, 1],
  ] as const)("uses the deterministic %s scale budget", (scaleTarget, tokens, maxTokens, cost) => {
    const estimate = estimateBlueprint({
      genre: "urban",
      scaleTarget,
      chapterLengthTarget: 3000,
      modelRatePerTokenCny: 0.000002,
    });

    expect(estimate.estimatedTokens).toBe(tokens);
    expect(estimate.defaultBudget).toEqual({ maxTokens, maxCostCny: cost });
  });

  it("clamps chapter length factor to 0.8 and 1.5", () => {
    expect(
      estimateBlueprint({
        genre: "history",
        scaleTarget: "short",
        chapterLengthTarget: 1000,
        modelRatePerTokenCny: 0.000002,
      }).estimatedTokens,
    ).toBe(32000);
    expect(
      estimateBlueprint({
        genre: "xianxia",
        scaleTarget: "short",
        chapterLengthTarget: 12000,
        modelRatePerTokenCny: 0.000002,
      }).estimatedTokens,
    ).toBe(60000);
  });

  it("falls back to the M0 model rate when no current rate is available", () => {
    const fallback = estimateBlueprint({
      genre: "xianxia",
      scaleTarget: "long",
      chapterLengthTarget: 3000,
    });
    const explicit = estimateBlueprint({
      genre: "xianxia",
      scaleTarget: "long",
      chapterLengthTarget: 3000,
      modelRatePerTokenCny: 0.000002,
    });

    expect(fallback.estimatedCostCny).toBe(explicit.estimatedCostCny);
    expect(fallback.defaultBudget).toEqual(explicit.defaultBudget);
    expect(fallback.assumptions).toContain("模型价格不可用，按当前默认单价估算");
  });

  it("keeps the largest legal estimate inside the budget contract", () => {
    const estimate = estimateBlueprint({
      genre: "xianxia",
      scaleTarget: "epic",
      chapterLengthTarget: 12000,
      modelRatePerTokenCny: 0.000002,
    });

    expect(estimate.estimatedTokens).toBe(450000);
    expect(estimate.defaultBudget.maxTokens).toBe(540000);
    expect(blueprintEstimateSchema.safeParse(estimate).success).toBe(true);
  });

  it("keeps the raw model cost before currency presentation", () => {
    const estimate = estimateBlueprint({
      genre: "history",
      scaleTarget: "short",
      chapterLengthTarget: 3333,
      modelRatePerTokenCny: 0.000002,
    });

    expect(estimate.estimatedTokens).toBe(41332);
    expect(estimate.estimatedCostCny).toBeCloseTo(0.082664, 8);
  });

  it("rejects illegal blueprint status transitions", () => {
    expect(canTransitionBlueprintStatus("queued", "running")).toBe(true);
    expect(canTransitionBlueprintStatus("waiting_review", "confirmed")).toBe(true);
    expect(canTransitionBlueprintStatus("confirmed", "running")).toBe(false);
    expect(canTransitionBlueprintStatus("failed", "confirmed")).toBe(false);
  });
});

describe("configuredModelRatePerTokenCny", () => {
  it("uses an exact model rate before the global rate", () => {
    const rate = configuredModelRatePerTokenCny("deepseek-chat", {
      BLUEPRINT_MODEL_RATES_JSON: JSON.stringify({ "deepseek-chat": 0.000003 }),
      BLUEPRINT_MODEL_RATE_PER_TOKEN_CNY: "0.000004",
    });

    expect(rate).toBe(0.000003);
  });

  it("falls back to the global valid rate and ignores malformed configuration", () => {
    expect(
      configuredModelRatePerTokenCny("deepseek-chat", {
        BLUEPRINT_MODEL_RATES_JSON: "{not-json",
        BLUEPRINT_MODEL_RATE_PER_TOKEN_CNY: "0.000004",
      }),
    ).toBe(0.000004);
    expect(
      configuredModelRatePerTokenCny("deepseek-chat", {
        BLUEPRINT_MODEL_RATES_JSON: JSON.stringify({ "deepseek-chat": -1 }),
        BLUEPRINT_MODEL_RATE_PER_TOKEN_CNY: "not-a-number",
      }),
    ).toBeUndefined();
  });
});

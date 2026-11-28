import {
  apiErrorSchema,
  blueprintEstimateResponseSchema,
  type BlueprintEstimate,
  type BlueprintEstimateQuery,
} from "@novel-brain/contracts";

export async function fetchBlueprintEstimate(
  input: BlueprintEstimateQuery,
  signal?: AbortSignal,
): Promise<BlueprintEstimate> {
  const query = new URLSearchParams({
    genre: input.genre,
    scaleTarget: input.scaleTarget,
    chapterLengthTarget: String(input.chapterLengthTarget),
  });
  const response = await fetch(`/api/v1/blueprint-estimates?${query.toString()}`, {
    cache: "no-store",
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new Error(parsed.success ? parsed.data.error.message : "开书蓝图预算加载失败。");
  }
  return blueprintEstimateResponseSchema.parse(await response.json()).data;
}

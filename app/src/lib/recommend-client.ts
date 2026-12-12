import { recommendationResultSchema, type DecisionRequest, type RecommendationResult } from "@/lib/contracts";
import type { RecommendMeta, RecommendResponse } from "@/lib/recommend-response";

export type Recommendation = { result: RecommendationResult; meta: RecommendMeta };

/** Browser → POST /api/recommend. Throws with a user-facing message on failure. */
export async function getRecommendation(request: DecisionRequest): Promise<Recommendation> {
  const res = await fetch("/api/recommend", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const data = (await res.json().catch(() => null)) as RecommendResponse | null;
  if (!data) throw new Error("The server sent an unreadable reply. Please try again.");
  if (!data.ok) throw new Error(data.error);
  return { result: recommendationResultSchema.parse(data.result), meta: data.meta };
}

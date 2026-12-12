import { decisionRequestSchema } from "@/lib/contracts";
import type { RecommendResponse } from "@/lib/recommend-response";
import { recommend } from "@/server/decision/recommend";
import { getEvidenceProvider } from "@/server/graph/provider";

function reply(body: RecommendResponse, status = 200) {
  return Response.json(body, { status });
}

/** DecisionRequest in, RecommendationResult (+ UI metadata) out. Disposal facts come from Neo4j when configured. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ ok: false, error: "Send the decision request as JSON." }, 400);
  }

  const parsed = decisionRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "request"}: ${i.message}`);
    return reply({ ok: false, error: `The request doesn't match the DecisionRequest contract — ${issues.join("; ")}` }, 422);
  }

  const { provider, notice } = await getEvidenceProvider();
  try {
    const { result, meta } = await recommend(parsed.data, provider, new Date(), notice);
    return reply({ ok: true, result, meta });
  } catch (error) {
    console.error("[recommend] failed:", error);
    return reply({ ok: false, error: "We couldn't build a recommendation. Please try again." }, 500);
  } finally {
    await provider.close?.().catch(() => {});
  }
}

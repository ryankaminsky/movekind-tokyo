import { describe, expect, it } from "vitest";

import {
  decisionRequestSchema,
  detectedInventorySchema,
  recommendationResultSchema,
} from "@/lib/contracts";
import {
  demoDecisionRequest,
  demoInventory,
  demoRecommendation,
} from "@/fixtures/demo";

describe("shared contracts", () => {
  it("accepts the demo inventory", () => {
    expect(detectedInventorySchema.parse(demoInventory).items).toHaveLength(2);
  });

  it("accepts the demo decision request", () => {
    expect(decisionRequestSchema.parse(demoDecisionRequest).originWard).toBe("meguro");
  });

  it("accepts the demo recommendation", () => {
    expect(recommendationResultSchema.parse(demoRecommendation).recommendedPlanId).toBe(
      "balanced-hybrid",
    );
  });
});
